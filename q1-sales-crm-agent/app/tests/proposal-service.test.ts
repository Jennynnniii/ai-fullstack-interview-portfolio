import { describe, expect, it } from 'vitest';
import {
  commitProposal,
  generateProposal,
  reviewProposal,
  simulateConcurrentEdit,
} from '@/lib/core/proposal-service';
import { JsonStore } from '@/lib/core/store';
import { MockProvider } from '@/lib/providers/mock-provider';
import { PRESET_SCENARIOS } from '@/lib/core/seed';

describe('proposal-service（状态机、权限隔离与乐观锁）', () => {
  it('generateProposal 绝不直接修改 CRM 商机字段或版本号（硬约束 1）', async () => {
    const store = new JsonStore({ memoryOnly: true });
    const scenario = PRESET_SCENARIOS[0];
    const before = store.readOpportunitySnapshot(scenario.opportunity_id)!;

    const { proposal, trace } = await generateProposal(
      {
        opportunityId: scenario.opportunity_id,
        transcript: scenario.transcript,
        scenarioId: scenario.id,
      },
      { store, provider: new MockProvider() },
    );

    const after = store.readOpportunitySnapshot(scenario.opportunity_id)!;
    expect(proposal.status).toBe('pending_review');
    expect(proposal.changes.length).toBeGreaterThan(0);
    expect(after.fields).toEqual(before.fields);
    expect(after.field_versions).toEqual(before.field_versions);
    expect(trace.provider).toBe('mock');
  });

  it('伪造 explicit 故障开关会被 guard 自动降级并写入审计日志（硬约束 2）', async () => {
    const store = new JsonStore({ memoryOnly: true });
    const scenario = PRESET_SCENARIOS[0];

    const { proposal, trace } = await generateProposal(
      {
        opportunityId: scenario.opportunity_id,
        transcript: scenario.transcript,
        faultMode: 'fake_explicit',
      },
      { store, provider: new MockProvider() },
    );

    expect(trace.guard_stats.downgraded_count).toBeGreaterThanOrEqual(1);
    const downgraded = proposal.changes.find((c) => c.auto_downgraded);
    expect(downgraded?.evidence_type).toBe('inferred');
    const logs = store.read().audit_logs;
    expect(logs.some((l) => l.action === 'auto_downgraded')).toBe(true);
  });

  it('缺失 human_review 触发源的写入必须被拒绝（403 语义）', async () => {
    const store = new JsonStore({ memoryOnly: true });
    const scenario = PRESET_SCENARIOS[0];
    const { proposal } = await generateProposal(
      { opportunityId: scenario.opportunity_id, transcript: scenario.transcript },
      { store, provider: new MockProvider() },
    );

    expect(() =>
      commitProposal(
        { proposalId: proposal.id, triggeredBy: 'ai_agent' },
        { store },
      ),
    ).toThrow(/FORBIDDEN_DIRECT_WRITE/);
  });

  it('修改无关字段不触发冲突，修改同字段返回 409 并支持人工裁决后提交', async () => {
    const store = new JsonStore({ memoryOnly: true });
    const scenario = PRESET_SCENARIOS[2];
    const { proposal } = await generateProposal(
      { opportunityId: scenario.opportunity_id, transcript: scenario.transcript },
      { store, provider: new MockProvider() },
    );

    // 先一键采纳所有明确项（包含 amount）
    const reviewed = reviewProposal(
      { proposalId: proposal.id, acceptAllExplicit: true },
      { store },
    );
    const amountChange = reviewed.changes.find((c) => c.field_path === 'amount');
    expect(amountChange).toBeDefined();

    // 1. 修改无关字段 risk_notes：不应拦截
    simulateConcurrentEdit(
      { opportunityId: scenario.opportunity_id, fieldKey: 'risk_notes', newValue: '需重点跟进安全审查' },
      { store },
    );
    // 2. 修改同字段 amount：应拦截 409
    simulateConcurrentEdit(
      { opportunityId: scenario.opportunity_id, fieldKey: 'amount', newValue: '36 万' },
      { store },
    );

    const conflictRes = commitProposal(
      { proposalId: proposal.id, triggeredBy: 'human_review' },
      { store },
    );
    expect(conflictRes.ok).toBe(false);
    if (!conflictRes.ok) {
      expect(conflictRes.status).toBe(409);
      expect(conflictRes.conflicts.some((c) => c.field_path === 'amount')).toBe(true);
      expect(conflictRes.conflicts.some((c) => c.field_path === 'risk_notes')).toBe(false);
    }

    // 3. 人工裁决：强制覆盖 amount
    const resolvedRes = commitProposal(
      {
        proposalId: proposal.id,
        triggeredBy: 'human_review',
        resolutions: { [amountChange!.id]: 'force_overwrite' },
      },
      { store },
    );
    expect(resolvedRes.ok).toBe(true);
    if (resolvedRes.ok) {
      expect(resolvedRes.opportunity.fields.amount).toBe('38 万');
      expect(resolvedRes.opportunity.fields.risk_notes).toBe('需重点跟进安全审查');
    }
  });
});

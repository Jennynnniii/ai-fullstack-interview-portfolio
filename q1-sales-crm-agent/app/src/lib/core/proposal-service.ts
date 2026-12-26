import crypto from 'crypto';
import {
  ALLOWED_FIELDS,
  type AuditLog,
  type ConflictDetail,
  FIELD_LABELS,
  type FaultMode,
  type Opportunity,
  type Proposal,
  type ReviewDecision,
  type TraceRecord,
  type TranscriptSegment,
  makeFieldKey,
} from '@/lib/core/schema';
import { guardEvidenceAndDowngrade } from '@/lib/guards/evidence-guard';
import type { JsonStore } from '@/lib/core/store';
import type { LLMProvider } from '@/lib/providers/types';

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export interface GenerateProposalInput {
  opportunityId: string;
  transcript: TranscriptSegment[];
  scenarioId?: string;
  faultMode?: FaultMode;
}

export interface GenerateProposalResult {
  proposal: Proposal;
  trace: TraceRecord;
}

/**
 * 生成待审核变更提案（硬约束 1：本函数物理上绝不写 CRM Opportunity）
 */
export async function generateProposal(
  input: GenerateProposalInput,
  deps: { store: JsonStore; provider: LLMProvider },
): Promise<GenerateProposalResult> {
  const startTotal = Date.now();
  const nodeTimings: Record<string, number> = {};
  const faultMode: FaultMode = input.faultMode ?? 'none';

  // 1. [D] 读取只读快照
  const tRead = Date.now();
  const snapshot = deps.store.readOpportunitySnapshot(input.opportunityId);
  if (!snapshot) {
    throw new Error(`OPPORTUNITY_NOT_FOUND: ${input.opportunityId}`);
  }
  nodeTimings.read_snapshot = Date.now() - tRead;

  const traceId = makeId('trc');
  const proposalId = makeId('prop');
  const now = new Date().toISOString();

  // 2. [L] 调用 LLMProvider（仅传入只读字段）
  const tExtract = Date.now();
  let extractResult;
  try {
    extractResult = await deps.provider.extractCrmChanges({
      transcript: input.transcript,
      readonlyOpportunity: {
        id: snapshot.id,
        name: snapshot.name,
        account_name: snapshot.account_name,
        fields: { ...snapshot.fields },
      },
      allowedFields: ALLOWED_FIELDS,
      faultMode,
    });
  } catch (err) {
    nodeTimings.extract_llm = Date.now() - tExtract;
    const message = err instanceof Error ? err.message : String(err);
    const trace: TraceRecord = {
      trace_id: traceId,
      provider: deps.provider.name,
      model_name: 'unavailable',
      timestamp: now,
      total_ms: Date.now() - startTotal,
      node_timings: nodeTimings,
      token_usage: { prompt_tokens: 0, completion_tokens: 0 },
      guard_stats: {
        raw_count: 0,
        downgraded_count: 0,
        dropped_invalid_count: 0,
        downgrade_reasons: [],
      },
      fault_mode: faultMode,
      error: message,
    };
    const db = deps.store.read();
    db.traces.unshift(trace);
    deps.store.write(db);
    throw err;
  }
  nodeTimings.extract_llm = Date.now() - tExtract;

  // 3. [G] app 权威守卫：Zod 校验 + 归一化子串校验 + 自动降级
  const tGuard = Date.now();
  const guardResult = guardEvidenceAndDowngrade({
    rawOutput: extractResult.rawOutput,
    transcript: input.transcript,
    opportunity: { ...snapshot, fields: { ...snapshot.fields }, field_versions: { ...snapshot.field_versions } },
    idPrefix: proposalId,
  });
  nodeTimings.guard_evidence = Date.now() - tGuard;

  // 4. [D] 写入 Proposal、Trace、AuditLog（绝对不改 opportunities！）
  const proposal: Proposal = {
    id: proposalId,
    opportunity_id: snapshot.id,
    opportunity_name: snapshot.name,
    scenario_id: input.scenarioId,
    summary: guardResult.summary,
    transcript: input.transcript,
    changes: guardResult.changes,
    status: 'pending_review',
    provider: extractResult.provider,
    model_name: extractResult.modelName,
    created_at: now,
    updated_at: now,
    trace_id: traceId,
    fault_mode: faultMode,
  };

  const trace: TraceRecord = {
    trace_id: traceId,
    proposal_id: proposalId,
    provider: extractResult.provider,
    model_name: extractResult.modelName,
    timestamp: now,
    total_ms: Date.now() - startTotal,
    node_timings: nodeTimings,
    token_usage: {
      prompt_tokens: extractResult.promptTokens,
      completion_tokens: extractResult.completionTokens,
      note: extractResult.tokenNote,
    },
    guard_stats: {
      raw_count: guardResult.rawCount,
      downgraded_count: guardResult.downgradedCount,
      dropped_invalid_count: guardResult.droppedInvalidCount,
      downgrade_reasons: guardResult.downgradeReasons,
    },
    fault_mode: faultMode,
  };

  const db = deps.store.read();
  db.proposals.unshift(proposal);
  db.traces.unshift(trace);
  db.audit_logs.unshift({
    id: makeId('aud'),
    timestamp: now,
    proposal_id: proposalId,
    opportunity_id: snapshot.id,
    actor: 'ai_agent',
    action: 'proposal_created',
    detail: `使用 ${extractResult.provider}（${extractResult.modelName}）生成提案，共 ${proposal.changes.length} 条变更建议（未写入 CRM）。`,
    metadata: { trace_id: traceId, fault_mode: faultMode },
  });

  if (guardResult.downgradedCount > 0) {
    db.audit_logs.unshift({
      id: makeId('aud'),
      timestamp: now,
      proposal_id: proposalId,
      opportunity_id: snapshot.id,
      actor: 'guard',
      action: 'auto_downgraded',
      detail: `权威守卫拦截并自动降级 ${guardResult.downgradedCount} 条未命中原文的 explicit 条目为 inferred。`,
      metadata: { reasons: guardResult.downgradeReasons },
    });
  }

  deps.store.write(db);
  return { proposal, trace };
}

export interface ReviewUpdateItem {
  change_id: string;
  decision: ReviewDecision;
  edited_value?: string;
}

export function reviewProposal(
  params: {
    proposalId: string;
    updates?: ReviewUpdateItem[];
    acceptAllExplicit?: boolean;
  },
  deps: { store: JsonStore },
): Proposal {
  const db = deps.store.read();
  const proposal = db.proposals.find((p) => p.id === params.proposalId);
  if (!proposal) {
    throw new Error(`PROPOSAL_NOT_FOUND: ${params.proposalId}`);
  }
  if (proposal.status === 'applied' || proposal.status === 'partially_applied') {
    throw new Error(`PROPOSAL_ALREADY_FINALIZED: ${proposal.status}`);
  }

  const now = new Date().toISOString();
  let changedCount = 0;

  if (params.acceptAllExplicit) {
    for (const c of proposal.changes) {
      if (c.evidence_type === 'explicit' && c.review_decision === 'pending') {
        c.review_decision = 'accept';
        changedCount += 1;
      }
    }
  }

  if (params.updates) {
    for (const u of params.updates) {
      const target = proposal.changes.find((c) => c.id === u.change_id);
      if (!target) continue;
      target.review_decision = u.decision;
      if (u.decision === 'edit' && typeof u.edited_value === 'string') {
        target.edited_value = u.edited_value;
      }
      changedCount += 1;
    }
  }

  proposal.updated_at = now;
  db.audit_logs.unshift({
    id: makeId('aud'),
    timestamp: now,
    proposal_id: proposal.id,
    opportunity_id: proposal.opportunity_id,
    actor: 'human_review',
    action: 'review_updated',
    detail: params.acceptAllExplicit
      ? `人工执行「一键采纳所有明确项」，更新 ${changedCount} 条裁决。`
      : `人工更新 ${changedCount} 条字段裁决。`,
  });

  deps.store.write(db);
  return proposal;
}

export type CommitResult =
  | {
      ok: true;
      proposal: Proposal;
      opportunity: Opportunity;
      applied_fields: string[];
      skipped_fields: string[];
      audit_logs: AuditLog[];
    }
  | {
      ok: false;
      status: 409;
      proposal: Proposal;
      conflicts: ConflictDetail[];
    };

/**
 * 人工确认写入 CRM（硬约束 1 & 3）：
 * - 强制要求 triggeredBy === 'human_review'
 * - 字段级乐观锁检测（ADR-0002）
 * - 支持部分提交与冲突解决（keep_live / force_overwrite）
 */
export function commitProposal(
  params: {
    proposalId: string;
    triggeredBy: string;
    resolutions?: Record<string, 'keep_live' | 'force_overwrite'>;
    rejectAll?: boolean;
  },
  deps: { store: JsonStore },
): CommitResult {
  if (params.triggeredBy !== 'human_review') {
    throw new Error('FORBIDDEN_DIRECT_WRITE: 写入 CRM 只能由人工审批动作触发');
  }

  const db = deps.store.read();
  const proposal = db.proposals.find((p) => p.id === params.proposalId);
  if (!proposal) {
    throw new Error(`PROPOSAL_NOT_FOUND: ${params.proposalId}`);
  }
  const opp = db.opportunities.find((o) => o.id === proposal.opportunity_id);
  if (!opp) {
    throw new Error(`OPPORTUNITY_NOT_FOUND: ${proposal.opportunity_id}`);
  }

  const now = new Date().toISOString();

  if (params.rejectAll) {
    for (const c of proposal.changes) {
      if (c.review_decision !== 'reject') c.review_decision = 'reject';
    }
    proposal.status = 'rejected';
    proposal.updated_at = now;
    const log: AuditLog = {
      id: makeId('aud'),
      timestamp: now,
      proposal_id: proposal.id,
      opportunity_id: opp.id,
      actor: 'human_review',
      action: 'review_updated',
      detail: '人工放弃并拒绝整个提案，未修改任何 CRM 字段。',
    };
    db.audit_logs.unshift(log);
    deps.store.write(db);
    return {
      ok: true,
      proposal,
      opportunity: opp,
      applied_fields: [],
      skipped_fields: proposal.changes.map((c) => c.field_label),
      audit_logs: [log],
    };
  }

  // 待写入的条目：accept 或 edit
  const candidateChanges = proposal.changes.filter(
    (c) => c.review_decision === 'accept' || c.review_decision === 'edit',
  );

  // 字段级乐观锁检查（仅对未指定 keep_live/force_overwrite 的字段拦截）
  const conflicts: ConflictDetail[] = [];
  for (const c of candidateChanges) {
    const fieldKey = makeFieldKey(c.target_object, c.field_path);
    const liveVersion = opp.field_versions[fieldKey] ?? opp.field_versions[c.field_path] ?? 0;
    const liveValue = opp.fields[fieldKey] ?? opp.fields[c.field_path] ?? '未填写';
    const resolution = params.resolutions?.[c.id] ?? c.conflict_resolution;

    const hasVersionDrift = liveVersion !== c.base_version;
    const hasValueDrift = liveValue !== c.base_value;

    if ((hasVersionDrift || hasValueDrift) && !resolution) {
      conflicts.push({
        change_id: c.id,
        field_path: fieldKey,
        field_label: c.field_label,
        base_value: c.base_value,
        base_version: c.base_version,
        live_value: liveValue,
        live_version: liveVersion,
        proposed_value: c.review_decision === 'edit' ? (c.edited_value ?? c.proposed_value) : c.proposed_value,
      });
    }
  }

  if (conflicts.length > 0) {
    proposal.status = 'conflict';
    proposal.updated_at = now;
    db.audit_logs.unshift({
      id: makeId('aud'),
      timestamp: now,
      proposal_id: proposal.id,
      opportunity_id: opp.id,
      actor: 'guard',
      action: 'commit_conflict_blocked',
      detail: `乐观锁拦截提交：发现 ${conflicts.length} 个字段在审核期间被他人修改（${conflicts.map((x) => x.field_label).join('、')}）。`,
      metadata: { conflicts },
    });
    deps.store.write(db);
    return {
      ok: false,
      status: 409,
      proposal,
      conflicts,
    };
  }

  // 无未解决冲突，执行原子写入
  const appliedFields: string[] = [];
  const skippedFields: string[] = [];
  const newLogs: AuditLog[] = [];

  for (const c of proposal.changes) {
    const fieldKey = makeFieldKey(c.target_object, c.field_path);
    const resolution = params.resolutions?.[c.id] ?? c.conflict_resolution;

    if (c.review_decision === 'pending') {
      c.review_decision = 'skipped';
      skippedFields.push(c.field_label);
      continue;
    }

    if (c.review_decision === 'reject' || c.review_decision === 'skipped') {
      skippedFields.push(c.field_label);
      continue;
    }

    if (resolution === 'keep_live') {
      c.conflict_resolution = 'keep_live';
      c.review_decision = 'skipped';
      skippedFields.push(`${c.field_label}（保留线上值）`);
      continue;
    }

    if (resolution === 'force_overwrite') {
      c.conflict_resolution = 'force_overwrite';
    }

    const finalValue = c.review_decision === 'edit' ? (c.edited_value ?? c.proposed_value) : c.proposed_value;
    const prevVersion = opp.field_versions[fieldKey] ?? 0;
    const prevValue = opp.fields[fieldKey] ?? '未填写';
    opp.fields[fieldKey] = finalValue;
    opp.field_versions[fieldKey] = prevVersion + 1;
    opp.updated_at = now;

    appliedFields.push(c.field_label);
    const log: AuditLog = {
      id: makeId('aud'),
      timestamp: now,
      proposal_id: proposal.id,
      opportunity_id: opp.id,
      actor: 'human_review',
      action: 'crm_written',
      detail: `写入字段「${c.field_label}」：${prevValue} → ${finalValue}${resolution === 'force_overwrite' ? '（冲突裁决：强制覆盖）' : ''}`,
      metadata: {
        field_key: fieldKey,
        previous_value: prevValue,
        new_value: finalValue,
        previous_version: prevVersion,
        new_version: prevVersion + 1,
        evidence_type: c.evidence_type,
        auto_downgraded: c.auto_downgraded,
        conflict_resolution: resolution ?? 'none',
      },
    };
    newLogs.push(log);
    db.audit_logs.unshift(log);
  }

  proposal.status = appliedFields.length === 0 ? 'rejected' : skippedFields.length > 0 ? 'partially_applied' : 'applied';
  proposal.updated_at = now;
  deps.store.write(db);

  return {
    ok: true,
    proposal,
    opportunity: opp,
    applied_fields: appliedFields,
    skipped_fields: skippedFields,
    audit_logs: newLogs,
  };
}

/**
 * 供场景 3 模拟同事在审核期间并发修改 CRM 字段
 */
export function simulateConcurrentEdit(
  params: {
    opportunityId: string;
    fieldKey: string;
    newValue: string;
    actor?: string;
  },
  deps: { store: JsonStore },
): Opportunity {
  const db = deps.store.read();
  const opp = db.opportunities.find((o) => o.id === params.opportunityId);
  if (!opp) {
    throw new Error(`OPPORTUNITY_NOT_FOUND: ${params.opportunityId}`);
  }

  const prevValue = opp.fields[params.fieldKey] ?? '未填写';
  const prevVersion = opp.field_versions[params.fieldKey] ?? 0;
  const now = new Date().toISOString();

  opp.fields[params.fieldKey] = params.newValue;
  opp.field_versions[params.fieldKey] = prevVersion + 1;
  opp.updated_at = now;

  const label = FIELD_LABELS[params.fieldKey] ?? params.fieldKey;
  db.audit_logs.unshift({
    id: makeId('aud'),
    timestamp: now,
    opportunity_id: opp.id,
    actor: 'other_sales_rep',
    action: 'concurrent_edit_simulated',
    detail: `${params.actor ?? '同事'}并发修改「${label}」：${prevValue} → ${params.newValue}（版本 v${prevVersion} → v${prevVersion + 1}）。`,
  });

  deps.store.write(db);
  return opp;
}

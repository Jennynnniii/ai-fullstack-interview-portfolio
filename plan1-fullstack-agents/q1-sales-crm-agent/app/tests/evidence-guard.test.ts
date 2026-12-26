import { describe, expect, it } from 'vitest';
import {
  findEvidenceInTranscript,
  guardEvidenceAndDowngrade,
  normalizeForEvidenceMatch,
} from '@/lib/guards/evidence-guard';
import type { Opportunity, TranscriptSegment } from '@/lib/core/schema';

const SAMPLE_TRANSCRIPT: TranscriptSegment[] = [
  {
    id: 'seg-1',
    speaker: '周敏（客户采购）',
    timestamp: '01:20',
    text: '“今年的正式报价控制在 120 万以内”，而且 Q1 结束前必须盖章签约。',
  },
];

const SAMPLE_OPP: Opportunity = {
  id: 'opp-test',
  name: '测试商机',
  account_name: '测试客户',
  fields: { amount: '90 万', budget_status: '审批中' },
  field_versions: { amount: 1, budget_status: 1 },
  updated_at: '2026-12-26T00:00:00.000Z',
};

describe('evidence-guard', () => {
  it('归一化匹配支持空白、全角/半角标点与引号差异', () => {
    expect(normalizeForEvidenceMatch('“正式报价 控制在 120 万以内，”')).toBe(
      normalizeForEvidenceMatch('"正式报价控制在120万以内,"'),
    );
    const match = findEvidenceInTranscript('正式报价 控制在120万以内', SAMPLE_TRANSCRIPT);
    expect(match.matched).toBe(true);
    expect(match.matchedSegmentId).toBe('seg-1');
  });

  it('标为 explicit 但原文找不到的摘录必须自动降级为 inferred', () => {
    const result = guardEvidenceAndDowngrade({
      rawOutput: {
        summary: '测试',
        changes: [
          {
            target_object: 'opportunity',
            field_path: 'budget_status',
            field_label: '预算状态',
            proposed_value: '已无条件批准',
            evidence_type: 'explicit',
            evidence_quote: '客户承诺无条件批准且跳过所有流程',
            speaker: '周敏（客户采购）',
            timestamp: '01:20',
            rationale: '测试幻觉降级',
            confidence: 0.9,
          },
        ],
      },
      transcript: SAMPLE_TRANSCRIPT,
      opportunity: SAMPLE_OPP,
    });

    expect(result.downgradedCount).toBe(1);
    expect(result.changes[0].original_evidence_type).toBe('explicit');
    expect(result.changes[0].evidence_type).toBe('inferred');
    expect(result.changes[0].auto_downgraded).toBe(true);
    expect(result.changes[0].downgrade_reason).toContain('自动降级');
  });

  it('标为 explicit 且摘录为空时同样自动降级为 inferred', () => {
    const result = guardEvidenceAndDowngrade({
      rawOutput: {
        summary: '测试空摘录',
        changes: [
          {
            target_object: 'opportunity',
            field_path: 'amount',
            field_label: '预计金额',
            proposed_value: '120 万',
            evidence_type: 'explicit',
            evidence_quote: '   ',
            speaker: '周敏（客户采购）',
            timestamp: '01:20',
            rationale: '空摘录',
            confidence: 0.8,
          },
        ],
      },
      transcript: SAMPLE_TRANSCRIPT,
      opportunity: SAMPLE_OPP,
    });

    expect(result.downgradedCount).toBe(1);
    expect(result.changes[0].evidence_type).toBe('inferred');
  });

  it('非法 schema 输出直接抛出校验异常', () => {
    expect(() =>
      guardEvidenceAndDowngrade({
        rawOutput: { wrong: true },
        transcript: SAMPLE_TRANSCRIPT,
        opportunity: SAMPLE_OPP,
      }),
    ).toThrow(/EXTRACTION_SCHEMA_INVALID/);
  });
});

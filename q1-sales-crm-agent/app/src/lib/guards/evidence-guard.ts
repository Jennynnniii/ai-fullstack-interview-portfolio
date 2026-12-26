import {
  type ExtractionOutput,
  ExtractionOutputSchema,
  type Opportunity,
  type TranscriptSegment,
  type ValidatedFieldChange,
  makeFieldKey,
} from '@/lib/core/schema';

/**
 * 归一化文本用于确定性子串校验：
 * - 去除首尾空白
 * - 合并连续空白
 * - 统一常见全角/英文标点与引号
 */
export function normalizeForEvidenceMatch(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/[“”「」『』"']/g, '"')
    .replace(/[，,]/g, ',')
    .replace(/[。\.]/g, '.')
    .replace(/[：:]/g, ':')
    .replace(/[；;]/g, ';')
    .replace(/[（(]/g, '(')
    .replace(/[）)]/g, ')')
    .replace(/[！!]/g, '!')
    .replace(/[？?]/g, '?');
}

export interface EvidenceMatchResult {
  matched: boolean;
  matchedSegmentId?: string;
}

export function findEvidenceInTranscript(
  quote: string,
  segments: TranscriptSegment[],
): EvidenceMatchResult {
  const normalizedQuote = normalizeForEvidenceMatch(quote);
  if (!normalizedQuote || normalizedQuote.length < 2) {
    return { matched: false };
  }

  // 优先匹配单个说话人片段
  for (const seg of segments) {
    if (normalizeForEvidenceMatch(seg.text).includes(normalizedQuote)) {
      return { matched: true, matchedSegmentId: seg.id };
    }
  }

  // 兜底：跨片段拼接文本匹配
  const joined = normalizeForEvidenceMatch(segments.map((s) => s.text).join(' '));
  if (joined.includes(normalizedQuote)) {
    return { matched: true, matchedSegmentId: segments[0]?.id };
  }

  return { matched: false };
}

export interface GuardResult {
  summary: string;
  changes: ValidatedFieldChange[];
  rawCount: number;
  downgradedCount: number;
  droppedInvalidCount: number;
  downgradeReasons: string[];
}

/**
 * 权威守卫（硬约束 2）：
 * 1. 使用 Zod 重新校验外部/模型/Dify 输出；
 * 2. 所有标为 explicit 但原文找不到的摘录，自动降级为 inferred 并记录 downgrade_reason；
 * 3. 记录匹配的 transcript segment id 供前端点击定位。
 */
export function guardEvidenceAndDowngrade(params: {
  rawOutput: unknown;
  transcript: TranscriptSegment[];
  opportunity: Opportunity;
  idPrefix?: string;
}): GuardResult {
  const parsed = ExtractionOutputSchema.safeParse(params.rawOutput);
  if (!parsed.success) {
    throw new Error(`EXTRACTION_SCHEMA_INVALID: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  }

  const output: ExtractionOutput = parsed.data;
  const downgradeReasons: string[] = [];
  let downgradedCount = 0;

  const validated: ValidatedFieldChange[] = output.changes.map((item, idx) => {
    const fieldKey = makeFieldKey(item.target_object, item.field_path);
    const baseValue = params.opportunity.fields[fieldKey] ?? params.opportunity.fields[item.field_path] ?? '未填写';
    const baseVersion = params.opportunity.field_versions[fieldKey] ?? params.opportunity.field_versions[item.field_path] ?? 0;

    const match = findEvidenceInTranscript(item.evidence_quote, params.transcript);
    let effectiveType = item.evidence_type;
    let autoDowngraded = false;
    let downgradeReason: string | undefined;

    if (item.evidence_type === 'explicit' && !match.matched) {
      effectiveType = 'inferred';
      autoDowngraded = true;
      downgradedCount += 1;
      downgradeReason = item.evidence_quote.trim()
        ? '模型标为 explicit，但摘录未通过原文归一化子串校验，系统已自动降级为 inferred'
        : '模型标为 explicit，但原文摘录为空，系统已自动降级为 inferred';
      downgradeReasons.push(`${item.field_path}: ${downgradeReason}`);
    }

    return {
      ...item,
      id: `${params.idPrefix ?? 'chg'}-${idx + 1}`,
      base_value: baseValue,
      base_version: baseVersion,
      original_evidence_type: item.evidence_type,
      evidence_type: effectiveType,
      auto_downgraded: autoDowngraded,
      downgrade_reason: downgradeReason,
      matched_segment_id: match.matchedSegmentId,
      review_decision: 'pending',
    };
  });

  return {
    summary: output.summary,
    changes: validated,
    rawCount: output.changes.length,
    downgradedCount,
    droppedInvalidCount: 0,
    downgradeReasons,
  };
}

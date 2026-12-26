import { L2ReviewOutputSchema, type ComplianceIssue, type L2ReviewOutput } from "../core/schemas";

export interface GuardResult {
  readonly schemaValid: boolean;
  readonly acceptedSemanticIssues: ComplianceIssue[];
  readonly appliedDisambiguations: Map<
    string,
    {
      contextType: L2ReviewOutput["disambiguations"][number]["contextType"];
      confidence: number;
      evidenceQuote: string;
      explanation: string;
    }
  >;
  readonly dropReasons: string[];
}

export const DISAMBIGUATION_CONFIDENCE_THRESHOLD = 0.85;

const WHITESPACE_RE = /[\s\u200B-\u200D\uFEFF\u3000]/;

const PUNCT_NORMALIZE_MAP: Readonly<Record<string, string>> = {
  "，": ",",
  "。": ".",
  "！": "!",
  "？": "?",
  "；": ";",
  "：": ":",
  "“": '"',
  "”": '"',
  "‘": "'",
  "’": "'",
  "（": "(",
  "）": ")",
  "【": "[",
  "】": "]",
  "《": "<",
  "》": ">",
  "—": "-",
  "–": "-",
  "·": ".",
  "、": ",",
};

function normalizeCharForQuoteMatch(ch: string): string {
  const mappedPunct = PUNCT_NORMALIZE_MAP[ch];
  if (mappedPunct) return mappedPunct;
  const code = ch.charCodeAt(0);
  if (code >= 0xff01 && code <= 0xff5e) {
    return String.fromCharCode(code - 0xfee0).toLowerCase();
  }
  return ch.toLowerCase();
}

function normalizeForQuoteMatch(text: string): { normalized: string; spans: Array<{ start: number; end: number }> } {
  const chars: string[] = [];
  const spans: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < text.length; i += 1) {
    const raw = text[i];
    if (WHITESPACE_RE.test(raw)) continue;
    chars.push(normalizeCharForQuoteMatch(raw));
    spans.push({ start: i, end: i + 1 });
  }
  return { normalized: chars.join(""), spans };
}

/**
 * 校验引文是否真实存在于原文中，并返回原文精确区间 [start, end)：
 * 1. 优先精确子串匹配；
 * 2. 若因模型输出导致空白或全/半角标点差异，则执行归一化匹配并反查原文起止下标；
 * 3. 若归一化后仍不存在，返回 null（绝不放过伪造引文）。
 */
export function findQuoteSpanInText(
  originalText: string,
  quote: string
): { start: number; end: number; matchedText: string } | null {
  if (!quote || !quote.trim()) return null;

  const exactIdx = originalText.indexOf(quote);
  if (exactIdx !== -1) {
    return {
      start: exactIdx,
      end: exactIdx + quote.length,
      matchedText: originalText.slice(exactIdx, exactIdx + quote.length),
    };
  }

  const origNorm = normalizeForQuoteMatch(originalText);
  const quoteNorm = normalizeForQuoteMatch(quote);
  if (!quoteNorm.normalized) return null;

  const normIdx = origNorm.normalized.indexOf(quoteNorm.normalized);
  if (normIdx === -1) return null;

  const start = origNorm.spans[normIdx]?.start;
  const end = origNorm.spans[normIdx + quoteNorm.normalized.length - 1]?.end;
  if (start === undefined || end === undefined || end <= start) return null;

  return {
    start,
    end,
    matchedText: originalText.slice(start, end),
  };
}

/**
 * 本地 [G] 守卫校验（无论输出来自 Mock / OpenAI / Dify，都必须经过同一套硬约束守卫）：
 * 1. Zod schema 强校验；
 * 2. AI 语义问题 quote 必须真实存在于原文中（支持空白与全/半角标点归一化），且 clause / explanation 非空；
 * 3. 上下文消歧仅对 disambiguable=true 的规则生效，硬红线一律拒绝 AI 豁免；
 * 4. 消歧必须满足置信度 ≥ 0.85 且 evidenceQuote 真实存在于原文中。
 */
export function guardL2Output(
  originalText: string,
  l1Hits: readonly ComplianceIssue[],
  rawOutput: unknown
): GuardResult {
  const dropReasons: string[] = [];
  const parsed = L2ReviewOutputSchema.safeParse(rawOutput);

  if (!parsed.success) {
    dropReasons.push(`schema_invalid: ${parsed.error.issues[0]?.message ?? "unknown"}`);
    return {
      schemaValid: false,
      acceptedSemanticIssues: [],
      appliedDisambiguations: new Map(),
      dropReasons,
    };
  }

  const acceptedSemanticIssues: ComplianceIssue[] = [];
  for (let i = 0; i < parsed.data.semanticIssues.length; i += 1) {
    const item = parsed.data.semanticIssues[i];
    const span = findQuoteSpanInText(originalText, item.quote);
    if (!span) {
      dropReasons.push(`semantic_quote_not_in_text: ${item.quote}`);
      continue;
    }
    if (!item.clause.trim() || !item.explanation.trim()) {
      dropReasons.push(`semantic_missing_evidence_or_explanation: ${item.quote}`);
      continue;
    }
    acceptedSemanticIssues.push({
      id: `ai-${i}-${span.start}-${span.end}`,
      start: span.start,
      end: span.end,
      quote: span.matchedText,
      source: "ai",
      category: item.category,
      severity: item.severity,
      originalSeverity: item.severity,
      disambiguable: false,
      clause: item.clause.trim(),
      explanation: item.explanation.trim(),
      suggestion: item.suggestion.trim(),
    });
  }

  const l1Map = new Map(l1Hits.map((h) => [h.id, h]));
  const appliedDisambiguations: GuardResult["appliedDisambiguations"] = new Map();

  for (const dis of parsed.data.disambiguations) {
    if (dis.decision !== "exempt") continue;
    const hit = l1Map.get(dis.ruleIssueId);
    if (!hit) {
      dropReasons.push(`disambiguation_unknown_rule_id: ${dis.ruleIssueId}`);
      continue;
    }
    if (!hit.disambiguable) {
      dropReasons.push(`disambiguation_blocked_hardline: ${hit.ruleId ?? hit.id}`);
      continue;
    }
    if (dis.confidence < DISAMBIGUATION_CONFIDENCE_THRESHOLD) {
      dropReasons.push(`disambiguation_low_confidence: ${hit.id} (${dis.confidence})`);
      continue;
    }
    if (dis.contextType === "none") {
      dropReasons.push(`disambiguation_invalid_context: ${hit.id}`);
      continue;
    }
    const evidenceSpan = findQuoteSpanInText(originalText, dis.evidenceQuote);
    if (!evidenceSpan) {
      dropReasons.push(`disambiguation_evidence_not_in_text: ${hit.id}`);
      continue;
    }
    appliedDisambiguations.set(hit.id, {
      contextType: dis.contextType,
      confidence: dis.confidence,
      evidenceQuote: evidenceSpan.matchedText,
      explanation: dis.explanation,
    });
  }

  return {
    schemaValid: true,
    acceptedSemanticIssues,
    appliedDisambiguations,
    dropReasons,
  };
}

import type {
  RawLLMAnswer,
  ResolvedCitation,
  RetrievedChunk,
} from "../core/types";
import { normalizeForSubstringMatch } from "../core/text";

export interface CitationGuardResult {
  passed: boolean;
  reason?: string;
  citations: ResolvedCitation[];
}

/**
 * 第③层引用合法性守卫（严格整条降级策略）：
 * 1. 当 answerable === true 且有正文时，citations 必须非空；
 * 2. 每条引用的 chunkId 必须存在于本次 retrievedChunks 中；
 * 3. 每条引用的 quote（空白归一化后）必须是对应召回片段原文的真实连续子串。
 * 任一条件失败即返回 passed: false，由上层整条降级为 layer3_citation_guard 拒答。
 */
export function verifyCitations(
  raw: RawLLMAnswer,
  retrievedChunks: RetrievedChunk[]
): CitationGuardResult {
  if (!raw.answerable) {
    return { passed: true, citations: [] };
  }

  if (!raw.answer.trim()) {
    return {
      passed: false,
      reason: "回答正文为空",
      citations: [],
    };
  }

  if (!raw.citations || raw.citations.length === 0) {
    return {
      passed: false,
      reason: "存在回答正文但没有任何引用（违反无引用回答=0不变量）",
      citations: [],
    };
  }

  const chunkMap = new Map(retrievedChunks.map((c) => [c.chunkId, c]));
  const resolved: ResolvedCitation[] = [];

  for (let i = 0; i < raw.citations.length; i++) {
    const cit = raw.citations[i];
    const target = chunkMap.get(cit.chunkId);
    if (!target) {
      return {
        passed: false,
        reason: `引用了未在本次召回列表中的片段: ${cit.chunkId}`,
        citations: [],
      };
    }

    const normQuote = normalizeForSubstringMatch(cit.quote);
    const normContent = normalizeForSubstringMatch(target.content);
    if (!normQuote || !normContent.includes(normQuote)) {
      return {
        passed: false,
        reason: `引文内容并非对应片段 (${cit.chunkId}) 的真实原文子串`,
        citations: [],
      };
    }

    resolved.push({
      index: i + 1,
      chunkId: target.chunkId,
      docId: target.docId,
      title: target.title,
      version: target.version,
      heading: target.heading,
      quote: cit.quote,
      snippet: target.content,
      bm25Normalized: target.bm25Normalized,
      semanticScore: target.semanticScore,
    });
  }

  return { passed: true, citations: resolved };
}

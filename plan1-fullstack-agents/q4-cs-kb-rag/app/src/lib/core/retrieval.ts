import type { Chunk, RetrievedChunk, StructuredEntry } from "./types";
import {
  extractCodes,
  extractQueryElements,
  getSynonyms,
  tokenize,
} from "./text";

export interface RetrievalConfig {
  topK?: number;
  rrfK?: number;
  bm25K1?: number;
  bm25B?: number;
}

export interface RetrievalResult {
  chunks: RetrievedChunk[];
  maxBm25Normalized: number;
  maxSemanticScore: number;
  lookupHit: string | null;
}

/**
 * 结构化知识精确查找：命中错误码或会员等级主键时直接精确返回并附真实源片段。
 */
export function exactStructuredLookup(
  query: string,
  entries: StructuredEntry[],
  activeChunks: Chunk[]
): { entry: StructuredEntry; chunk: Chunk } | null {
  const codes = extractCodes(query);
  if (codes.length === 0) return null;

  const chunkMap = new Map(activeChunks.map((c) => [c.chunkId, c]));

  for (const code of codes) {
    const entry = entries.find((e) => e.key.toUpperCase() === code);
    if (!entry) continue;
    const chunk = chunkMap.get(entry.chunkId);
    if (chunk) {
      return { entry, chunk };
    }
  }

  return null;
}

function expandWithSynonyms(elements: string[]): Map<string, number> {
  const weights = new Map<string, number>();
  for (const el of elements) {
    for (const t of tokenize(el)) {
      weights.set(t, Math.max(weights.get(t) ?? 0, 1.0));
    }
    weights.set(el.toLowerCase(), Math.max(weights.get(el.toLowerCase()) ?? 0, 1.0));
    for (const syn of getSynonyms(el)) {
      weights.set(syn.toLowerCase(), Math.max(weights.get(syn.toLowerCase()) ?? 0, 0.85));
      for (const st of tokenize(syn)) {
        weights.set(st, Math.max(weights.get(st) ?? 0, 0.7));
      }
    }
  }
  return weights;
}

/**
 * 本地纯 TS 混合检索：
 * - BM25（仅对去停用词后的查询实词计算，按该查询 TF=1 的理论最大分归一化到 0~1，用于第①层绝对相关度判断）
 * - 轻量语义检索（基于核心实词 + 领域同义词的 IDF 加权覆盖度 0~1，用于第①层绝对相关度判断）
 * - RRF（仅用于融合排序，绝不参与第①层阈值判断）
 */
export function hybridRetrieve(
  query: string,
  chunks: Chunk[],
  config: RetrievalConfig = {}
): RetrievalResult {
  const topK = config.topK ?? 5;
  const rrfK = config.rrfK ?? 60;
  const k1 = config.bm25K1 ?? 1.5;
  const b = config.bm25B ?? 0.75;

  if (chunks.length === 0 || !query.trim()) {
    return {
      chunks: [],
      maxBm25Normalized: 0,
      maxSemanticScore: 0,
      lookupHit: null,
    };
  }

  const N = chunks.length;
  const docTexts = chunks.map((c) => `${c.title} ${c.heading} ${c.content}`);
  const docLowerTexts = docTexts.map((t) => t.toLowerCase());
  const docTokensList = docTexts.map((t) => tokenize(t));
  const avgDl =
    docTokensList.reduce((acc, toks) => acc + toks.length, 0) / N || 1;

  // 文档频率 DF
  const df = new Map<string, number>();
  for (const toks of docTokensList) {
    const uniq = new Set(toks);
    for (const t of uniq) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }

  const idf = (t: string): number => {
    const n = df.get(t) ?? 0;
    return Math.log(1 + (N - n + 0.5) / (n + 0.5));
  };

  // 去停用词后的核心查询要素
  const queryElements = extractQueryElements(query);
  const bm25Terms = Array.from(
    new Set([
      ...queryElements.flatMap((el) => tokenize(el)),
      ...extractCodes(query).map((c) => c.toLowerCase()),
    ])
  );
  // 若实词提取为空，回退到原始分词
  const effectiveTerms = bm25Terms.length > 0 ? bm25Terms : Array.from(new Set(tokenize(query)));

  // 以每个查询词在平均文档长度出现 1 次的 BM25 分数作为理论基准满分（0~1 稳定可解释）
  const theoreticalMaxBm25 =
    effectiveTerms.reduce(
      (acc, t) => acc + idf(t) * ((1 * (k1 + 1)) / (1 + k1)),
      0
    ) || 1;

  const queryCodes = extractCodes(query).map((c) => c.toLowerCase());
  const semExpanded = expandWithSynonyms(queryElements);
  const semWeightSum =
    Array.from(queryElements).reduce((acc, el) => {
      const termDf = df.get(el.toLowerCase()) ?? 0;
      return acc + Math.log(1 + N / (termDf + 1));
    }, 0) || 1;

  const scored = chunks.map((chunk, i) => {
    const docTokens = docTokensList[i];
    const dl = docTokens.length;
    const tfMap = new Map<string, number>();
    for (const t of docTokens) {
      tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
    }

    let bm25Raw = 0;
    for (const t of effectiveTerms) {
      const f = tfMap.get(t) ?? 0;
      if (f === 0) continue;
      const denom = f + k1 * (1 - b + b * (dl / avgDl));
      bm25Raw += idf(t) * ((f * (k1 + 1)) / denom);
    }

    const lowerText = docLowerTexts[i];
    const hasExactCode =
      queryCodes.length > 0 && queryCodes.some((c) => lowerText.includes(c));
    let bm25Normalized = Math.min(1, bm25Raw / theoreticalMaxBm25);
    if (hasExactCode) {
      bm25Normalized = Math.max(bm25Normalized, 0.95);
    }

    // 轻量语义相关度：基于核心查询要素及其同义词在文档中的 IDF 加权命中率（0~1）
    let matchedSemWeight = 0;
    for (const el of queryElements) {
      const elLower = el.toLowerCase();
      const termDf = df.get(elLower) ?? 0;
      const w = Math.log(1 + N / (termDf + 1));
      if (lowerText.includes(elLower)) {
        matchedSemWeight += w;
        continue;
      }
      const syns = getSynonyms(elLower);
      if (syns.some((s) => lowerText.includes(s))) {
        matchedSemWeight += w * 0.85;
      }
    }

    // 辅助：加上细分同义词 token 命中加成（用于更口语的改写）
    let subTokenBonus = 0;
    for (const [k, v] of semExpanded) {
      if (k.length >= 2 && lowerText.includes(k)) {
        subTokenBonus += v;
      }
    }
    const maxSub = Math.max(1, semExpanded.size);
    const semanticScore = Math.min(
      1,
      Math.max(
        matchedSemWeight / semWeightSum,
        (subTokenBonus / maxSub) * 0.95
      )
    );

    return {
      chunk,
      bm25Raw,
      bm25Normalized,
      semanticScore,
    };
  });

  // 分别按 BM25 和语义分排序以计算 RRF（RRF 仅用于融合排序）
  const bm25Order = [...scored].sort(
    (a, b) => b.bm25Normalized - a.bm25Normalized
  );
  const semOrder = [...scored].sort(
    (a, b) => b.semanticScore - a.semanticScore
  );

  const bm25Rank = new Map<string, number>();
  const semRank = new Map<string, number>();
  bm25Order.forEach((item, idx) => bm25Rank.set(item.chunk.chunkId, idx + 1));
  semOrder.forEach((item, idx) => semRank.set(item.chunk.chunkId, idx + 1));

  const fused: RetrievedChunk[] = scored
    .map((item) => {
      const r1 = bm25Rank.get(item.chunk.chunkId) ?? N + 1;
      const r2 = semRank.get(item.chunk.chunkId) ?? N + 1;
      const rrfScore = 1 / (rrfK + r1) + 1 / (rrfK + r2);
      return {
        ...item.chunk,
        bm25Raw: Number(item.bm25Raw.toFixed(4)),
        bm25Normalized: Number(item.bm25Normalized.toFixed(4)),
        semanticScore: Number(item.semanticScore.toFixed(4)),
        rrfScore: Number(rrfScore.toFixed(6)),
        rank: 0,
        matchedBy: "hybrid" as const,
      };
    })
    .sort((a, b) => {
      if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
      return b.bm25Normalized - a.bm25Normalized;
    })
    .slice(0, topK)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  const maxBm25Normalized = scored.reduce(
    (m, s) => Math.max(m, s.bm25Normalized),
    0
  );
  const maxSemanticScore = scored.reduce(
    (m, s) => Math.max(m, s.semanticScore),
    0
  );

  return {
    chunks: fused,
    maxBm25Normalized: Number(maxBm25Normalized.toFixed(4)),
    maxSemanticScore: Number(maxSemanticScore.toFixed(4)),
    lookupHit: null,
  };
}

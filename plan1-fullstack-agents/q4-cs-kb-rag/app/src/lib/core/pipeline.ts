import crypto from "crypto";
import type {
  AskResponse,
  DocumentVersion,
  FaultMode,
  ProviderName,
  RetrievedChunk,
  StructuredEntry,
} from "./types";
import { chunkDocuments } from "./chunker";
import {
  filterActiveRetrievedChunks,
  getTodayISO,
  selectActiveVersions,
} from "./version-filter";
import { exactStructuredLookup, hybridRetrieve } from "./retrieval";
import { stripCitationsForCustomer } from "./text";
import { verifyCitations } from "../guards/citation-guard";
import type { LLMProvider } from "../providers/interface";
import { MockProvider } from "../providers/mock-provider";
import { OpenAICompatibleProvider } from "../providers/openai-provider";
import { DifyProvider } from "../providers/dify-provider";

export const DEFAULT_BM25_THRESHOLD = Number(
  process.env.BM25_THRESHOLD ?? 0.22
);
export const DEFAULT_SEMANTIC_THRESHOLD = Number(
  process.env.SEMANTIC_THRESHOLD ?? 0.28
);

export interface AskInput {
  query: string;
  faultMode?: FaultMode;
  today?: string;
  bm25Threshold?: number;
  semanticThreshold?: number;
  topK?: number;
}

export interface AskDeps {
  docs: DocumentVersion[];
  structuredEntries: StructuredEntry[];
  provider?: LLMProvider;
}

export function createProvider(name?: ProviderName): LLMProvider {
  const target =
    name ??
    ((process.env.AI_PROVIDER as ProviderName | undefined) || "mock");
  if (target === "openai") return new OpenAICompatibleProvider();
  if (target === "dify") return new DifyProvider();
  return new MockProvider();
}

function makeRefusalResponse(params: {
  traceId: string;
  refusalLayer: AskResponse["refusalLayer"];
  answer: string;
  retrievedChunks: RetrievedChunk[];
  trace: AskResponse["trace"];
}): AskResponse {
  return {
    traceId: params.traceId,
    status: "refused",
    refusalLayer: params.refusalLayer,
    answer: params.answer,
    customerScript: null,
    citations: [],
    retrievedChunks: params.retrievedChunks,
    trace: params.trace,
  };
}

/**
 * 统一最高测试缝：UI、API、Vitest、npm run eval 全部调用此函数。
 */
export async function askQuestion(
  input: AskInput,
  deps: AskDeps
): Promise<AskResponse> {
  const startAll = performance.now();
  const traceId = `tr_${crypto.randomBytes(6).toString("hex")}`;
  const timestamp = new Date().toISOString();
  const query = input.query.trim();
  const faultMode: FaultMode = input.faultMode ?? "none";
  const today = input.today ?? getTodayISO();
  const bm25Threshold = input.bm25Threshold ?? DEFAULT_BM25_THRESHOLD;
  const semanticThreshold =
    input.semanticThreshold ?? DEFAULT_SEMANTIC_THRESHOLD;
  const provider = deps.provider ?? createProvider();

  // 1. 生效版本过滤
  const activeDocs = selectActiveVersions(deps.docs, today);
  const activeChunks = chunkDocuments(activeDocs);

  // 2. Dify 模式：远端同时负责检索与生成，回到 app 后映射 retriever_resources 并做版本二次过滤 + 第①/③层校验
  if (provider.name === "dify") {
    const llmStart = performance.now();
    try {
      const out = await provider.generate({
        query,
        retrievedChunks: [],
        faultMode,
      });
      const llmMs = Math.round(performance.now() - llmStart);
      const rawDifyChunks = out.difyRetrievedChunks ?? [];
      const { activeChunks: filteredChunks, filteredOutCount } =
        filterActiveRetrievedChunks(rawDifyChunks, deps.docs, today);

      const maxSem = filteredChunks.reduce(
        (m, c) => Math.max(m, c.semanticScore),
        0
      );

      // 读取端第①层兜底：若过滤掉过期版本后无任何片段达到语义阈值，直接拒答
      if (filteredChunks.length === 0 || maxSem < semanticThreshold) {
        return makeRefusalResponse({
          traceId,
          refusalLayer: "layer1_low_score",
          answer:
            "不知道，过滤过期版本后的生效召回片段不足以达到相关度阈值，已按安全策略拒答。",
          retrievedChunks: filteredChunks,
          trace: {
            traceId,
            timestamp,
            query,
            provider: provider.name,
            model: out.model,
            latencyMs: Math.round(performance.now() - startAll),
            retrievalMs: 0,
            llmMs,
            llmCalled: true,
            promptTokens: out.promptTokens,
            completionTokens: out.completionTokens,
            maxBm25Normalized: 0,
            maxSemanticScore: maxSem,
            bm25Threshold,
            semanticThreshold,
            lookupHit: null,
            guardTriggered: true,
            guardReason: `Dify 有效召回 maxSem=${maxSem} < ${semanticThreshold}（已过滤过期片段 ${filteredOutCount} 条）`,
            refusalLayer: "layer1_low_score",
            faultMode,
            filteredOutChunksCount: filteredOutCount,
          },
        });
      }

      if (!out.raw.answerable) {
        return makeRefusalResponse({
          traceId,
          refusalLayer: "layer2_insufficient",
          answer: `不知道，当前生效知识库不足以回答该问题。${out.raw.refusalReason ? `（${out.raw.refusalReason}）` : ""}`,
          retrievedChunks: filteredChunks,
          trace: {
            traceId,
            timestamp,
            query,
            provider: provider.name,
            model: out.model,
            latencyMs: Math.round(performance.now() - startAll),
            retrievalMs: 0,
            llmMs,
            llmCalled: true,
            promptTokens: out.promptTokens,
            completionTokens: out.completionTokens,
            maxBm25Normalized: 0,
            maxSemanticScore: maxSem,
            bm25Threshold,
            semanticThreshold,
            lookupHit: null,
            guardTriggered: true,
            guardReason: out.raw.refusalReason ?? "证据不足",
            refusalLayer: "layer2_insufficient",
            faultMode,
            filteredOutChunksCount: filteredOutCount,
          },
        });
      }

      const guard = verifyCitations(out.raw, filteredChunks);
      if (!guard.passed) {
        return makeRefusalResponse({
          traceId,
          refusalLayer: "layer3_citation_guard",
          answer: `不知道，回答未通过引用合法性校验（${guard.reason}），已强制降级为拒答。`,
          retrievedChunks: filteredChunks,
          trace: {
            traceId,
            timestamp,
            query,
            provider: provider.name,
            model: out.model,
            latencyMs: Math.round(performance.now() - startAll),
            retrievalMs: 0,
            llmMs,
            llmCalled: true,
            promptTokens: out.promptTokens,
            completionTokens: out.completionTokens,
            maxBm25Normalized: 0,
            maxSemanticScore: maxSem,
            bm25Threshold,
            semanticThreshold,
            lookupHit: null,
            guardTriggered: true,
            guardReason: guard.reason,
            refusalLayer: "layer3_citation_guard",
            faultMode,
            filteredOutChunksCount: filteredOutCount,
          },
        });
      }

      return {
        traceId,
        status: "answered",
        refusalLayer: "none",
        answer: out.raw.answer,
        customerScript: stripCitationsForCustomer(out.raw.answer),
        citations: guard.citations,
        retrievedChunks: filteredChunks,
        trace: {
          traceId,
          timestamp,
          query,
          provider: provider.name,
          model: out.model,
          latencyMs: Math.round(performance.now() - startAll),
          retrievalMs: 0,
          llmMs,
          llmCalled: true,
          promptTokens: out.promptTokens,
          completionTokens: out.completionTokens,
          maxBm25Normalized: 0,
          maxSemanticScore: maxSem,
          bm25Threshold,
          semanticThreshold,
          lookupHit: null,
          guardTriggered: false,
          refusalLayer: "none",
          faultMode,
          filteredOutChunksCount: filteredOutCount,
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return makeRefusalResponse({
        traceId,
        refusalLayer: "fallback_error",
        answer: `服务暂时不可用（${msg}），已按安全策略拒答，请稍后重试或上报知识缺口。`,
        retrievedChunks: [],
        trace: {
          traceId,
          timestamp,
          query,
          provider: provider.name,
          model: provider.model,
          latencyMs: Math.round(performance.now() - startAll),
          retrievalMs: 0,
          llmMs: Math.round(performance.now() - llmStart),
          llmCalled: true,
          promptTokens: 0,
          completionTokens: 0,
          maxBm25Normalized: 0,
          maxSemanticScore: 0,
          bm25Threshold,
          semanticThreshold,
          lookupHit: null,
          guardTriggered: true,
          guardReason: msg,
          refusalLayer: "fallback_error",
          faultMode,
          filteredOutChunksCount: 0,
        },
      });
    }
  }

  // 3. 结构化精确查找优先通道（仅在非故障注入场景直接命中，故障注入时走生成以便演示第③层/兜底）
  const retrievalStart = performance.now();
  const exactHit = exactStructuredLookup(
    query,
    deps.structuredEntries,
    activeChunks
  );

  if (exactHit && faultMode === "none") {
    const retrievalMs = Math.round(performance.now() - retrievalStart);
    const exactRetrieved: RetrievedChunk[] = [
      {
        ...exactHit.chunk,
        bm25Raw: 1,
        bm25Normalized: 1,
        semanticScore: 1,
        rrfScore: 1,
        rank: 1,
        matchedBy: "exact_table",
      },
    ];

    const raw = {
      answerable: true,
      answer: `${exactHit.entry.summary}[1]`,
      citations: [
        {
          chunkId: exactHit.chunk.chunkId,
          quote: exactHit.entry.quote,
        },
      ],
    };

    const guard = verifyCitations(raw, exactRetrieved);
    if (guard.passed) {
      return {
        traceId,
        status: "answered",
        refusalLayer: "none",
        answer: raw.answer,
        customerScript: stripCitationsForCustomer(raw.answer),
        citations: guard.citations,
        retrievedChunks: exactRetrieved,
        trace: {
          traceId,
          timestamp,
          query,
          provider: provider.name,
          model: "structured-exact-lookup",
          latencyMs: Math.round(performance.now() - startAll),
          retrievalMs,
          llmMs: 0,
          llmCalled: false,
          promptTokens: 0,
          completionTokens: 0,
          maxBm25Normalized: 1,
          maxSemanticScore: 1,
          bm25Threshold,
          semanticThreshold,
          lookupHit: exactHit.entry.key,
          guardTriggered: false,
          refusalLayer: "none",
          faultMode,
          filteredOutChunksCount: 0,
        },
      };
    }
  }

  // 4. 本地混合检索（BM25 归一化 + 语义余弦相似度；RRF 仅用于融合排序）
  const retrieval = hybridRetrieve(query, activeChunks, {
    topK: input.topK ?? 5,
  });
  const retrievalMs = Math.round(performance.now() - retrievalStart);

  // 5. 第①层守卫：基于按查询归一化后的 BM25 和语义检索绝对相关度判定（不用 RRF）
  const passLayer1 =
    retrieval.maxBm25Normalized >= bm25Threshold ||
    retrieval.maxSemanticScore >= semanticThreshold;

  if (!passLayer1 && faultMode === "none") {
    return makeRefusalResponse({
      traceId,
      refusalLayer: "layer1_low_score",
      answer:
        "不知道，当前生效知识库中没有检索到足够相关的内容（已按第①层阈值拒答，未调用 LLM）。",
      retrievedChunks: retrieval.chunks,
      trace: {
        traceId,
        timestamp,
        query,
        provider: provider.name,
        model: provider.model,
        latencyMs: Math.round(performance.now() - startAll),
        retrievalMs,
        llmMs: 0,
        llmCalled: false,
        promptTokens: 0,
        completionTokens: 0,
        maxBm25Normalized: retrieval.maxBm25Normalized,
        maxSemanticScore: retrieval.maxSemanticScore,
        bm25Threshold,
        semanticThreshold,
        lookupHit: null,
        guardTriggered: true,
        guardReason: `maxBm25=${retrieval.maxBm25Normalized} < ${bm25Threshold} && maxSem=${retrieval.maxSemanticScore} < ${semanticThreshold}`,
        refusalLayer: "layer1_low_score",
        faultMode,
        filteredOutChunksCount: 0,
      },
    });
  }

  // 6. 调用 LLM Provider 生成带引用回答
  const llmStart = performance.now();
  let llmOutput;
  try {
    llmOutput = await provider.generate({
      query,
      retrievedChunks: retrieval.chunks,
      faultMode,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return makeRefusalResponse({
      traceId,
      refusalLayer: "fallback_error",
      answer: `服务暂时不可用（${msg}），已按安全策略拒答，请稍后重试或上报知识缺口。`,
      retrievedChunks: retrieval.chunks,
      trace: {
        traceId,
        timestamp,
        query,
        provider: provider.name,
        model: provider.model,
        latencyMs: Math.round(performance.now() - startAll),
        retrievalMs,
        llmMs: Math.round(performance.now() - llmStart),
        llmCalled: true,
        promptTokens: 0,
        completionTokens: 0,
        maxBm25Normalized: retrieval.maxBm25Normalized,
        maxSemanticScore: retrieval.maxSemanticScore,
        bm25Threshold,
        semanticThreshold,
        lookupHit: null,
        guardTriggered: true,
        guardReason: msg,
        refusalLayer: "fallback_error",
        faultMode,
        filteredOutChunksCount: 0,
      },
    });
  }
  const llmMs = Math.round(performance.now() - llmStart);

  // 7. 第②层拒答：模型判定证据不足
  if (!llmOutput.raw.answerable) {
    return makeRefusalResponse({
      traceId,
      refusalLayer: "layer2_insufficient",
      answer: `不知道，已召回相关文档但不足以回答该问题。${llmOutput.raw.refusalReason ? `（${llmOutput.raw.refusalReason}）` : ""}`,
      retrievedChunks: retrieval.chunks,
      trace: {
        traceId,
        timestamp,
        query,
        provider: provider.name,
        model: llmOutput.model,
        latencyMs: Math.round(performance.now() - startAll),
        retrievalMs,
        llmMs,
        llmCalled: true,
        promptTokens: llmOutput.promptTokens,
        completionTokens: llmOutput.completionTokens,
        maxBm25Normalized: retrieval.maxBm25Normalized,
        maxSemanticScore: retrieval.maxSemanticScore,
        bm25Threshold,
        semanticThreshold,
        lookupHit: null,
        guardTriggered: true,
        guardReason: llmOutput.raw.refusalReason ?? "证据不足",
        refusalLayer: "layer2_insufficient",
        faultMode,
        filteredOutChunksCount: 0,
      },
    });
  }

  // 8. 第③层守卫：chunkId + quote 原文子串双校验，失败整条降级拒答
  const guard = verifyCitations(llmOutput.raw, retrieval.chunks);
  if (!guard.passed) {
    return makeRefusalResponse({
      traceId,
      refusalLayer: "layer3_citation_guard",
      answer: `不知道，回答未通过引用合法性校验（${guard.reason}），已强制整条降级为拒答。`,
      retrievedChunks: retrieval.chunks,
      trace: {
        traceId,
        timestamp,
        query,
        provider: provider.name,
        model: llmOutput.model,
        latencyMs: Math.round(performance.now() - startAll),
        retrievalMs,
        llmMs,
        llmCalled: true,
        promptTokens: llmOutput.promptTokens,
        completionTokens: llmOutput.completionTokens,
        maxBm25Normalized: retrieval.maxBm25Normalized,
        maxSemanticScore: retrieval.maxSemanticScore,
        bm25Threshold,
        semanticThreshold,
        lookupHit: null,
        guardTriggered: true,
        guardReason: guard.reason,
        refusalLayer: "layer3_citation_guard",
        faultMode,
        filteredOutChunksCount: 0,
      },
    });
  }

  return {
    traceId,
    status: "answered",
    refusalLayer: "none",
    answer: llmOutput.raw.answer,
    customerScript: stripCitationsForCustomer(llmOutput.raw.answer),
    citations: guard.citations,
    retrievedChunks: retrieval.chunks,
    trace: {
      traceId,
      timestamp,
      query,
      provider: provider.name,
      model: llmOutput.model,
      latencyMs: Math.round(performance.now() - startAll),
      retrievalMs,
      llmMs,
      llmCalled: true,
      promptTokens: llmOutput.promptTokens,
      completionTokens: llmOutput.completionTokens,
      maxBm25Normalized: retrieval.maxBm25Normalized,
      maxSemanticScore: retrieval.maxSemanticScore,
      bm25Threshold,
      semanticThreshold,
      lookupHit: null,
      guardTriggered: false,
      refusalLayer: "none",
      faultMode,
      filteredOutChunksCount: 0,
    },
  };
}

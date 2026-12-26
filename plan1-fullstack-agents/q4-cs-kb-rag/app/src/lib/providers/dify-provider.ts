import type { GenerateInput, GenerateOutput, LLMProvider } from "./interface";
import { RawLLMAnswerSchema, type RetrievedChunk } from "../core/types";
import { normalizeForSubstringMatch } from "../core/text";

export interface DifyRetrieverResource {
  position?: number;
  dataset_id?: string;
  dataset_name?: string;
  document_id?: string;
  document_name?: string;
  segment_id?: string;
  score?: number;
  content?: string;
}

/**
 * 解析 document_name 中可选的 [docId@version] 约定标记，便于版本二次过滤与溯源。
 */
function parseDocMetaFromName(name: string, fallbackDocId: string) {
  const m = name.match(/\[([^@\]]+)@([^\]]+)\]/);
  if (m) {
    return {
      docId: m[1].trim(),
      version: m[2].trim(),
      title: name.replace(m[0], "").trim() || name,
    };
  }
  return {
    docId: fallbackDocId,
    version: "",
    title: name,
  };
}

/**
 * 将 Dify Chatflow 返回的 metadata.retriever_resources 映射为内部 RetrievedChunk[]，
 * 以便统一进入读取端版本二次过滤与第③层 citationGuard 校验。
 */
export function mapDifyRetrieverResources(
  resources: DifyRetrieverResource[] = []
): RetrievedChunk[] {
  return resources.map((res, idx) => {
    const rawDocId = res.document_id ?? `dify-doc-${idx}`;
    const docName = res.document_name ?? rawDocId;
    const meta = parseDocMetaFromName(docName, rawDocId);
    const position = res.position ?? idx + 1;
    const chunkId = res.segment_id ?? `${rawDocId}#c${position}`;
    const score = typeof res.score === "number" ? res.score : 0;

    return {
      chunkId,
      docId: meta.docId,
      title: meta.title,
      version: meta.version,
      heading: res.dataset_name ?? "Dify 知识库",
      content: res.content ?? "",
      bm25Raw: 0,
      bm25Normalized: 0,
      semanticScore: Number(Math.max(0, Math.min(1, score)).toFixed(4)),
      rrfScore: 0,
      rank: position,
      matchedBy: "dify",
    };
  });
}

export class DifyProvider implements LLMProvider {
  readonly name = "dify" as const;
  readonly model = "dify-chatflow";
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(config?: { baseUrl?: string; apiKey?: string }) {
    this.baseUrl = (
      config?.baseUrl ??
      process.env.DIFY_BASE_URL ??
      "https://api.dify.ai/v1"
    ).replace(/\/$/, "");
    this.apiKey = config?.apiKey ?? process.env.DIFY_API_KEY_QA ?? "";
  }

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    if (!this.apiKey) {
      throw new Error("未配置 DIFY_API_KEY_QA，无法调用 DifyProvider");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(`${this.baseUrl}/chat-messages`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          inputs: {},
          query: input.query,
          response_mode: "blocking",
          user: "cs-agent-workbench",
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Dify API HTTP ${res.status}: ${text.slice(0, 200)}`);
      }

      const data = await res.json();
      const resources: DifyRetrieverResource[] =
        data?.metadata?.retriever_resources ?? [];
      const difyChunks = mapDifyRetrieverResources(resources);

      const rawAnswerText: string = data?.answer ?? "";
      const cleanedJson = rawAnswerText
        .trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      let parsed;
      try {
        // 如果 Dify Chatflow 按约定输出 JSON，直接用 Zod 解析
        parsed = RawLLMAnswerSchema.parse(JSON.parse(cleanedJson));
        // 兼容 Dify {{#context#}} 未向 LLM 暴露 segment_id 时模型返回序号或错绑相邻片段：
        // 1) 若 chunkId 是 1-indexed 序号，先映射为对应召回片段的真实 segment_id；
        // 2) 若当前绑定的 chunkId 不存在或不包含该 quote，则在本次真实召回集合 difyChunks 中按归一化原文子串查找并重绑定；
        // 3) 若在任何召回片段中都找不到真实连续子串，原样保留交给第③层 citationGuard 拒答。
        const chunkMap = new Map(difyChunks.map((c) => [c.chunkId, c]));
        parsed = {
          ...parsed,
          citations: parsed.citations.map((cit) => {
            let candidateId = cit.chunkId.trim();
            if (/^\d+$/.test(candidateId)) {
              const pos = Number(candidateId);
              const hit =
                difyChunks.find((c) => c.rank === pos) ?? difyChunks[pos - 1];
              if (hit) candidateId = hit.chunkId;
            }

            const normQuote = normalizeForSubstringMatch(cit.quote);
            const currentTarget = chunkMap.get(candidateId);
            if (
              currentTarget &&
              normQuote &&
              normalizeForSubstringMatch(currentTarget.content).includes(
                normQuote
              )
            ) {
              return { ...cit, chunkId: currentTarget.chunkId };
            }

            if (normQuote) {
              const rebound = difyChunks.find((c) =>
                normalizeForSubstringMatch(c.content).includes(normQuote)
              );
              if (rebound) {
                return { ...cit, chunkId: rebound.chunkId };
              }
            }

            return { ...cit, chunkId: candidateId };
          }),
        };
      } catch {
        // 兼容非 JSON 纯文本模式：保守返回拒答
        parsed = {
          answerable: false,
          refusalReason:
            "Dify 返回内容未遵循 JSON 引用契约，已按安全策略降级为拒答",
          answer: "",
          citations: [],
        };
      }

      return {
        raw: parsed,
        model: "dify-chatflow",
        promptTokens: data?.metadata?.usage?.prompt_tokens ?? 0,
        completionTokens: data?.metadata?.usage?.completion_tokens ?? 0,
        difyRetrievedChunks: difyChunks,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

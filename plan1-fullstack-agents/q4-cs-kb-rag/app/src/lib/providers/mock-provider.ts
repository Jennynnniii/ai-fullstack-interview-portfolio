import type { GenerateInput, GenerateOutput, LLMProvider } from "./interface";
import { extractQueryElements, getSynonyms, normalizeText } from "../core/text";
import type { RetrievedChunk } from "../core/types";

function termMatchesText(term: string, normText: string): boolean {
  const lower = term.toLowerCase();
  if (normText.includes(lower)) return true;
  for (const syn of getSynonyms(lower)) {
    if (normText.includes(syn)) return true;
  }
  return false;
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[。！？；\n])/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
}

function scoreSentenceForQuery(sentence: string, elements: string[]): number {
  const norm = normalizeText(sentence);
  let hits = 0;
  for (const el of elements) {
    if (termMatchesText(el, norm)) hits++;
  }
  return hits;
}

/**
 * 确定性 MockProvider：
 * - 第②层“证据不足”完全基于通用的查询要素覆盖度规则，禁止按题目文本或用例 ID 硬编码。
 * - 当召回片段中缺乏提问中的关键区分要素，或总覆盖度低于 0.6 时，返回 answerable: false。
 * - 当判定可答时，从最相关的 1~2 个片段逐字截取原文子串作为 quote，并组装带角标 [1][2] 的回答。
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock" as const;
  readonly model = "mock-deterministic-v1";

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    const { query, retrievedChunks, faultMode = "none" } = input;

    if (faultMode === "timeout") {
      throw new Error("MOCK_TIMEOUT: 模型调用超过 8000ms 超时");
    }
    if (faultMode === "provider_error") {
      throw new Error("MOCK_PROVIDER_ERROR: 上游服务不可用 (503)");
    }

    const firstChunk = retrievedChunks[0];

    if (faultMode === "hallucinated_citation" && firstChunk) {
      return {
        raw: {
          answerable: true,
          answer: `根据内部规定，该情况可直接全额补偿。[1]`,
          citations: [
            {
              chunkId: "doc-fake-hallucinated@v9.9#c99",
              quote: "这是一条从未召回过的伪造引用条款。",
            },
          ],
        },
        model: this.model,
        promptTokens: 120,
        completionTokens: 48,
      };
    }

    if (faultMode === "missing_citation" && firstChunk) {
      return {
        raw: {
          answerable: true,
          answer: "根据内部政策，客户可直接申请无门槛退款，无需提供任何凭证。",
          citations: [],
        },
        model: this.model,
        promptTokens: 110,
        completionTokens: 32,
      };
    }

    if (faultMode === "tampered_quote" && firstChunk) {
      return {
        raw: {
          answerable: true,
          answer: "系统支持在任意时间无条件全额退款。[1]",
          citations: [
            {
              chunkId: firstChunk.chunkId,
              quote: "系统支持在任意时间无条件全额退款且无需审核",
            },
          ],
        },
        model: this.model,
        promptTokens: 115,
        completionTokens: 40,
      };
    }

    if (retrievedChunks.length === 0) {
      return {
        raw: {
          answerable: false,
          refusalReason: "未召回任何可用知识片段",
          answer: "",
          citations: [],
        },
        model: this.model,
        promptTokens: 40,
        completionTokens: 16,
      };
    }

    // 第②层通用判定：计算核心查询要素在召回片段中的覆盖度
    const elements = extractQueryElements(query);
    const combinedNorm = normalizeText(
      retrievedChunks
        .map((c) => `${c.title} ${c.heading} ${c.content}`)
        .join(" ")
    );

    const matched: string[] = [];
    const missing: string[] = [];
    for (const el of elements) {
      if (termMatchesText(el, combinedNorm)) {
        matched.push(el);
      } else {
        missing.push(el);
      }
    }

    const coverage = elements.length === 0 ? 1 : matched.length / elements.length;
    const hasMissingDistinguishingEntity = missing.some((m) => m.length >= 2);

    if (elements.length > 0 && (coverage < 0.6 || (missing.length >= 1 && coverage < 0.8 && hasMissingDistinguishingEntity))) {
      return {
        raw: {
          answerable: false,
          refusalReason: `召回片段中缺少问题关键要素：${missing.join("、")}（要素覆盖度 ${Math.round(coverage * 100)}%）`,
          answer: "",
          citations: [],
        },
        model: this.model,
        promptTokens: 180,
        completionTokens: 42,
      };
    }

    // 从得分最高的 1~2 个片段中提取最相关的原文句子，保证 quote 100% 为真实连续子串
    const picked: Array<{ chunk: RetrievedChunk; quote: string }> = [];
    const usedDocIds = new Set<string>();

    // 先按查询要素命中最优的跨文档片段挑选
    const rankedForAnswer = [...retrievedChunks].sort((a, b) => {
      const sa = scoreSentenceForQuery(
        `${a.title} ${a.heading} ${a.content}`,
        elements
      );
      const sb = scoreSentenceForQuery(
        `${b.title} ${b.heading} ${b.content}`,
        elements
      );
      if (sb !== sa) return sb - sa;
      return a.rank - b.rank;
    });

    for (const chunk of rankedForAnswer) {
      if (picked.length >= 2) break;
      const sentences = splitSentences(chunk.content);
      if (sentences.length === 0) continue;

      const bestSentence = [...sentences].sort(
        (a, b) =>
          scoreSentenceForQuery(b, elements) - scoreSentenceForQuery(a, elements)
      )[0];

      // 优先补充不同文档或当前尚无引用的片段
      if (picked.length === 0 || !usedDocIds.has(chunk.docId) || scoreSentenceForQuery(bestSentence, elements) > 0) {
        // 如果同一篇文档的第二个片段完全没命中查询词，跳过避免噪音
        if (picked.length > 0 && scoreSentenceForQuery(bestSentence, elements) === 0) {
          continue;
        }
        picked.push({ chunk, quote: bestSentence });
        usedDocIds.add(chunk.docId);
      }
    }

    if (picked.length === 0) {
      return {
        raw: {
          answerable: false,
          refusalReason: "召回片段无法提取有效引文句子",
          answer: "",
          citations: [],
        },
        model: this.model,
        promptTokens: 150,
        completionTokens: 20,
      };
    }

    const answerLines = picked.map(
      (item, idx) => `${item.quote}[${idx + 1}]`
    );

    return {
      raw: {
        answerable: true,
        answer: answerLines.join(" "),
        citations: picked.map((item) => ({
          chunkId: item.chunk.chunkId,
          quote: item.quote,
        })),
      },
      model: this.model,
      promptTokens: 160 + retrievedChunks.length * 60,
      completionTokens: 65,
    };
  }
}

import { describe, it, expect, vi, afterEach } from "vitest";
import {
  DifyProvider,
  mapDifyRetrieverResources,
} from "@/lib/providers/dify-provider";
import { askQuestion } from "@/lib/core/pipeline";
import { loadSeedDocuments, loadStructuredEntries } from "@/lib/core/store";
import { verifyCitations } from "@/lib/guards/citation-guard";
import type { LLMProvider } from "@/lib/providers/interface";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("dify-provider mapping & double version filtering", () => {
  it("maps Dify retriever_resources into internal RetrievedChunk[]", () => {
    const mapped = mapDifyRetrieverResources([
      {
        position: 1,
        dataset_name: "客服知识库",
        document_id: "uuid-123",
        document_name: "七天无理由退货规则 [doc-return-policy@v2.1]",
        segment_id: "seg-001",
        score: 0.88,
        content: "消费者自签收商品次日起 7 个自然日内可发起无理由退货。",
      },
    ]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].chunkId).toBe("seg-001");
    expect(mapped[0].docId).toBe("doc-return-policy");
    expect(mapped[0].version).toBe("v2.1");
    expect(mapped[0].title).toBe("七天无理由退货规则");
    expect(mapped[0].semanticScore).toBe(0.88);
  });

  it("downgrades via layer 3 if Dify cites a chunk from an expired document version filtered out at read time", async () => {
    const fakeDifyProvider: LLMProvider = {
      name: "dify",
      model: "dify-chatflow-mock",
      async generate() {
        return {
          raw: {
            answerable: true,
            answer: "旧规则说 5 天内可以退货。[1]",
            citations: [
              {
                chunkId: "seg-expired",
                quote: "消费者自签收商品次日起 5 个自然日内可发起无理由退货",
              },
            ],
          },
          model: "dify-chatflow-mock",
          promptTokens: 100,
          completionTokens: 40,
          difyRetrievedChunks: mapDifyRetrieverResources([
            {
              position: 1,
              document_id: "uuid-old",
              document_name: "七天无理由退货规则 [doc-return-policy@v1.0]",
              segment_id: "seg-expired",
              score: 0.92,
              content: "消费者自签收商品次日起 5 个自然日内可发起无理由退货。",
            },
          ]),
        };
      },
    };

    const res = await askQuestion(
      { query: "七天无理由退货几天", today: "2026-12-26" },
      {
        docs: loadSeedDocuments(),
        structuredEntries: loadStructuredEntries(),
        provider: fakeDifyProvider,
      }
    );

    expect(res.status).toBe("refused");
    expect(res.refusalLayer).toBe("layer1_low_score");
    expect(res.trace.filteredOutChunksCount).toBe(1);
  });

  it("rebinds citation to the real matching retrieved chunk when LLM picks a wrong adjacent ID", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          answer: JSON.stringify({
            answerable: true,
            answer: "退货商品须保持原包装完整。[1]",
            citations: [
              {
                chunkId: "seg-2",
                quote: "退回商品须保持原包装完整，不影响二次销售。",
              },
            ],
          }),
          metadata: {
            retriever_resources: [
              {
                position: 1,
                document_id: "uuid-1",
                document_name: "七天无理由退货规则 [doc-return-policy@v2.1]",
                segment_id: "seg-1",
                score: 0.85,
                content: "退回商品须保持原包装完整，不影响二次销售。",
              },
              {
                position: 2,
                document_id: "uuid-2",
                document_name: "退换货运费承担规范 [doc-shipping-fee@v1.2]",
                segment_id: "seg-2",
                score: 0.78,
                content: "因商品质量问题导致的退换货，往返运费由平台承担。",
              },
            ],
          },
        }),
      })
    );

    const provider = new DifyProvider({ apiKey: "app-test" });
    const out = await provider.generate({
      query: "退货条件是什么",
      retrievedChunks: [],
    });
    expect(out.raw.citations[0].chunkId).toBe("seg-1");
    const guard = verifyCitations(out.raw, out.difyRetrievedChunks ?? []);
    expect(guard.passed).toBe(true);
    expect(guard.citations[0].chunkId).toBe("seg-1");
  });

  it("keeps genuinely fabricated quote un-rebound so layer 3 guard rejects it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          answer: JSON.stringify({
            answerable: true,
            answer: "支持永久无条件全额退款。[1]",
            citations: [
              {
                chunkId: "seg-1",
                quote: "支持永久无条件全额退款且无需寄回商品。",
              },
            ],
          }),
          metadata: {
            retriever_resources: [
              {
                position: 1,
                document_id: "uuid-1",
                document_name: "七天无理由退货规则 [doc-return-policy@v2.1]",
                segment_id: "seg-1",
                score: 0.85,
                content: "退回商品须保持原包装完整，不影响二次销售。",
              },
            ],
          },
        }),
      })
    );

    const provider = new DifyProvider({ apiKey: "app-test" });
    const out = await provider.generate({
      query: "退货条件是什么",
      retrievedChunks: [],
    });
    const guard = verifyCitations(out.raw, out.difyRetrievedChunks ?? []);
    expect(guard.passed).toBe(false);
    expect(guard.reason).toContain("真实原文子串");
  });
});

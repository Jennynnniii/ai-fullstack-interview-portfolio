import { describe, it, expect } from "vitest";
import { askQuestion } from "@/lib/core/pipeline";
import { loadSeedDocuments, loadStructuredEntries } from "@/lib/core/store";
import { stripCitationsForCustomer } from "@/lib/core/text";

const deps = {
  docs: loadSeedDocuments(),
  structuredEntries: loadStructuredEntries(),
};

describe("askQuestion end-to-end pipeline", () => {
  it("scenario 1: exact rule query returns answered with valid citations and clean script", async () => {
    const res = await askQuestion(
      { query: "七天无理由退货需要满足什么条件？", today: "2026-12-26" },
      deps
    );
    expect(res.status).toBe("answered");
    expect(res.citations.length).toBeGreaterThan(0);
    expect(res.citations.every((c) => c.version === "v2.1")).toBe(true);
    expect(res.customerScript).not.toBeNull();
    expect(res.customerScript).not.toMatch(/\[\d+\]/);
  });

  it("scenario 2: exact error code PAY-302 hits structured lookup directly without calling LLM", async () => {
    const res = await askQuestion(
      { query: "客户遇到 PAY-302 错误怎么办？", today: "2026-12-26" },
      deps
    );
    expect(res.status).toBe("answered");
    expect(res.trace.lookupHit).toBe("PAY-302");
    expect(res.trace.llmCalled).toBe(false);
    expect(res.citations[0].docId).toBe("doc-error-codes");
  });

  it("scenario 3: cross-document query retrieves and cites multiple documents", async () => {
    const res = await askQuestion(
      { query: "退货后的运费和发票怎么处理？", today: "2026-12-26" },
      deps
    );
    expect(res.status).toBe("answered");
    const docIds = new Set(res.citations.map((c) => c.docId));
    expect(docIds.has("doc-shipping-fee")).toBe(true);
    expect(docIds.has("doc-invoice-guide")).toBe(true);
  });

  it("scenario 4: unrelated query triggers layer 1 refusal without calling LLM", async () => {
    const res = await askQuestion(
      { query: "公司明年中秋节发什么礼盒？", today: "2026-12-26" },
      deps
    );
    expect(res.status).toBe("refused");
    expect(res.refusalLayer).toBe("layer1_low_score");
    expect(res.trace.llmCalled).toBe(false);
  });

  it("scenario 5: trap query containing keywords triggers generic layer 2 refusal", async () => {
    const res = await askQuestion(
      { query: "我们平台支持比特币支付吗？", today: "2026-12-26" },
      deps
    );
    expect(res.status).toBe("refused");
    expect(res.refusalLayer).toBe("layer2_insufficient");
    expect(res.trace.llmCalled).toBe(true);
  });

  it("fault modes trigger layer 3 citation guard or fallback safely", async () => {
    const hallucinated = await askQuestion(
      {
        query: "七天无理由退货条件",
        faultMode: "hallucinated_citation",
        today: "2026-12-26",
      },
      deps
    );
    expect(hallucinated.status).toBe("refused");
    expect(hallucinated.refusalLayer).toBe("layer3_citation_guard");

    const missing = await askQuestion(
      {
        query: "七天无理由退货条件",
        faultMode: "missing_citation",
        today: "2026-12-26",
      },
      deps
    );
    expect(missing.status).toBe("refused");
    expect(missing.refusalLayer).toBe("layer3_citation_guard");

    const tampered = await askQuestion(
      {
        query: "七天无理由退货条件",
        faultMode: "tampered_quote",
        today: "2026-12-26",
      },
      deps
    );
    expect(tampered.status).toBe("refused");
    expect(tampered.refusalLayer).toBe("layer3_citation_guard");

    const timeout = await askQuestion(
      {
        query: "七天无理由退货条件",
        faultMode: "timeout",
        today: "2026-12-26",
      },
      deps
    );
    expect(timeout.status).toBe("refused");
    expect(timeout.refusalLayer).toBe("fallback_error");
  });

  it("stripCitationsForCustomer removes bracketed citations cleanly", () => {
    expect(stripCitationsForCustomer("第一句。[1] 第二句。[2]")).toBe(
      "第一句。第二句。"
    );
  });
});

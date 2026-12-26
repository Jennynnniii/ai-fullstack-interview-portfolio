import { describe, it, expect } from "vitest";
import { verifyCitations } from "@/lib/guards/citation-guard";
import type { RetrievedChunk } from "@/lib/core/types";

const retrieved: RetrievedChunk[] = [
  {
    chunkId: "doc-return-policy@v2.1#c0",
    docId: "doc-return-policy",
    title: "七天无理由退货规则",
    version: "v2.1",
    heading: "申请条件",
    content:
      "消费者自签收商品次日起 7 个自然日内可发起无理由退货。退回商品须保持原包装完整、吊牌未剪、配件与赠品齐全，不影响二次销售。",
    bm25Raw: 3.1,
    bm25Normalized: 0.9,
    semanticScore: 0.85,
    rrfScore: 0.032,
    rank: 1,
  },
];

describe("citation-guard (layer 3)", () => {
  it("passes when citations are non-empty, chunkId is retrieved, and quote is a real substring", () => {
    const res = verifyCitations(
      {
        answerable: true,
        answer: "签收次日起 7 天内可无理由退货。[1]",
        citations: [
          {
            chunkId: "doc-return-policy@v2.1#c0",
            quote: "消费者自签收商品次日起 7 个自然日内可发起无理由退货。",
          },
        ],
      },
      retrieved
    );
    expect(res.passed).toBe(true);
    expect(res.citations).toHaveLength(1);
  });

  it("blocks answer with zero citations", () => {
    const res = verifyCitations(
      {
        answerable: true,
        answer: "签收次日起 7 天内可无理由退货。",
        citations: [],
      },
      retrieved
    );
    expect(res.passed).toBe(false);
    expect(res.reason).toContain("没有任何引用");
  });

  it("blocks hallucinated chunkId not present in retrieved chunks", () => {
    const res = verifyCitations(
      {
        answerable: true,
        answer: "签收次日起 7 天内可无理由退货。[1]",
        citations: [
          {
            chunkId: "doc-fake@v9.9#c0",
            quote: "消费者自签收商品次日起 7 个自然日内可发起无理由退货。",
          },
        ],
      },
      retrieved
    );
    expect(res.passed).toBe(false);
    expect(res.reason).toContain("未在本次召回列表");
  });

  it("blocks tampered quote that is not a verbatim substring of the chunk", () => {
    const res = verifyCitations(
      {
        answerable: true,
        answer: "签收次日起 30 天内可无理由退货。[1]",
        citations: [
          {
            chunkId: "doc-return-policy@v2.1#c0",
            quote: "消费者自签收商品次日起 30 个自然日内可发起无理由退货。",
          },
        ],
      },
      retrieved
    );
    expect(res.passed).toBe(false);
    expect(res.reason).toContain("真实原文子串");
  });

  it("allows harmless markdown formatting and punctuation differences when content is a real substring", () => {
    const mdChunks: RetrievedChunk[] = [
      {
        ...retrieved[0],
        content:
          "## 申请条件\n- **退回商品**须保持`原包装`完整，不影响二次销售。",
      },
    ];
    const res = verifyCitations(
      {
        answerable: true,
        answer: "退回商品须保持原包装完整。[1]",
        citations: [
          {
            chunkId: "doc-return-policy@v2.1#c0",
            quote: "退回商品须保持原包装完整,不影响二次销售.",
          },
        ],
      },
      mdChunks
    );
    expect(res.passed).toBe(true);
    expect(res.citations).toHaveLength(1);
  });

  it("strictly downgrades entire answer when mixing one valid and one invalid citation", () => {
    const res = verifyCitations(
      {
        answerable: true,
        answer: "合法部分[1]，非法部分[2]。",
        citations: [
          {
            chunkId: "doc-return-policy@v2.1#c0",
            quote: "消费者自签收商品次日起 7 个自然日内可发起无理由退货。",
          },
          {
            chunkId: "doc-unknown@v1.0#c0",
            quote: "不存在的片段",
          },
        ],
      },
      retrieved
    );
    expect(res.passed).toBe(false);
    expect(res.citations).toHaveLength(0);
  });
});

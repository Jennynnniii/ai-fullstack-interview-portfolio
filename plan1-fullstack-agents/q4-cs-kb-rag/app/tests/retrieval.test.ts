import { describe, it, expect } from "vitest";
import { chunkDocuments } from "@/lib/core/chunker";
import { selectActiveVersions } from "@/lib/core/version-filter";
import { exactStructuredLookup, hybridRetrieve } from "@/lib/core/retrieval";
import { loadSeedDocuments, loadStructuredEntries } from "@/lib/core/store";

const activeDocs = selectActiveVersions(loadSeedDocuments(), "2026-12-26");
const chunks = chunkDocuments(activeDocs);
const entries = loadStructuredEntries();

describe("retrieval & structured lookup", () => {
  it("matches exact error code and membership tier via structured lookup table", () => {
    const payHit = exactStructuredLookup("客户报 PAY-302 怎么办", entries, chunks);
    expect(payHit).not.toBeNull();
    expect(payHit?.entry.key).toBe("PAY-302");
    expect(payHit?.chunk.docId).toBe("doc-error-codes");

    const vipHit = exactStructuredLookup("VIP-GOLD 有哪些权益", entries, chunks);
    expect(vipHit).not.toBeNull();
    expect(vipHit?.entry.key).toBe("VIP-GOLD");
    expect(vipHit?.chunk.docId).toBe("doc-vip-benefits");
  });

  it("retrieves return policy for paraphrased query using synonym-aware semantic search", () => {
    const res = hybridRetrieve("买回来不想要了几天可以退掉", chunks);
    expect(res.chunks.length).toBeGreaterThan(0);
    expect(res.chunks.slice(0, 3).some((c) => c.docId === "doc-return-policy")).toBe(true);
    expect(res.maxSemanticScore).toBeGreaterThan(0.2);
  });

  it("returns low normalized BM25 and semantic scores for completely unrelated queries", () => {
    const res = hybridRetrieve("明天月球背面天气怎么样", chunks);
    expect(res.maxBm25Normalized).toBeLessThan(0.2);
    expect(res.maxSemanticScore).toBeLessThan(0.25);
    // 即便完全不相关，RRF 排名第 1 仍会拿到高值 (~0.0328)，这证明不能用 RRF 作第①层阈值
    expect(res.chunks[0].rrfScore).toBeGreaterThan(0.03);
  });
});

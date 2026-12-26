import { describe, it, expect } from "vitest";
import {
  classifyDocumentVersions,
  selectActiveVersions,
  filterActiveRetrievedChunks,
} from "@/lib/core/version-filter";
import type { DocumentVersion, RetrievedChunk } from "@/lib/core/types";

const sampleDocs: DocumentVersion[] = [
  {
    docId: "doc-return-policy",
    title: "七天无理由退货规则",
    version: "v1.0",
    effectiveFrom: "2024-01-01",
    expiresAt: "2025-12-31",
    tags: [],
    content: "旧版本 5 天退货",
  },
  {
    docId: "doc-return-policy",
    title: "七天无理由退货规则",
    version: "v2.0",
    effectiveFrom: "2026-01-01",
    tags: [],
    content: "中版本 7 天退货",
  },
  {
    docId: "doc-return-policy",
    title: "七天无理由退货规则",
    version: "v2.1",
    effectiveFrom: "2026-03-01",
    tags: [],
    content: "新版本 7 天退货含配件",
  },
  {
    docId: "doc-future",
    title: "未来政策",
    version: "v1.0",
    effectiveFrom: "2027-01-01",
    tags: [],
    content: "尚未生效",
  },
];

describe("version-filter", () => {
  it("selects only the latest active version per docId and excludes expired/scheduled", () => {
    const active = selectActiveVersions(sampleDocs, "2026-12-26");
    expect(active).toHaveLength(1);
    expect(active[0].docId).toBe("doc-return-policy");
    expect(active[0].version).toBe("v2.1");
  });

  it("classifies expired, superseded, active, and scheduled statuses accurately", () => {
    const classified = classifyDocumentVersions(sampleDocs, "2026-12-26");
    const byVer = new Map(
      classified.map((d) => [`${d.docId}@${d.version}`, d.status])
    );
    expect(byVer.get("doc-return-policy@v1.0")).toBe("expired");
    expect(byVer.get("doc-return-policy@v2.0")).toBe("superseded");
    expect(byVer.get("doc-return-policy@v2.1")).toBe("active");
    expect(byVer.get("doc-future@v1.0")).toBe("scheduled");
  });

  it("filters out expired/superseded chunks returned from external retriever", () => {
    const externalChunks: RetrievedChunk[] = [
      {
        chunkId: "doc-return-policy@v1.0#c0",
        docId: "doc-return-policy",
        title: "七天无理由退货规则",
        version: "v1.0",
        heading: "旧版",
        content: "5 天退货",
        bm25Raw: 0,
        bm25Normalized: 0,
        semanticScore: 0.9,
        rrfScore: 0,
        rank: 1,
      },
      {
        chunkId: "doc-return-policy@v2.1#c0",
        docId: "doc-return-policy",
        title: "七天无理由退货规则",
        version: "v2.1",
        heading: "新版",
        content: "7 天退货",
        bm25Raw: 0,
        bm25Normalized: 0,
        semanticScore: 0.85,
        rrfScore: 0,
        rank: 2,
      },
    ];
    const { activeChunks, filteredOutCount } = filterActiveRetrievedChunks(
      externalChunks,
      sampleDocs,
      "2026-12-26"
    );
    expect(filteredOutCount).toBe(1);
    expect(activeChunks).toHaveLength(1);
    expect(activeChunks[0].version).toBe("v2.1");
  });
});

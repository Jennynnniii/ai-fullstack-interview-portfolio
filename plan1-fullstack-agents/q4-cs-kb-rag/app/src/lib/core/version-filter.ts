import type {
  ClassifiedDocument,
  DocumentVersion,
  RetrievedChunk,
} from "./types";

function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, "")
      .split(".")
      .map((n) => parseInt(n, 10) || 0);
  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function getTodayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

/**
 * 对所有文档版本按指定日期分类为 active / expired / superseded / scheduled。
 * 规则：
 * 1. effectiveFrom > today => scheduled
 * 2. expiresAt < today => expired
 * 3. 同一 docId 剩余候选按 effectiveFrom 降序、version 语义号降序排列，仅最新一版为 active，其余为 superseded。
 */
export function classifyDocumentVersions(
  docs: DocumentVersion[],
  today: string = getTodayISO()
): ClassifiedDocument[] {
  const groups = new Map<string, DocumentVersion[]>();
  const statusMap = new Map<string, ClassifiedDocument["status"]>();

  for (const doc of docs) {
    const key = `${doc.docId}@${doc.version}`;
    if (doc.effectiveFrom > today) {
      statusMap.set(key, "scheduled");
      continue;
    }
    if (doc.expiresAt && doc.expiresAt < today) {
      statusMap.set(key, "expired");
      continue;
    }
    const list = groups.get(doc.docId) ?? [];
    list.push(doc);
    groups.set(doc.docId, list);
  }

  for (const [, list] of groups) {
    const sorted = [...list].sort((a, b) => {
      const dateCmp = b.effectiveFrom.localeCompare(a.effectiveFrom);
      if (dateCmp !== 0) return dateCmp;
      return compareSemver(b.version, a.version);
    });
    sorted.forEach((doc, idx) => {
      const key = `${doc.docId}@${doc.version}`;
      statusMap.set(key, idx === 0 ? "active" : "superseded");
    });
  }

  return docs.map((doc) => ({
    ...doc,
    status: statusMap.get(`${doc.docId}@${doc.version}`) ?? "expired",
  }));
}

export function selectActiveVersions(
  docs: DocumentVersion[],
  today: string = getTodayISO()
): DocumentVersion[] {
  return classifyDocumentVersions(docs, today)
    .filter((d) => d.status === "active")
    .map(({ status: _s, ...rest }) => rest);
}

/**
 * 读取端二次版本过滤：用于 Dify 等外部检索返回后，确保任何已过期/被替代版本的片段都不会进入守卫和回答。
 */
export function filterActiveRetrievedChunks(
  chunks: RetrievedChunk[],
  allDocs: DocumentVersion[],
  today: string = getTodayISO()
): { activeChunks: RetrievedChunk[]; filteredOutCount: number } {
  const activeDocs = selectActiveVersions(allDocs, today);
  const activeKeys = new Set(activeDocs.map((d) => `${d.docId}@${d.version}`));
  const activeDocIds = new Set(activeDocs.map((d) => d.docId));

  const activeChunks: RetrievedChunk[] = [];
  let filteredOutCount = 0;

  for (const chunk of chunks) {
    const exactKey = `${chunk.docId}@${chunk.version}`;
    if (activeKeys.has(exactKey)) {
      activeChunks.push(chunk);
      continue;
    }
    // 如果外部资源没有携带明确版本号且 docId 存在有效版本，则仅在未标记为已知旧版本时保留
    if (!chunk.version && activeDocIds.has(chunk.docId)) {
      activeChunks.push(chunk);
      continue;
    }
    // 如果本地文档表里根本没有这个 docId（如纯 Dify 托管文档），保守放行
    const knownDocId = allDocs.some((d) => d.docId === chunk.docId);
    if (!knownDocId) {
      activeChunks.push(chunk);
      continue;
    }
    filteredOutCount++;
  }

  return { activeChunks, filteredOutCount };
}

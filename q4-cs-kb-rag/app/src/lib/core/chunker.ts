import type { Chunk, DocumentVersion } from "./types";

/**
 * 按 Markdown 标题切分生效文档，生成确定性 chunkId（<docId>@<version>#c<idx>）。
 */
export function chunkDocuments(docs: DocumentVersion[]): Chunk[] {
  const chunks: Chunk[] = [];

  for (const doc of docs) {
    const lines = doc.content.split(/\r?\n/);
    let currentHeading = "正文";
    let buffer: string[] = [];
    let idx = 0;

    const flush = () => {
      const text = buffer.join("\n").trim();
      if (!text) return;
      chunks.push({
        chunkId: `${doc.docId}@${doc.version}#c${idx}`,
        docId: doc.docId,
        title: doc.title,
        version: doc.version,
        heading: currentHeading,
        content: text,
      });
      idx++;
      buffer = [];
    };

    for (const line of lines) {
      const headingMatch = line.match(/^#{2,3}\s+(.+)$/);
      if (headingMatch) {
        flush();
        currentHeading = headingMatch[1].trim();
      } else {
        buffer.push(line);
      }
    }
    flush();
  }

  return chunks;
}

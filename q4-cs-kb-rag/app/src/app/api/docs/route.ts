import { NextResponse } from "next/server";
import { classifyDocumentVersions } from "@/lib/core/version-filter";
import { addDocumentVersion, loadAllDocuments } from "@/lib/core/store";
import { DocumentVersionSchema } from "@/lib/core/types";

async function trySyncToDify(doc: {
  docId: string;
  title: string;
  version: string;
  content: string;
}): Promise<{ syncStatus: "local_only" | "synced" | "pending_manual" | "failed"; syncNote: string }> {
  const provider = process.env.AI_PROVIDER ?? "mock";
  const datasetId = process.env.DIFY_DATASET_ID;
  const datasetKey = process.env.DIFY_DATASET_API_KEY;
  const baseUrl = (process.env.DIFY_BASE_URL ?? "https://api.dify.ai/v1").replace(
    /\/$/,
    ""
  );

  if (provider !== "dify") {
    return {
      syncStatus: "local_only",
      syncNote: "当前为本地模式，已即时入本地库并参与检索",
    };
  }
  if (!datasetId || !datasetKey) {
    return {
      syncStatus: "pending_manual",
      syncNote: "已入本地库；未配置 DIFY_DATASET_ID / DIFY_DATASET_API_KEY，请在 Dify Cloud 手动同步",
    };
  }

  try {
    const res = await fetch(
      `${baseUrl}/datasets/${datasetId}/document/create_by_text`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${datasetKey}`,
        },
        body: JSON.stringify({
          name: `${doc.title} [${doc.docId}@${doc.version}]`,
          text: doc.content,
          indexing_technique: "high_quality",
          process_rule: { mode: "automatic" },
        }),
      }
    );
    if (!res.ok) {
      return {
        syncStatus: "failed",
        syncNote: `本地已入库，但同步 Dify 失败 (HTTP ${res.status})`,
      };
    }
    return {
      syncStatus: "synced",
      syncNote: "已入本地库并同步至 Dify Cloud 知识库",
    };
  } catch (err) {
    return {
      syncStatus: "failed",
      syncNote: `本地已入库，但同步 Dify 异常：${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function GET() {
  const classified = classifyDocumentVersions(loadAllDocuments());
  return NextResponse.json({
    documents: classified,
    activeCount: classified.filter((d) => d.status === "active").length,
    historicalCount: classified.filter((d) => d.status !== "active").length,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = DocumentVersionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "文档格式不正确" },
        { status: 400 }
      );
    }

    const allBefore = loadAllDocuments();
    const classified = classifyDocumentVersions([...allBefore, parsed.data]);
    const thisDocStatus = classified.find(
      (d) =>
        d.docId === parsed.data.docId && d.version === parsed.data.version
    )?.status;

    const sync =
      thisDocStatus === "active"
        ? await trySyncToDify(parsed.data)
        : {
            syncStatus: "local_only" as const,
            syncNote: `已入本地库（状态：${thisDocStatus ?? "inactive"}），非生效版本不推送到 Dify 知识库`,
          };
    const saved = addDocumentVersion({
      ...parsed.data,
      syncStatus: sync.syncStatus,
      syncNote: sync.syncNote,
    });

    return NextResponse.json({ document: saved, sync }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "新增文档失败" },
      { status: 500 }
    );
  }
}

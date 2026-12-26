import { NextResponse } from "next/server";
import { z } from "zod";
import { runComplianceCheck } from "@/lib/core/pipeline";
import { loadStore, recordPublish } from "@/lib/core/store";

const PublishSchema = z.object({
  draftId: z.string().min(1),
  title: z.string().default("未命名稿件"),
  content: z.string().min(1),
  channel: z.string().default("通用渠道"),
  aiOffline: z.boolean().default(false),
  mode: z.enum(["normal", "bypass"]).default("normal"),
  bypassReason: z.string().optional(),
});

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = PublishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数校验失败", details: parsed.error.flatten() }, { status: 400 });
  }

  const store = loadStore();
  const check = await runComplianceCheck(
    {
      title: parsed.data.title,
      content: parsed.data.content,
      channel: parsed.data.channel,
      aiOffline: parsed.data.aiOffline,
      faultMode: "none",
      recordHistory: false,
    },
    { whitelist: store.whitelist }
  );

  if (parsed.data.mode === "normal" && !check.summary.canPublish) {
    return NextResponse.json(
      {
        error: "发布门禁拦截：存在未解决的阻断项，禁止直接发布。",
        blockCount: check.summary.blockCount,
      },
      { status: 409 }
    );
  }

  if (parsed.data.mode === "bypass" && (!parsed.data.bypassReason || parsed.data.bypassReason.trim().length < 4)) {
    return NextResponse.json(
      { error: "特批绕过必须填写至少 4 个字的申请理由。" },
      { status: 400 }
    );
  }

  const updated = recordPublish({
    draftId: parsed.data.draftId,
    title: parsed.data.title,
    mode: parsed.data.mode,
    reason: parsed.data.bypassReason,
    blockCount: check.summary.blockCount,
  });

  return NextResponse.json({
    ok: true,
    mode: parsed.data.mode,
    bypassCount: updated.bypassLogs.length,
    publishCount: updated.publishLogs.length,
  });
}

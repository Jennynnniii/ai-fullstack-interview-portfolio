import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { computeMetrics } from "@/lib/core/metrics";
import { updateState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FeedbackBodySchema = z.object({
  hypothesis_id: z.string().min(1),
  vote: z.enum(["helpful", "not_helpful"]),
  comment: z.string().max(300).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await req.json()) as unknown;
  const parsed = FeedbackBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "反馈参数无效" }, { status: 400 });
  }

  const out = updateState((s) => {
    const inc = s.incidents.find((i) => i.id === id);
    if (!inc) return null;
    const record = {
      feedback_id: `fb-${crypto.randomBytes(4).toString("hex")}`,
      incident_id: id,
      hypothesis_id: parsed.data.hypothesis_id,
      vote: parsed.data.vote,
      comment: parsed.data.comment ?? "",
      created_at: new Date().toISOString(),
    };
    s.feedbacks.unshift(record);
    return { record, metrics: computeMetrics(s) };
  });

  if (!out) {
    return NextResponse.json({ error: "工单不存在" }, { status: 404 });
  }

  return NextResponse.json(out);
}

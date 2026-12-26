import { NextResponse } from "next/server";
import { z } from "zod";
import { listFeedback, recordFeedback } from "@/lib/core/store";

const FeedbackBodySchema = z.object({
  traceId: z.string().min(1),
  query: z.string().min(1),
  type: z.enum(["upvote", "downvote", "copy_script"]),
  reason: z.string().optional(),
});

export async function GET() {
  const events = listFeedback();
  const upvotes = events.filter((e) => e.type === "upvote").length;
  const downvotes = events.filter((e) => e.type === "downvote").length;
  const copies = events.filter((e) => e.type === "copy_script").length;
  return NextResponse.json({
    events,
    summary: { total: events.length, upvotes, downvotes, copies },
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = FeedbackBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数无效" },
        { status: 400 }
      );
    }
    const event = recordFeedback(parsed.data);
    return NextResponse.json({ event }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "记录反馈失败" },
      { status: 500 }
    );
  }
}

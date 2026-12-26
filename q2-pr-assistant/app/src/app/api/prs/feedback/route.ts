import { NextResponse } from "next/server";
import { z } from "zod";
import { submitCommentFeedback } from "@/lib/store";

const BodySchema = z.object({
  prId: z.string().min(1),
  commentId: z.string().min(1),
  feedback: z.enum(["accepted", "dismissed"]),
});

export async function POST(req: Request) {
  try {
    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "反馈参数不合法" }, { status: 400 });
    }
    const store = await submitCommentFeedback(parsed.data);
    return NextResponse.json(store);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "反馈保存失败" },
      { status: 400 }
    );
  }
}

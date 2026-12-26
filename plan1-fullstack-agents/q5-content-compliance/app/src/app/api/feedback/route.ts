import { NextResponse } from "next/server";
import { z } from "zod";
import { buildRuleHealthSummary, recordFalsePositive } from "@/lib/core/store";

const FeedbackSchema = z.object({
  draftId: z.string().min(1),
  ruleId: z.string().min(1),
  quote: z.string().min(1),
  reason: z.string().default("运营标记误报"),
  addToWhitelist: z.boolean().default(false),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是有效 JSON" }, { status: 400 });
  }

  const parsed = FeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "参数校验失败", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const store = recordFalsePositive(parsed.data);
  return NextResponse.json({ ok: true, health: buildRuleHealthSummary(store) });
}

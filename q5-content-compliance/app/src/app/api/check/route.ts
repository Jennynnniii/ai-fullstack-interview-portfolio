import { NextResponse } from "next/server";
import { runComplianceCheck } from "@/lib/core/pipeline";
import { CheckRequestSchema } from "@/lib/core/schemas";
import { loadStore, recordCheckResult } from "@/lib/core/store";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "请求体不是有效 JSON" }, { status: 400 });
  }

  const parsed = CheckRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "参数校验失败", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const store = loadStore();
  const result = await runComplianceCheck(parsed.data, {
    whitelist: store.whitelist,
  });

  if (parsed.data.recordHistory) {
    recordCheckResult(result);
  }

  return NextResponse.json(result);
}

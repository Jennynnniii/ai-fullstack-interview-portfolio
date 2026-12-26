import { NextResponse } from "next/server";
import { z } from "zod";
import { askQuestion } from "@/lib/core/pipeline";
import {
  appendTrace,
  loadAllDocuments,
  loadStructuredEntries,
} from "@/lib/core/store";
import { FaultModeSchema } from "@/lib/core/types";

const AskBodySchema = z.object({
  query: z.string().min(1, "提问内容不能为空"),
  faultMode: FaultModeSchema.optional(),
  topK: z.number().int().min(1).max(10).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = AskBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数无效" },
        { status: 400 }
      );
    }

    const result = await askQuestion(
      {
        query: parsed.data.query,
        faultMode: parsed.data.faultMode,
        topK: parsed.data.topK,
      },
      {
        docs: loadAllDocuments(),
        structuredEntries: loadStructuredEntries(),
      }
    );

    appendTrace(result.trace);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "服务内部错误";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

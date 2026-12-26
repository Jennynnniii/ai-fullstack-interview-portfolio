import { NextResponse } from "next/server";
import { z } from "zod";
import { FaultModeSchema } from "@/lib/core/schemas";
import { loadState, updateState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ fault_mode: loadState().fault_mode });
}

const BodySchema = z.object({ fault_mode: FaultModeSchema });

export async function POST(req: Request) {
  const body = (await req.json()) as unknown;
  const parsed = BodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "无效的故障模式" }, { status: 400 });
  }
  const fault_mode = updateState((s) => {
    s.fault_mode = parsed.data.fault_mode;
    return s.fault_mode;
  });
  return NextResponse.json({ fault_mode });
}

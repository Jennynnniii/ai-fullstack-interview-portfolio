import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createGapTicket,
  listGapTickets,
  transitionGapTicket,
} from "@/lib/core/store";
import { GapTicketStatusSchema, RefusalLayerSchema } from "@/lib/core/types";

const CreateGapSchema = z.object({
  query: z.string().min(1),
  refusalLayer: RefusalLayerSchema.default("layer1_low_score"),
  traceId: z.string().optional(),
  note: z.string().optional(),
});

const PatchGapSchema = z.object({
  id: z.string().min(1),
  status: GapTicketStatusSchema,
  note: z.string().optional(),
});

export async function GET() {
  return NextResponse.json({ tickets: listGapTickets() });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = CreateGapSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数无效" },
        { status: 400 }
      );
    }
    const ticket = createGapTicket(parsed.data);
    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "创建缺口工单失败" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json();
    const parsed = PatchGapSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "参数无效" },
        { status: 400 }
      );
    }
    const ticket = transitionGapTicket(
      parsed.data.id,
      parsed.data.status,
      parsed.data.note
    );
    return NextResponse.json({ ticket });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "状态更新失败";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { createWaiver } from "@/lib/store";
import { WaiverScopeSchema } from "@/lib/types";

const BodySchema = z.object({
  prId: z.string().min(1),
  scope: WaiverScopeSchema,
  targetId: z.string().min(1),
  reason: z.string(),
  actorRole: z.string(),
});

export async function POST(req: Request) {
  try {
    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "豁免请求参数不合法" }, { status: 400 });
    }
    const store = await createWaiver(parsed.data);
    return NextResponse.json(store);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "豁免创建失败" },
      { status: 400 }
    );
  }
}

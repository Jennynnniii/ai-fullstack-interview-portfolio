import { NextResponse } from "next/server";
import { z } from "zod";
import { rerunPrReview } from "@/lib/store";
import { FaultModeSchema, ProviderNameSchema } from "@/lib/types";

const BodySchema = z.object({
  prId: z.string().min(1),
  customDiff: z.string().optional(),
  customTitle: z.string().optional(),
  providerName: ProviderNameSchema.optional(),
  faultMode: FaultModeSchema.optional(),
});

export async function POST(req: Request) {
  try {
    const parsed = BodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "请求参数不合法" }, { status: 400 });
    }
    const store = await rerunPrReview(parsed.data);
    return NextResponse.json(store);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "重跑失败" },
      { status: 400 }
    );
  }
}

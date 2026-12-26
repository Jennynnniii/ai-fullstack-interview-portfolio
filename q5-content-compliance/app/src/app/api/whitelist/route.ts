import { NextResponse } from "next/server";
import { z } from "zod";
import { addWhitelistEntry, loadStore, removeWhitelistEntry } from "@/lib/core/store";

const WhitelistSchema = z.object({
  phrase: z.string().min(1, "白名单短语不能为空").max(60),
});

export async function GET() {
  const store = loadStore();
  return NextResponse.json({ whitelist: store.whitelist });
}

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = WhitelistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数校验失败" }, { status: 400 });
  }
  const store = addWhitelistEntry(parsed.data.phrase);
  return NextResponse.json({ whitelist: store.whitelist });
}

export async function DELETE(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = WhitelistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "参数校验失败" }, { status: 400 });
  }
  const store = removeWhitelistEntry(parsed.data.phrase);
  return NextResponse.json({ whitelist: store.whitelist });
}

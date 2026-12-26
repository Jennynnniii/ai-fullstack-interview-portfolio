import { NextResponse } from "next/server";
import { buildRuleHealthSummary, loadStore, resetStore } from "@/lib/core/store";

export async function GET() {
  const store = loadStore();
  return NextResponse.json(buildRuleHealthSummary(store));
}

export async function POST() {
  const store = resetStore();
  return NextResponse.json({ ok: true, health: buildRuleHealthSummary(store) });
}

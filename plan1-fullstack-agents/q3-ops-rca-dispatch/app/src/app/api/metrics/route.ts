import { NextResponse } from "next/server";
import { computeMetrics } from "@/lib/core/metrics";
import { loadState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const state = loadState();
  return NextResponse.json({
    fault_mode: state.fault_mode,
    metrics: computeMetrics(state),
  });
}

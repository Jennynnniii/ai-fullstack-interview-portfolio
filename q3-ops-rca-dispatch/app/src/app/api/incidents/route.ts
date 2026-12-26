import { NextResponse } from "next/server";
import { computeMetrics } from "@/lib/core/metrics";
import { loadState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const state = loadState();
  return NextResponse.json({
    incidents: state.incidents,
    notifications: state.notifications.slice(0, 50),
    fault_mode: state.fault_mode,
    metrics: computeMetrics(state),
  });
}

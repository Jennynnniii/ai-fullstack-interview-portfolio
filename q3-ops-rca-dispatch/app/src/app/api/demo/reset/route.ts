import { NextResponse } from "next/server";
import { computeMetrics } from "@/lib/core/metrics";
import { resetState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const state = resetState();
  return NextResponse.json({
    ok: true,
    incidents: state.incidents,
    notifications: state.notifications,
    fault_mode: state.fault_mode,
    metrics: computeMetrics(state),
  });
}

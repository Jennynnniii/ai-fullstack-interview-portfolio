import { NextResponse } from "next/server";
import { loadState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const state = loadState();
  const incident = state.incidents.find((item) => item.id === id);
  if (!incident) {
    return NextResponse.json({ error: "工单不存在" }, { status: 404 });
  }
  const notifications = state.notifications.filter((n) => n.incident_id === id);
  const reassignments = state.reassignments.filter((r) => r.incident_id === id);
  const feedbacks = state.feedbacks.filter((f) => f.incident_id === id);

  return NextResponse.json({
    incident,
    notifications,
    reassignments,
    feedbacks,
  });
}

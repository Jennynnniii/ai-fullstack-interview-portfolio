import { NextResponse } from "next/server";
import { scheduleSlowPathRca } from "@/lib/core/slow-path";
import { loadState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const state = loadState();
  const exists = state.incidents.some((i) => i.id === id);
  if (!exists) {
    return NextResponse.json({ error: "工单不存在" }, { status: 404 });
  }

  scheduleSlowPathRca(id, { immediate: true });
  return NextResponse.json({ ok: true, incident_id: id, status: "queued" });
}

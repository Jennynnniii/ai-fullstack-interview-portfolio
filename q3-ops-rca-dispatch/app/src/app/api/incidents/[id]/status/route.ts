import { NextResponse } from "next/server";
import { z } from "zod";
import { IncidentStatusSchema } from "@/lib/core/schemas";
import { sseBroker } from "@/lib/core/sse-broker";
import { updateState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const StatusBodySchema = z.object({
  status: IncidentStatusSchema,
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await req.json()) as unknown;
  const parsed = StatusBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "状态参数无效" }, { status: 400 });
  }

  const incident = updateState((s) => {
    const inc = s.incidents.find((i) => i.id === id);
    if (!inc) return null;
    inc.status = parsed.data.status;
    inc.updated_at = new Date().toISOString();
    return { ...inc };
  });

  if (!incident) {
    return NextResponse.json({ error: "工单不存在" }, { status: 404 });
  }

  sseBroker.publish({
    type: "incident_updated",
    incident_id: id,
    rca_status: incident.rca_status,
    incident,
    timestamp: new Date().toISOString(),
  });

  return NextResponse.json({ incident });
}

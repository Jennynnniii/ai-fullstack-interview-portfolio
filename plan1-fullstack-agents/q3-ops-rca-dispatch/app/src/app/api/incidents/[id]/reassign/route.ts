import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { sseBroker } from "@/lib/core/sse-broker";
import { updateState } from "@/lib/core/store";
import { getOnCallEngineer } from "@/lib/core/topology";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ReassignBodySchema = z.object({
  to_team: z.string().min(1),
  reason: z.string().max(300).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const body = (await req.json()) as unknown;
  const parsed = ReassignBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "转派参数无效" }, { status: 400 });
  }

  const result = updateState((s) => {
    const inc = s.incidents.find((i) => i.id === id);
    if (!inc) return null;
    const fromTeam = inc.team;
    const nextOncall = getOnCallEngineer(parsed.data.to_team);
    const now = new Date().toISOString();

    inc.team = parsed.data.to_team;
    inc.oncall = nextOncall.displayName;
    inc.reassigned_count = (inc.reassigned_count ?? 0) + 1;
    inc.updated_at = now;

    const record = {
      reassign_id: `rsg-${crypto.randomBytes(4).toString("hex")}`,
      incident_id: id,
      from_team: fromTeam,
      to_team: parsed.data.to_team,
      reason: parsed.data.reason ?? "",
      created_at: now,
    };
    s.reassignments.unshift(record);
    return { incident: { ...inc }, record };
  });

  if (!result) {
    return NextResponse.json({ error: "工单不存在" }, { status: 404 });
  }

  sseBroker.publish({
    type: "incident_updated",
    incident_id: id,
    rca_status: result.incident.rca_status,
    incident: result.incident,
    timestamp: new Date().toISOString(),
  });

  return NextResponse.json(result);
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { runFastPath } from "@/lib/core/fast-path";
import { computeMetrics } from "@/lib/core/metrics";
import { getDemoScenarios } from "@/lib/core/scenarios";
import { scheduleSlowPathRca } from "@/lib/core/slow-path";
import { updateState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ScenarioBodySchema = z.object({
  scenario_id: z.enum([
    "p0_payment_pool",
    "p1_order_redis",
    "p2_insufficient_logs",
    "p0_ai_slow",
  ]),
});

export async function POST(req: Request) {
  const body = (await req.json()) as unknown;
  const parsed = ScenarioBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "未知的预置场景" }, { status: 400 });
  }

  const scenarios = getDemoScenarios();
  const scenario = scenarios.find((s) => s.id === parsed.data.scenario_id);
  if (!scenario) {
    return NextResponse.json({ error: "场景不存在" }, { status: 404 });
  }

  const out = updateState((state) => {
    if (scenario.faultMode) {
      state.fault_mode = scenario.faultMode;
    }

    // 为了演示场景每次点击都生成独立可观察的工单，先对同指纹且非本次的场景不强制合并（仅 demo 场景触发）
    const fp = runFastPath({
      alert: scenario.alert,
      existingIncidents: [],
      faultMode: state.fault_mode,
    });

    state.alerts.unshift(fp.alertRecord);
    state.incidents.unshift(fp.incident);
    if (scenario.alert.inject_logs) {
      state.custom_logs[fp.incident.id] = scenario.alert.inject_logs;
    }
    if (fp.notification) {
      state.notifications.unshift(fp.notification);
    }

    return {
      incident: fp.incident,
      notification: fp.notification,
      dispatch_ms: fp.dispatch_ms,
      fault_mode: state.fault_mode,
      metrics: computeMetrics(state),
    };
  });

  // 立即异步调度 Slow Path（前端通过 SSE 接收实时进度）
  scheduleSlowPathRca(out.incident.id, { immediate: true });

  return NextResponse.json(out, { status: 201 });
}

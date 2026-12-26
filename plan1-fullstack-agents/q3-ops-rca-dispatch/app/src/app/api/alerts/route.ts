import { NextResponse } from "next/server";
import { runFastPath } from "@/lib/core/fast-path";
import { AlertInputSchema } from "@/lib/core/schemas";
import { scheduleSlowPathRca } from "@/lib/core/slow-path";
import { updateState } from "@/lib/core/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as unknown;
    const parsed = AlertInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "告警参数校验失败", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const result = updateState((state) => {
      const fp = runFastPath({
        alert: parsed.data,
        existingIncidents: state.incidents,
        faultMode: state.fault_mode,
      });

      state.alerts.unshift(fp.alertRecord);
      if (parsed.data.inject_logs) {
        state.custom_logs[fp.incident.id] = parsed.data.inject_logs;
      }

      if (fp.deduplicated) {
        const idx = state.incidents.findIndex((i) => i.id === fp.incident.id);
        if (idx >= 0) state.incidents[idx] = fp.incident;
      } else {
        state.incidents.unshift(fp.incident);
      }

      if (fp.notification) {
        state.notifications.unshift(fp.notification);
      }

      return fp;
    });

    // 异步调度 Slow Path（1.5s 防抖 + 并发锁），绝不阻塞 Fast Path 返回
    scheduleSlowPathRca(result.incident.id);

    return NextResponse.json(
      {
        incident: result.incident,
        alert: result.alertRecord,
        deduplicated: result.deduplicated,
        notification: result.notification,
        dispatch_ms: result.dispatch_ms,
      },
      { status: 201 },
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "服务器内部错误" },
      { status: 500 },
    );
  }
}

import { describe, expect, it } from "vitest";
import { runFastPath } from "@/lib/core/fast-path";
import { executeSlowPathPipeline } from "@/lib/core/slow-path";
import { buildDefaultLogs } from "@/lib/core/log-store";
import { MockProvider } from "@/lib/providers";

const NOW = "2026-12-26T10:00:00.000Z";

describe("Slow Path 流水线与故障降级", () => {
  it("正常模式下产出经白名单校验的根因假设与完整 Trace", async () => {
    const fp = runFastPath({
      alert: {
        service: "payment-service",
        alert_type: "db_pool_exhausted",
        env: "prod",
        title: "连接池耗尽",
        summary: "active=100/100",
        timestamp: NOW,
        tags: {},
      },
      existingIncidents: [],
      faultMode: "normal",
      now: NOW,
    });

    const result = await executeSlowPathPipeline({
      incident: fp.incident,
      logs: buildDefaultLogs(NOW),
      provider: new MockProvider(),
      faultMode: "normal",
    });

    expect(result.rcaOutput.status).toBe("completed");
    expect(result.rcaOutput.hypotheses[0]?.verified_log_ids.length).toBeGreaterThan(0);
    expect(result.trace.provider).toBe("mock");
    expect(result.trace.denoised_log_count).toBeGreaterThan(0);
  });

  it("AI 宕机模式下安全捕获异常并降级为 failed，不抛未捕获错误", async () => {
    const fp = runFastPath({
      alert: {
        service: "payment-service",
        alert_type: "db_pool_exhausted",
        env: "prod",
        title: "连接池耗尽",
        summary: "",
        timestamp: NOW,
        tags: {},
      },
      existingIncidents: [],
      faultMode: "down",
      now: NOW,
    });

    const result = await executeSlowPathPipeline({
      incident: fp.incident,
      logs: buildDefaultLogs(NOW),
      provider: new MockProvider(),
      faultMode: "down",
    });

    expect(result.rcaOutput.status).toBe("failed");
    expect(result.rcaOutput.hypotheses[0]?.confidence).toBe("low");
    expect(result.trace.degrade_reason).toContain("宕机");
  });
});

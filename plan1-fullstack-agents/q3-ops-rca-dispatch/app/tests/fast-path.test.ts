import { describe, expect, it } from "vitest";
import { computeFingerprint, runFastPath } from "@/lib/core/fast-path";
import type { AlertInput, Incident } from "@/lib/core/schemas";

const BASE_TIME = "2026-12-26T10:00:00.000Z";

function makeAlert(overrides?: Partial<AlertInput>): AlertInput {
  return {
    service: "payment-service",
    alert_type: "db_pool_exhausted",
    env: "prod",
    title: "支付核心库连接池耗尽",
    summary: "HikariPool active=100/100",
    timestamp: BASE_TIME,
    tags: {},
    ...overrides,
  };
}

describe("Fast Path 分派与去重", () => {
  it("按指纹在 5 分钟滚动窗口内合并到同一未关闭 Incident", () => {
    const first = runFastPath({
      alert: makeAlert(),
      existingIncidents: [],
      faultMode: "normal",
      now: BASE_TIME,
    });
    expect(first.deduplicated).toBe(false);
    expect(first.incident.alert_count).toBe(1);
    expect(first.incident.severity).toBe("P0");
    expect(first.incident.team).toBe("payments-team");
    expect(first.notification?.channel).toBe("feishu_urgent");

    const second = runFastPath({
      alert: makeAlert({ timestamp: "2026-12-26T10:03:00.000Z" }),
      existingIncidents: [first.incident],
      faultMode: "normal",
      now: "2026-12-26T10:03:00.000Z",
    });
    expect(second.deduplicated).toBe(true);
    expect(second.incident.id).toBe(first.incident.id);
    expect(second.incident.alert_count).toBe(2);
    expect(second.notification).toBeNull();
  });

  it("已 resolved 或 closed 的工单不再接收合并，后续同类告警新建 Incident", () => {
    const first = runFastPath({
      alert: makeAlert(),
      existingIncidents: [],
      faultMode: "normal",
      now: BASE_TIME,
    });
    const resolved: Incident = { ...first.incident, status: "resolved" };

    const second = runFastPath({
      alert: makeAlert(),
      existingIncidents: [resolved],
      faultMode: "normal",
      now: "2026-12-26T10:01:00.000Z",
    });
    expect(second.deduplicated).toBe(false);
    expect(second.incident.id).not.toBe(resolved.id);
  });

  it("超过 5 分钟窗口后创建新 Incident", () => {
    const first = runFastPath({
      alert: makeAlert(),
      existingIncidents: [],
      faultMode: "normal",
      now: BASE_TIME,
    });
    const later = runFastPath({
      alert: makeAlert(),
      existingIncidents: [first.incident],
      faultMode: "normal",
      now: "2026-12-26T10:06:00.000Z",
    });
    expect(later.deduplicated).toBe(false);
    expect(later.incident.id).not.toBe(first.incident.id);
  });

  it("AI 慢 10s 或宕机模式下 Fast Path 仍同步毫秒级完成（硬约束 2）", () => {
    const slowRes = runFastPath({
      alert: makeAlert(),
      existingIncidents: [],
      faultMode: "slow_10s",
      now: BASE_TIME,
    });
    const downRes = runFastPath({
      alert: makeAlert({ alert_type: "checkout_5xx_spike" }),
      existingIncidents: [],
      faultMode: "down",
      now: BASE_TIME,
    });
    expect(slowRes.dispatch_ms).toBeLessThan(100);
    expect(downRes.dispatch_ms).toBeLessThan(100);
    expect(slowRes.incident.team).toBe("payments-team");
    expect(downRes.incident.severity).toBe("P0");
  });

  it("未在服务归属表中登记的服务兜底路由至 platform-oncall", () => {
    const res = runFastPath({
      alert: makeAlert({ service: "unknown-experimental-svc", alert_type: "minor_warn" }),
      existingIncidents: [],
      faultMode: "normal",
      now: BASE_TIME,
    });
    expect(res.incident.team).toBe("platform-oncall");
    expect(res.incident.fingerprint).toBe(
      computeFingerprint({
        service: "unknown-experimental-svc",
        alert_type: "minor_warn",
        env: "prod",
      }),
    );
  });
});

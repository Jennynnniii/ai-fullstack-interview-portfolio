import { describe, expect, it } from "vitest";
import { denoiseLogs } from "@/lib/core/log-denoiser";
import type { LogEntry } from "@/lib/core/schemas";

const ALERT_TS = "2026-12-26T10:10:00.000Z";
const at = (offsetSec: number) =>
  new Date(Date.parse(ALERT_TS) + offsetSec * 1000).toISOString();

describe("通用日志降噪器", () => {
  it("严格按时间窗和 1 跳上下游服务拓扑过滤，剔除陈旧与无关服务日志", () => {
    const logs: LogEntry[] = [
      { log_id: "old-1", service: "order-service", level: "ERROR", timestamp: at(-600), message: "stale error" },
      { log_id: "future-1", service: "order-service", level: "ERROR", timestamp: at(180), message: "future error" },
      { log_id: "unrelated-1", service: "media-service", level: "ERROR", timestamp: at(-10), message: "unrelated" },
      { log_id: "dep-1", service: "redis-cluster", level: "WARN", timestamp: at(-20), message: "hot key expired" },
      { log_id: "self-1", service: "order-service", level: "ERROR", timestamp: at(-10), message: "cache miss storm" },
    ];

    const res = denoiseLogs({
      targetService: "order-service",
      alertTimestamp: ALERT_TS,
      logs,
    });

    const ids = res.logs.map((l) => l.log_id);
    expect(ids).toEqual(["dep-1", "self-1"]);
    expect(res.stats.raw_log_count).toBe(5);
    expect(res.stats.dropped_log_count).toBe(3);
  });

  it("以 ERROR/WARN 为锚点保留前后 ±3 行上下文", () => {
    const logs: LogEntry[] = Array.from({ length: 15 }, (_, i) => ({
      log_id: `l-${i}`,
      service: "order-service",
      level: i === 7 ? "ERROR" : "INFO",
      timestamp: at(-150 + i * 5),
      message: `line ${i}`,
    }));

    const res = denoiseLogs({
      targetService: "order-service",
      alertTimestamp: ALERT_TS,
      logs,
      contextRadius: 3,
    });

    expect(res.logs.map((l) => l.log_id)).toEqual([
      "l-4",
      "l-5",
      "l-6",
      "l-7",
      "l-8",
      "l-9",
      "l-10",
    ]);
    expect(res.stats.anchor_count).toBe(1);
  });

  it("超过 80 行上限时截断并标记 truncated=true", () => {
    const logs: LogEntry[] = Array.from({ length: 120 }, (_, i) => ({
      log_id: `bulk-${i}`,
      service: "payment-service",
      level: i % 5 === 0 ? "ERROR" : "INFO",
      timestamp: at(-200 + i),
      message: `bulk message ${i}`,
    }));

    const res = denoiseLogs({
      targetService: "payment-service",
      alertTimestamp: ALERT_TS,
      logs,
      maxLines: 80,
    });

    expect(res.logs.length).toBe(80);
    expect(res.stats.truncated).toBe(true);
    expect(res.stats.denoised_log_count).toBe(80);
  });
});

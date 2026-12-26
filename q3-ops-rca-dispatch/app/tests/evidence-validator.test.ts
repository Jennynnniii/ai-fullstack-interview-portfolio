import { describe, expect, it } from "vitest";
import { validateEvidence } from "@/lib/guards/evidence-validator";
import type { LogEntry } from "@/lib/core/schemas";

const WINDOW_LOGS: LogEntry[] = [
  {
    log_id: "real-1",
    service: "svc-a",
    level: "ERROR",
    timestamp: "2026-12-26T10:00:00.000Z",
    message: "connection pool exhausted",
  },
  {
    log_id: "real-2",
    service: "svc-a",
    level: "WARN",
    timestamp: "2026-12-26T10:00:05.000Z",
    message: "slow query detected",
  },
];

describe("证据白名单校验器（硬约束 1）", () => {
  it("保留白名单内的有效 log_id，精准剔除幻觉 log_id 并记录 dropped_log_ids", () => {
    const out = validateEvidence({
      raw: {
        overall_status: "supported",
        summary: "测试部分无效引用剔除",
        hypotheses: [
          {
            title: "连接池耗尽",
            summary: "存在真实错误与一条伪造引用",
            category: "db_connection_pool",
            confidence: "high",
            evidence_log_ids: ["real-1", "fake-999"],
            reasoning: "测试白名单过滤",
            suggested_actions: [],
          },
        ],
      },
      windowLogs: WINDOW_LOGS,
    });

    expect(out.status).toBe("completed");
    expect(out.hypotheses[0]?.verified_log_ids).toEqual(["real-1"]);
    expect(out.hypotheses[0]?.dropped_log_ids).toEqual(["fake-999"]);
    expect(out.hypotheses[0]?.evidence_status).toBe("partial_dropped");
    expect(out.guard_summary.dropped_count).toBe(1);
  });

  it("所有引用均不存在时，强制降级为 insufficient_evidence 且置信度硬锁为 low", () => {
    const out = validateEvidence({
      raw: {
        overall_status: "supported",
        summary: "全部幻觉引用场景",
        hypotheses: [
          {
            title: "臆测的根因",
            summary: "高置信但无真实日志证据",
            category: "hallucinated",
            confidence: "high",
            evidence_log_ids: ["ghost-1", "ghost-2"],
            reasoning: "模型幻觉",
            suggested_actions: [],
          },
        ],
      },
      windowLogs: WINDOW_LOGS,
    });

    expect(out.status).toBe("degraded");
    expect(out.overall_status).toBe("insufficient_evidence");
    expect(out.hypotheses[0]?.verified_log_ids).toEqual([]);
    expect(out.hypotheses[0]?.confidence).toBe("low");
    expect(out.hypotheses[0]?.evidence_status).toBe("insufficient_evidence");
    expect(out.guard_summary.downgraded_hypotheses).toBe(1);
  });

  it("空引用且标记 high 置信度时必须降级为 low", () => {
    const out = validateEvidence({
      raw: {
        overall_status: "supported",
        summary: "空引用攻击",
        hypotheses: [
          {
            title: "无证据高置信",
            summary: "没有提供任何 log_id",
            category: "no_evidence",
            confidence: "high",
            evidence_log_ids: [],
            reasoning: "绕过测试",
            suggested_actions: [],
          },
        ],
      },
      windowLogs: WINDOW_LOGS,
    });

    expect(out.status).toBe("degraded");
    expect(out.hypotheses[0]?.confidence).toBe("low");
    expect(out.hypotheses[0]?.verified_log_ids).toEqual([]);
  });
});

import { buildDefaultLogs } from "./log-store";
import type { AlertInput, FaultMode } from "./schemas";

export interface DemoScenario {
  id: "p0_payment_pool" | "p1_order_redis" | "p2_insufficient_logs" | "p0_ai_slow";
  label: string;
  categoryLabel: string;
  constraintTag: string;
  faultMode?: FaultMode;
  alert: AlertInput;
}

/**
 * 星云数智平台（DataCloud）预置脱敏演示场景。
 * 保留既有 scenario_id 以避免改动后端 API 契约。
 */
export function getDemoScenarios(nowIso = new Date().toISOString()): DemoScenario[] {
  const allLogs = buildDefaultLogs(nowIso);
  const sparkBaselineLogs = allLogs.filter(
    (l) => l.log_id.startsWith("log-dc-") || l.log_id.startsWith("log-noise-"),
  );
  const flinkKafkaLogs = allLogs.filter(
    (l) => l.log_id.startsWith("log-flk-") || l.log_id.startsWith("log-noise-"),
  );
  const ideLogs = allLogs.filter((l) => l.log_id.startsWith("log-ide-"));
  const starrocksLogs = allLogs.filter(
    (l) => l.log_id.startsWith("log-sr-") || l.log_id.startsWith("log-noise-"),
  );

  return [
    {
      id: "p0_payment_pool",
      label: "P0 离线核心基线延迟（Spark OOM）",
      categoryLabel: "数仓值班故障",
      constraintTag: "毫秒级分派 + OOM/连接池证据定位",
      alert: {
        service: "spark-batch-core",
        alert_type: "baseline_oom_delay",
        env: "prod",
        title: "离线核心基线作业 dws_order_daily_agg 延迟 +48m（Spark Executor OOM）",
        summary: "Stage 18 出现 9.8x 数据倾斜，executor-27 内存溢出重启并伴随 StarRocks 写入连接池打满",
        severity_hint: "P0",
        timestamp: nowIso,
        tags: { platform: "DataCloud", scenario: "dc-p0-baseline" },
        inject_logs: sparkBaselineLogs,
      },
    },
    {
      id: "p1_order_redis",
      label: "P1 Flink Checkpoint 超时 + Kafka 积压",
      categoryLabel: "底层能力 | 数据引擎",
      constraintTag: "跨服务 1 跳日志关联",
      alert: {
        service: "flink-rt-orders",
        alert_type: "checkpoint_timeout",
        env: "prod",
        title: "实时作业 flink_rt_orders Checkpoint 连续超时，下游 Kafka 积压 14.8 万",
        summary: "Checkpoint 941 在 60s 内未完成 barrier 对齐，背压处于 HIGH 状态",
        severity_hint: "P1",
        timestamp: nowIso,
        tags: { platform: "DataCloud", scenario: "dc-p1-flink" },
        inject_logs: flinkKafkaLogs,
      },
    },
    {
      id: "p2_insufficient_logs",
      label: "P2 平台偶发报错（信息不足）",
      categoryLabel: "平台问题排查",
      constraintTag: "诚实降级 + 诊断三要素提示（硬约束 1）",
      alert: {
        service: "datacloud-ide",
        alert_type: "platform_intermittent_error",
        env: "staging",
        title: "开发中心偶发页面提示异常（缺少报错日志与任务链接）",
        summary: "用户反馈保存草稿时偶发报错，当前日志窗口仅包含常规 INFO 心跳",
        severity_hint: "P2",
        timestamp: nowIso,
        tags: { platform: "DataCloud", scenario: "dc-p2-insufficient" },
        inject_logs: ideLogs,
      },
    },
    {
      id: "p0_ai_slow",
      label: "AI 慢 10s + P0 StarRocks 连接池打满",
      categoryLabel: "底层能力 | 数据引擎",
      constraintTag: "Fast Path 不受 AI 变慢影响（硬约束 2）",
      faultMode: "slow_10s",
      alert: {
        service: "starrocks-be",
        alert_type: "db_pool_exhausted",
        env: "prod",
        title: "AI 超慢模式下触发 StarRocks BE 连接池打满（256/256）",
        summary: "验证 Slow Path 等待 10s 期间，Fast Path 仍毫秒级完成分派与加急通知",
        severity_hint: "P0",
        timestamp: nowIso,
        tags: { platform: "DataCloud", scenario: "dc-p0-starrocks-slow" },
        inject_logs: starrocksLogs,
      },
    },
  ];
}

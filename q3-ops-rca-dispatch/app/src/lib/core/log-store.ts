import type { LogEntry } from "./schemas";

/**
 * 内置确定性模拟日志库（星云数智平台 DataCloud 脱敏演示数据）。
 * 不包含任何真实公司名、内部域名、飞书链接或 eval/datasets/ 用例 ID。
 */
export function buildDefaultLogs(baseIso: string): LogEntry[] {
  const base = Date.parse(baseIso);
  const at = (offsetSec: number) => new Date(base + offsetSec * 1000).toISOString();

  return [
    // --- 场景 1：P0 离线核心基线作业延迟（Spark Executor OOM + StarRocks BE 连接池打满） ---
    {
      log_id: "log-dc-1001",
      service: "yarn-rm",
      level: "INFO",
      timestamp: at(-110),
      message: "app_20261226_0042 queue=core_dw allocated_containers=64 vcores=256",
      trace_id: "tr-dc-p0-1",
    },
    {
      log_id: "log-dc-1002",
      service: "spark-batch-core",
      level: "INFO",
      timestamp: at(-75),
      message: "Stage 18 (dws_order_daily_agg) shuffle read=1.42TB skew_ratio=9.8x",
      trace_id: "tr-dc-p0-1",
    },
    {
      log_id: "log-dc-1003",
      service: "spark-batch-core",
      level: "WARN",
      timestamp: at(-42),
      message: "GC overhead limit approaching on executor-27 heap_used=94% duration=14800ms",
      trace_id: "tr-dc-p0-2",
    },
    {
      log_id: "log-dc-1004",
      service: "spark-batch-core",
      level: "ERROR",
      timestamp: at(-24),
      message:
        "Container killed by YARN for exceeding memory limits (OutOfMemoryError: Java heap space, OOMKilled exit code 137) on dws_order_daily_agg",
      trace_id: "tr-dc-p0-2",
    },
    {
      log_id: "log-dc-1005",
      service: "starrocks-be",
      level: "ERROR",
      timestamp: at(-14),
      message:
        "JDBC sink write failed: pool exhausted (too many connections 128/128) timeout waiting for StarRocks BE connection",
      trace_id: "tr-dc-p0-3",
    },
    {
      log_id: "log-dc-1006",
      service: "hive-metastore",
      level: "WARN",
      timestamp: at(-8),
      message: "slow_query duration=11200ms on partition_stats commit for dws_order_daily_agg",
      trace_id: "tr-dc-p0-3",
    },
    {
      log_id: "log-dc-1007",
      service: "spark-batch-core",
      level: "INFO",
      timestamp: at(10),
      message: "baseline SLA alert fired: expected 07:00, eta delayed +48min",
      trace_id: "tr-dc-p0-4",
    },
    // 超出时间窗的陈旧日志（应被降噪器剔除）
    {
      log_id: "log-dc-old-01",
      service: "spark-batch-core",
      level: "ERROR",
      timestamp: at(-900),
      message: "previous day transient fetch failure already recovered",
      trace_id: "tr-dc-old",
    },
    // 非 1 跳依赖的无关噪声日志（应被拓扑筛选剔除）
    {
      log_id: "log-noise-01",
      service: "media-service",
      level: "ERROR",
      timestamp: at(-10),
      message: "unrelated thumbnail resize error",
      trace_id: "tr-noise-1",
    },

    // --- 场景 2：P1 Flink 实时作业 Checkpoint 超时 + Kafka 积压（跨服务 1 跳关联） ---
    {
      log_id: "log-flk-2001",
      service: "kafka-orders-bus",
      level: "INFO",
      timestamp: at(-80),
      message: "topic=dc_orders_cdc partition_count=32 throughput=18400 msg/s",
      trace_id: "tr-flk-1",
    },
    {
      log_id: "log-flk-2002",
      service: "kafka-orders-bus",
      level: "WARN",
      timestamp: at(-34),
      message: "consumer lag=148200 partition behind on consumer_group=flink_rt_orders_v3",
      trace_id: "tr-flk-2",
    },
    {
      log_id: "log-flk-2003",
      service: "flink-rt-orders",
      level: "ERROR",
      timestamp: at(-18),
      message:
        "Checkpoint 941 expired before completing (read timeout waiting for barrier ack after 60000ms), backpressure=HIGH",
      trace_id: "tr-flk-2",
    },
    {
      log_id: "log-flk-2004",
      service: "paimon-catalog",
      level: "WARN",
      timestamp: at(-11),
      message: "compaction queue lag=42ms socket timeout flushing snapshot to object store",
      trace_id: "tr-flk-3",
    },
    {
      log_id: "log-flk-2005",
      service: "flink-rt-orders",
      level: "INFO",
      timestamp: at(6),
      message: "job status=RUNNING failover_count=2 latest_checkpoint_age=185s",
      trace_id: "tr-flk-4",
    },

    // --- 场景 3：P2 信息不足的偶发平台报错（仅常规 INFO，诚实降级） ---
    {
      log_id: "log-ide-3001",
      service: "datacloud-ide",
      level: "INFO",
      timestamp: at(-45),
      message: "workspace session refreshed user_role=analyst latency=86ms",
      trace_id: "tr-ide-1",
    },
    {
      log_id: "log-ide-3002",
      service: "datacloud-ide",
      level: "INFO",
      timestamp: at(-15),
      message: "healthcheck status=ok active_tabs=14",
      trace_id: "tr-ide-2",
    },

    // --- 场景 4：P0 StarRocks BE 连接池打满（配合 AI 慢 10s 开关演示） ---
    {
      log_id: "log-sr-4001",
      service: "starrocks-fe",
      level: "INFO",
      timestamp: at(-60),
      message: "query queue stats running=82 pending=14",
      trace_id: "tr-sr-1",
    },
    {
      log_id: "log-sr-4002",
      service: "starrocks-be",
      level: "ERROR",
      timestamp: at(-20),
      message: "BE node-04 connection pool exhausted (256/256), too many connections rejected",
      trace_id: "tr-sr-2",
    },
    {
      log_id: "log-sr-4003",
      service: "starrocks-fe",
      level: "ERROR",
      timestamp: at(-8),
      message: "OLAP query failed: upstream starrocks-be timeout after 30000ms",
      trace_id: "tr-sr-2",
    },

    // --- 保留 payment-service / order-service 基础日志兼容历史单测 ---
    {
      log_id: "log-pay-1004",
      service: "payment-db",
      level: "WARN",
      timestamp: at(-32),
      message: 'slow_query duration=18420ms sql="SELECT * FROM settlements WHERE status=\'pending\'"',
      trace_id: "tr-pay-1",
    },
    {
      log_id: "log-pay-1006",
      service: "payment-service",
      level: "ERROR",
      timestamp: at(-12),
      message: "SQLTransientConnectionException: HikariPool-1 pool exhausted 100/100",
      trace_id: "tr-pay-2",
    },
  ];
}

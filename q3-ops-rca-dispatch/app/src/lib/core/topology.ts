import type { Severity } from "./schemas";

export interface ServiceOwner {
  service: string;
  team: string;
  defaultSeverity: Severity;
  upstream: string[];
  downstream: string[];
}

export interface OnCallEntry {
  team: string;
  engineer: string;
  displayName: string;
}

/**
 * 服务归属表与 1 跳依赖拓扑（纯通用静态主数据）
 */
export const SERVICE_OWNERSHIP: ServiceOwner[] = [
  {
    service: "payment-service",
    team: "payments-team",
    defaultSeverity: "P0",
    upstream: ["checkout-api"],
    downstream: ["payment-db", "bank-gateway"],
  },
  {
    service: "payment-db",
    team: "dba-team",
    defaultSeverity: "P0",
    upstream: ["payment-service", "settlement-job"],
    downstream: [],
  },
  {
    service: "checkout-api",
    team: "payments-team",
    defaultSeverity: "P0",
    upstream: ["api-gateway"],
    downstream: ["payment-service", "order-service"],
  },
  {
    service: "order-service",
    team: "commerce-team",
    defaultSeverity: "P1",
    upstream: ["checkout-api", "api-gateway"],
    downstream: ["redis-cluster", "order-db", "inventory-service"],
  },
  {
    service: "redis-cluster",
    team: "middleware-team",
    defaultSeverity: "P1",
    upstream: ["order-service", "user-profile", "cart-service"],
    downstream: [],
  },
  {
    service: "order-db",
    team: "dba-team",
    defaultSeverity: "P1",
    upstream: ["order-service"],
    downstream: [],
  },
  {
    service: "inventory-service",
    team: "commerce-team",
    defaultSeverity: "P1",
    upstream: ["order-service"],
    downstream: ["inventory-db"],
  },
  {
    service: "notify-gateway",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: ["order-service", "payment-service"],
    downstream: ["sms-provider"],
  },
  {
    service: "api-gateway",
    team: "platform-oncall",
    defaultSeverity: "P0",
    upstream: [],
    downstream: ["checkout-api", "order-service", "auth-service"],
  },
  {
    service: "auth-service",
    team: "security-team",
    defaultSeverity: "P0",
    upstream: ["api-gateway"],
    downstream: ["session-store"],
  },
  {
    service: "search-service",
    team: "search-team",
    defaultSeverity: "P1",
    upstream: ["api-gateway"],
    downstream: ["es-cluster"],
  },
  {
    service: "es-cluster",
    team: "middleware-team",
    defaultSeverity: "P1",
    upstream: ["search-service"],
    downstream: [],
  },
  {
    service: "kafka-broker",
    team: "middleware-team",
    defaultSeverity: "P1",
    upstream: ["order-service", "payment-service"],
    downstream: ["analytics-consumer"],
  },
  {
    service: "analytics-consumer",
    team: "data-team",
    defaultSeverity: "P2",
    upstream: ["kafka-broker"],
    downstream: ["warehouse-db"],
  },
  {
    service: "report-service",
    team: "data-team",
    defaultSeverity: "P2",
    upstream: [],
    downstream: ["warehouse-db"],
  },
  {
    service: "warehouse-db",
    team: "dba-team",
    defaultSeverity: "P1",
    upstream: ["analytics-consumer", "report-service"],
    downstream: [],
  },
  {
    service: "billing-service",
    team: "payments-team",
    defaultSeverity: "P1",
    upstream: ["checkout-api"],
    downstream: ["ledger-db"],
  },
  {
    service: "ledger-db",
    team: "dba-team",
    defaultSeverity: "P1",
    upstream: ["billing-service"],
    downstream: [],
  },
  {
    service: "storage-node",
    team: "infra-team",
    defaultSeverity: "P1",
    upstream: ["media-service"],
    downstream: [],
  },
  {
    service: "media-service",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: ["api-gateway"],
    downstream: ["storage-node"],
  },
  {
    service: "settlement-job",
    team: "payments-team",
    defaultSeverity: "P1",
    upstream: [],
    downstream: ["payment-db"],
  },
  {
    service: "cart-service",
    team: "commerce-team",
    defaultSeverity: "P1",
    upstream: ["api-gateway"],
    downstream: ["redis-cluster"],
  },
  {
    service: "user-profile",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: ["api-gateway"],
    downstream: ["redis-cluster"],
  },
  {
    service: "tls-edge",
    team: "infra-team",
    defaultSeverity: "P0",
    upstream: [],
    downstream: ["api-gateway"],
  },
  {
    service: "session-store",
    team: "middleware-team",
    defaultSeverity: "P0",
    upstream: ["auth-service"],
    downstream: [],
  },
  {
    service: "sms-provider",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: ["notify-gateway"],
    downstream: [],
  },
  {
    service: "coupon-engine",
    team: "marketing-team",
    defaultSeverity: "P1",
    upstream: ["checkout-api"],
    downstream: ["coupon-cache"],
  },
  {
    service: "coupon-cache",
    team: "middleware-team",
    defaultSeverity: "P1",
    upstream: ["coupon-engine"],
    downstream: [],
  },
  {
    service: "export-worker",
    team: "data-team",
    defaultSeverity: "P2",
    upstream: ["report-service"],
    downstream: ["blob-store"],
  },
  {
    service: "blob-store",
    team: "infra-team",
    defaultSeverity: "P1",
    upstream: ["export-worker"],
    downstream: [],
  },
  {
    service: "webhook-dispatcher",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: ["order-service"],
    downstream: ["partner-endpoint"],
  },
  {
    service: "partner-endpoint",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: ["webhook-dispatcher"],
    downstream: [],
  },
  {
    service: "loyalty-service",
    team: "marketing-team",
    defaultSeverity: "P2",
    upstream: ["order-service"],
    downstream: ["loyalty-db"],
  },
  {
    service: "loyalty-db",
    team: "dba-team",
    defaultSeverity: "P1",
    upstream: ["loyalty-service"],
    downstream: [],
  },
  {
    service: "pricing-service",
    team: "commerce-team",
    defaultSeverity: "P1",
    upstream: ["cart-service"],
    downstream: ["promo-rules-db"],
  },
  {
    service: "promo-rules-db",
    team: "dba-team",
    defaultSeverity: "P1",
    upstream: ["pricing-service"],
    downstream: [],
  },
  // --- 星云数智平台（DataCloud）大数据服务归属与 1 跳依赖拓扑（已脱敏） ---
  {
    service: "spark-batch-core",
    team: "dw-oncall-team",
    defaultSeverity: "P0",
    upstream: [],
    downstream: ["yarn-rm", "hive-metastore", "starrocks-be"],
  },
  {
    service: "yarn-rm",
    team: "infra-team",
    defaultSeverity: "P1",
    upstream: ["spark-batch-core"],
    downstream: [],
  },
  {
    service: "hive-metastore",
    team: "data-team",
    defaultSeverity: "P1",
    upstream: ["spark-batch-core"],
    downstream: [],
  },
  {
    service: "starrocks-fe",
    team: "engine-starrocks-team",
    defaultSeverity: "P0",
    upstream: ["spark-batch-core"],
    downstream: ["starrocks-be"],
  },
  {
    service: "starrocks-be",
    team: "engine-starrocks-team",
    defaultSeverity: "P0",
    upstream: ["starrocks-fe", "spark-batch-core"],
    downstream: [],
  },
  {
    service: "flink-rt-orders",
    team: "engine-flink-team",
    defaultSeverity: "P1",
    upstream: ["kafka-orders-bus"],
    downstream: ["paimon-catalog"],
  },
  {
    service: "kafka-orders-bus",
    team: "middleware-team",
    defaultSeverity: "P1",
    upstream: [],
    downstream: ["flink-rt-orders"],
  },
  {
    service: "paimon-catalog",
    team: "engine-flink-team",
    defaultSeverity: "P1",
    upstream: ["flink-rt-orders"],
    downstream: [],
  },
  {
    service: "datacloud-ide",
    team: "platform-oncall",
    defaultSeverity: "P2",
    upstream: [],
    downstream: [],
  },
];

export const ONCALL_ROSTER: OnCallEntry[] = [
  { team: "dw-oncall-team", engineer: "宋嘉禾", displayName: "宋嘉禾（数仓值班）" },
  { team: "engine-starrocks-team", engineer: "程远", displayName: "程远（StarRocks 引擎组）" },
  { team: "engine-flink-team", engineer: "韩叙", displayName: "韩叙（Flink 引擎组）" },
  { team: "payments-team", engineer: "林知远", displayName: "林知远（支付组）" },
  { team: "commerce-team", engineer: "周明", displayName: "周明（交易组）" },
  { team: "dba-team", engineer: "许静", displayName: "许静（数据库组）" },
  { team: "middleware-team", engineer: "何川", displayName: "何川（中间件组）" },
  { team: "platform-oncall", engineer: "陈雨", displayName: "陈雨（平台值班）" },
  { team: "security-team", engineer: "顾航", displayName: "顾航（安全组）" },
  { team: "infra-team", engineer: "沈毅", displayName: "沈毅（基础架构组）" },
  { team: "search-team", engineer: "苏叶", displayName: "苏叶（搜索组）" },
  { team: "data-team", engineer: "陆遥", displayName: "陆遥（数据平台组）" },
  { team: "marketing-team", engineer: "唐宁", displayName: "唐宁（营销组）" },
];

export function findServiceOwner(service: string): ServiceOwner | undefined {
  return SERVICE_OWNERSHIP.find((item) => item.service === service);
}

export function getOnCallEngineer(team: string): OnCallEntry {
  return (
    ONCALL_ROSTER.find((entry) => entry.team === team) ?? {
      team: "platform-oncall",
      engineer: "陈雨",
      displayName: "陈雨（平台值班）",
    }
  );
}

/**
 * 获取目标服务及其 1 跳上下游依赖服务集合（纯拓扑查询）
 */
export function getOneHopServices(service: string): string[] {
  const result = new Set<string>([service]);
  const direct = findServiceOwner(service);
  if (direct) {
    for (const s of direct.upstream) result.add(s);
    for (const s of direct.downstream) result.add(s);
  }
  for (const owner of SERVICE_OWNERSHIP) {
    if (owner.upstream.includes(service) || owner.downstream.includes(service)) {
      result.add(owner.service);
    }
  }
  return Array.from(result);
}

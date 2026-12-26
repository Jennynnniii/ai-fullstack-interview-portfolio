import type { DenoiseStats, LogEntry } from "./schemas";
import { getOneHopServices } from "./topology";

export interface DenoiseOptions {
  targetService: string;
  alertTimestamp: string;
  logs: LogEntry[];
  /** 默认告警前 5 分钟 */
  beforeMs?: number;
  /** 默认告警后 1 分钟 */
  afterMs?: number;
  /** ERROR/WARN 锚点前后保留上下文行数，默认 ±3 */
  contextRadius?: number;
  /** 单次送给 LLM 的最大日志行数，默认 80 */
  maxLines?: number;
  /** 若提供，覆盖默认拓扑 1 跳依赖集合 */
  allowedServices?: string[];
}

export interface DenoiseResult {
  logs: LogEntry[];
  stats: DenoiseStats;
}

const DEFAULT_BEFORE_MS = 5 * 60 * 1000;
const DEFAULT_AFTER_MS = 1 * 60 * 1000;
const DEFAULT_CONTEXT_RADIUS = 3;
const DEFAULT_MAX_LINES = 80;

const LEVEL_WEIGHT: Record<LogEntry["level"], number> = {
  ERROR: 4,
  WARN: 3,
  INFO: 2,
  DEBUG: 1,
};

/**
 * 纯通用日志降噪器：
 * 1. 按时间窗 [alert_ts - 5min, alert_ts + 1min] 过滤；
 * 2. 仅保留目标服务及其 1 跳上下游依赖服务；
 * 3. 以 ERROR/WARN 为锚点提取前后 ±3 行上下文；
 * 4. 超过 80 行时按严重度与时间邻近度优先保留并截断。
 * 严禁按用例 ID 或评测专属词硬编码。
 */
export function denoiseLogs(options: DenoiseOptions): DenoiseResult {
  const {
    targetService,
    alertTimestamp,
    logs,
    beforeMs = DEFAULT_BEFORE_MS,
    afterMs = DEFAULT_AFTER_MS,
    contextRadius = DEFAULT_CONTEXT_RADIUS,
    maxLines = DEFAULT_MAX_LINES,
  } = options;

  const anchorTime = Date.parse(alertTimestamp);
  const startTime = anchorTime - beforeMs;
  const endTime = anchorTime + afterMs;
  const servicesIncluded = options.allowedServices ?? getOneHopServices(targetService);
  const serviceSet = new Set(servicesIncluded);

  const rawLogCount = logs.length;

  // Step 1: 时间窗筛选 + 按时间排序
  const inWindow = logs
    .filter((entry) => {
      const t = Date.parse(entry.timestamp);
      return Number.isFinite(t) && t >= startTime && t <= endTime;
    })
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  // Step 2: 1 跳上下游服务拓扑筛选
  const inTopology = inWindow.filter((entry) => serviceSet.has(entry.service));

  // Step 3: ERROR/WARN 锚点 + 前后 ±contextRadius 行上下文
  const anchorIndices: number[] = [];
  for (let i = 0; i < inTopology.length; i += 1) {
    const entry = inTopology[i];
    if (entry && (entry.level === "ERROR" || entry.level === "WARN")) {
      anchorIndices.push(i);
    }
  }

  let candidates: LogEntry[] = [];
  if (anchorIndices.length > 0) {
    const keepIndices = new Set<number>();
    for (const idx of anchorIndices) {
      const from = Math.max(0, idx - contextRadius);
      const to = Math.min(inTopology.length - 1, idx + contextRadius);
      for (let j = from; j <= to; j += 1) {
        keepIndices.add(j);
      }
    }
    candidates = Array.from(keepIndices)
      .sort((a, b) => a - b)
      .map((i) => inTopology[i])
      .filter((entry): entry is LogEntry => entry !== undefined);
  } else {
    // 无 ERROR/WARN 锚点时，保留拓扑窗口内最接近告警时刻的少量 INFO 日志（最多 10 行）供模型诚实判断信息不足
    candidates = [...inTopology]
      .sort((a, b) => {
        const da = Math.abs(Date.parse(a.timestamp) - anchorTime);
        const db = Math.abs(Date.parse(b.timestamp) - anchorTime);
        return da - db;
      })
      .slice(0, Math.min(10, maxLines))
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  }

  // Step 4: 超上限截断（优先保留高严重度与接近告警时刻的日志，再按时间升序还原）
  let truncated = false;
  let finalLogs = candidates;
  if (candidates.length > maxLines) {
    truncated = true;
    const prioritized = [...candidates].sort((a, b) => {
      const levelDiff = LEVEL_WEIGHT[b.level] - LEVEL_WEIGHT[a.level];
      if (levelDiff !== 0) return levelDiff;
      const distA = Math.abs(Date.parse(a.timestamp) - anchorTime);
      const distB = Math.abs(Date.parse(b.timestamp) - anchorTime);
      return distA - distB;
    });
    finalLogs = prioritized
      .slice(0, maxLines)
      .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  }

  return {
    logs: finalLogs,
    stats: {
      raw_log_count: rawLogCount,
      window_log_count: inWindow.length,
      topology_log_count: inTopology.length,
      anchor_count: anchorIndices.length,
      denoised_log_count: finalLogs.length,
      dropped_log_count: Math.max(0, rawLogCount - finalLogs.length),
      truncated,
      services_included: servicesIncluded,
    },
  };
}

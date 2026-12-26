import fs from "node:fs";
import path from "node:path";
import { AppStateSchema, type AppState, type Incident } from "./schemas";
import { runFastPath } from "./fast-path";
import { buildDefaultLogs } from "./log-store";
import { denoiseLogs } from "./log-denoiser";
import { validateEvidence } from "../guards/evidence-validator";

const RUNTIME_DIR = path.resolve(process.cwd(), "data/runtime");
const STATE_FILE = path.join(RUNTIME_DIR, "state.json");

function createEmptyState(): AppState {
  return {
    fault_mode: "normal",
    incidents: [],
    alerts: [],
    notifications: [],
    reassignments: [],
    feedbacks: [],
    traces: [],
    custom_logs: {},
  };
}

/**
 * 构建开箱即用的预置演示种子数据（仅含基础工单状态，便于首屏直观展示）。
 */
export function buildSeedState(): AppState {
  const nowIso = new Date().toISOString();
  const state = createEmptyState();
  const baseLogs = buildDefaultLogs(nowIso).filter(
    (l) => l.log_id.startsWith("log-dc-") || l.log_id.startsWith("log-noise-"),
  );

  // 预置 1 条已完成的星云数智平台（DataCloud）P0 离线核心基线作业延迟工单
  const fp = runFastPath({
    alert: {
      service: "spark-batch-core",
      alert_type: "baseline_oom_delay",
      env: "prod",
      title: "离线核心基线作业 dws_order_daily_agg 延迟 +48m（Spark Executor OOM）",
      summary: "Stage 18 出现 9.8x 数据倾斜，executor-27 OOMKilled，并伴随 StarRocks BE 连接池打满",
      severity_hint: "P0",
      timestamp: nowIso,
      tags: { platform: "DataCloud", queue: "core_dw" },
    },
    existingIncidents: [],
    faultMode: "normal",
    now: nowIso,
  });

  const denoised = denoiseLogs({
    targetService: "spark-batch-core",
    alertTimestamp: nowIso,
    logs: baseLogs,
  });

  const validated = validateEvidence({
    raw: {
      overall_status: "supported",
      summary: "Spark 离线作业数据倾斜触发 Executor OOM 重启，下游 StarRocks 写入连接池同步打满。",
      hypotheses: [
        {
          title: "进程内存溢出（OOM）导致核心基线任务重启延迟",
          summary: "dws_order_daily_agg 在 Stage 18 出现 9.8x 数据倾斜，executor-27 因超出堆内存被 YARN 终止（exit code 137）。",
          category: "oom_crash",
          confidence: "high",
          evidence_log_ids: ["log-dc-1003", "log-dc-1004", "log-hallucinated-999"],
          reasoning: "先出现 GC 耗时飙升 WARN 锚点，18 秒后记录 OOMKilled exit code 137 错误。",
          suggested_actions: [
            "对倾斜 Join Key 启用加盐打散或 AQE 动态倾斜优化",
            "临时上调 executor 内存并重跑失败 Stage",
          ],
        },
        {
          title: "下游 StarRocks BE 写入连接池耗尽放大延迟",
          summary: "StarRocks BE 写入连接达到上限 128/128，触发 JDBC sink 超时与元数据慢提交。",
          category: "db_connection_pool",
          confidence: "medium",
          evidence_log_ids: ["log-dc-1005", "log-dc-1006"],
          reasoning: "与 Spark OOM 时间窗重叠，1 跳依赖日志直接记录连接池耗尽。",
          suggested_actions: ["降低离线并发写入批次，核查 BE 节点负载与队列阈值"],
        },
      ],
    },
    windowLogs: denoised.logs,
    now: nowIso,
  });

  const seededIncident: Incident = {
    ...fp.incident,
    alert_count: 6,
    rca_status: validated.status,
    rca_output: validated,
    denoised_logs: denoised.logs,
    denoise_stats: denoised.stats,
    latest_trace: {
      trace_id: "tr-seed-dc-01",
      incident_id: fp.incident.id,
      provider: "mock",
      model: "mock-sre-heuristic-v1",
      fault_mode: "normal",
      started_at: nowIso,
      ended_at: nowIso,
      total_ms: 46,
      denoise_ms: 4,
      llm_ms: 39,
      guard_ms: 3,
      input_tokens: 268,
      output_tokens: 325,
      raw_log_count: denoised.stats.raw_log_count,
      denoised_log_count: denoised.stats.denoised_log_count,
      dropped_log_count: denoised.stats.dropped_log_count,
      cited_log_count: validated.guard_summary.total_cited,
      verified_log_count: validated.guard_summary.verified_count,
      dropped_log_ids: validated.guard_summary.dropped_log_ids,
      downgraded_hypotheses: validated.guard_summary.downgraded_hypotheses,
    },
  };

  state.incidents.push(seededIncident);
  state.alerts.push(fp.alertRecord);
  if (fp.notification) state.notifications.push(fp.notification);
  if (seededIncident.latest_trace) state.traces.push(seededIncident.latest_trace);

  return state;
}

function ensureRuntimeDir(): void {
  if (!fs.existsSync(RUNTIME_DIR)) {
    fs.mkdirSync(RUNTIME_DIR, { recursive: true });
  }
}

declare global {
  // eslint-disable-next-line no-var
  var __OPS_RCA_STATE__: AppState | undefined;
}

export function loadState(): AppState {
  if (globalThis.__OPS_RCA_STATE__) {
    return globalThis.__OPS_RCA_STATE__;
  }

  ensureRuntimeDir();
  if (fs.existsSync(STATE_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(STATE_FILE, "utf8")) as unknown;
      const parsed = AppStateSchema.parse(raw);
      globalThis.__OPS_RCA_STATE__ = parsed;
      return parsed;
    } catch {
      // 文件损坏时自动重建种子态
    }
  }

  const seeded = buildSeedState();
  saveState(seeded);
  return seeded;
}

export function saveState(state: AppState): void {
  globalThis.__OPS_RCA_STATE__ = state;
  ensureRuntimeDir();
  const tmpFile = `${STATE_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), "utf8");
  fs.renameSync(tmpFile, STATE_FILE);
}

export function updateState<T>(updater: (state: AppState) => T): T {
  const current = loadState();
  const result = updater(current);
  saveState(current);
  return result;
}

export function resetState(): AppState {
  const seeded = buildSeedState();
  saveState(seeded);
  return seeded;
}

import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import { denoiseLogs } from "./log-denoiser";
import { buildDefaultLogs } from "./log-store";
import type {
  FaultMode,
  Incident,
  LogEntry,
  RcaValidatedOutput,
  TraceRecord,
} from "./schemas";
import { sseBroker } from "./sse-broker";
import { updateState } from "./store";
import { validateEvidence } from "../guards/evidence-validator";
import { createLLMProvider, type LLMProvider } from "../providers";

export interface RunSlowPathOptions {
  incident: Incident;
  logs?: LogEntry[];
  provider?: LLMProvider;
  faultMode: FaultMode;
  skipSlowDelay?: boolean;
  slowDelayMs?: number;
}

export interface RunSlowPathResult {
  denoisedLogs: LogEntry[];
  denoiseStats: ReturnType<typeof denoiseLogs>["stats"];
  rcaOutput: RcaValidatedOutput;
  trace: TraceRecord;
}

/**
 * 执行一次完整的 Slow Path 流水线（降噪 → LLM RCA → 证据白名单校验 → Trace 记录）。
 * 评测脚本与后台异步任务共用此公共入口，保证行为一致。
 */
export async function executeSlowPathPipeline(
  options: RunSlowPathOptions,
): Promise<RunSlowPathResult> {
  const {
    incident,
    faultMode,
    provider = createLLMProvider(),
    skipSlowDelay = false,
    slowDelayMs,
  } = options;

  const startedAtIso = new Date().toISOString();
  const totalStart = performance.now();
  const traceId = `tr-${crypto.randomBytes(4).toString("hex")}`;

  // Step 1: 日志拉取与降噪（纯确定性，无硬编码）
  const denoiseStart = performance.now();
  const rawLogs = options.logs ?? buildDefaultLogs(incident.last_alert_at);
  const denoised = denoiseLogs({
    targetService: incident.service,
    alertTimestamp: incident.last_alert_at,
    logs: rawLogs,
  });
  const denoiseMs = Number((performance.now() - denoiseStart).toFixed(2));

  // Step 2: 调用可插拔 LLMProvider
  const llmStart = performance.now();
  try {
    const providerResult = await provider.analyzeRca({
      incidentTitle: incident.title,
      incidentSummary: incident.summary,
      service: incident.service,
      alertType: incident.alert_type,
      env: incident.env,
      denoisedLogs: denoised.logs,
      faultMode,
      skipSlowDelay,
      slowDelayMs,
    });
    const llmMs = Number((performance.now() - llmStart).toFixed(2));

    // Step 3: [G] 证据白名单校验（无论 Mock / OpenAI / Dify 均强制执行）
    const guardStart = performance.now();
    const validated = validateEvidence({
      raw: providerResult.raw,
      windowLogs: denoised.logs,
    });
    const guardMs = Number((performance.now() - guardStart).toFixed(2));
    const totalMs = Number((performance.now() - totalStart).toFixed(2));

    const trace: TraceRecord = {
      trace_id: traceId,
      incident_id: incident.id,
      provider: providerResult.provider,
      model: providerResult.model,
      fault_mode: faultMode,
      started_at: startedAtIso,
      ended_at: new Date().toISOString(),
      total_ms: totalMs,
      denoise_ms: denoiseMs,
      llm_ms: llmMs,
      guard_ms: guardMs,
      input_tokens: providerResult.input_tokens,
      output_tokens: providerResult.output_tokens,
      raw_log_count: denoised.stats.raw_log_count,
      denoised_log_count: denoised.stats.denoised_log_count,
      dropped_log_count: denoised.stats.dropped_log_count,
      cited_log_count: validated.guard_summary.total_cited,
      verified_log_count: validated.guard_summary.verified_count,
      dropped_log_ids: validated.guard_summary.dropped_log_ids,
      downgraded_hypotheses: validated.guard_summary.downgraded_hypotheses,
      degrade_reason: validated.degrade_reason,
    };

    return {
      denoisedLogs: denoised.logs,
      denoiseStats: denoised.stats,
      rcaOutput: validated,
      trace,
    };
  } catch (err) {
    const llmMs = Number((performance.now() - llmStart).toFixed(2));
    const totalMs = Number((performance.now() - totalStart).toFixed(2));
    const errorMessage = err instanceof Error ? err.message : String(err);

    const failedOutput: RcaValidatedOutput = {
      status: "failed",
      overall_status: "insufficient_evidence",
      summary: `AI 分析失败（${errorMessage}），已安全降级。Fast Path 分派不受影响，请人工依据降噪日志排查或待 AI 恢复后重试。`,
      hypotheses: [
        {
          id: `hyp-fail-${crypto.randomBytes(2).toString("hex")}`,
          title: "AI 分析不可用，需人工排查",
          summary: `慢通道调用异常：${errorMessage}`,
          category: "provider_error",
          confidence: "low",
          original_confidence: "low",
          evidence_log_ids: [],
          verified_log_ids: [],
          dropped_log_ids: [],
          evidence_status: "insufficient_evidence",
          reasoning: "AI 服务超时或宕机，未生成根因假设。",
          suggested_actions: [
            "直接查看右侧降噪日志窗口中的 ERROR/WARN 锚点",
            "待 AI 服务恢复后点击“手动重跑 RCA”",
          ],
          downgraded_reason: errorMessage,
        },
      ],
      guard_summary: {
        total_cited: 0,
        verified_count: 0,
        dropped_count: 0,
        dropped_log_ids: [],
        downgraded_hypotheses: 1,
      },
      degrade_reason: errorMessage,
      generated_at: new Date().toISOString(),
    };

    const trace: TraceRecord = {
      trace_id: traceId,
      incident_id: incident.id,
      provider: provider.name,
      model: provider.model,
      fault_mode: faultMode,
      started_at: startedAtIso,
      ended_at: new Date().toISOString(),
      total_ms: totalMs,
      denoise_ms: denoiseMs,
      llm_ms: llmMs,
      guard_ms: 0,
      input_tokens: 0,
      output_tokens: 0,
      raw_log_count: denoised.stats.raw_log_count,
      denoised_log_count: denoised.stats.denoised_log_count,
      dropped_log_count: denoised.stats.dropped_log_count,
      cited_log_count: 0,
      verified_log_count: 0,
      dropped_log_ids: [],
      downgraded_hypotheses: 1,
      degrade_reason: errorMessage,
    };

    return {
      denoisedLogs: denoised.logs,
      denoiseStats: denoised.stats,
      rcaOutput: failedOutput,
      trace,
    };
  }
}

export const DEFAULT_DEBOUNCE_MS = 1500;

interface SchedulerInternals {
  timers: Map<string, ReturnType<typeof setTimeout>>;
  running: Set<string>;
}

declare global {
  // eslint-disable-next-line no-var
  var __OPS_RCA_SCHEDULER__: SchedulerInternals | undefined;
}

const scheduler: SchedulerInternals =
  globalThis.__OPS_RCA_SCHEDULER__ ??
  (globalThis.__OPS_RCA_SCHEDULER__ = {
    timers: new Map(),
    running: new Set(),
  });

function setIncidentRcaStatus(incidentId: string, status: Incident["rca_status"], message?: string) {
  const updated = updateState((s) => {
    const inc = s.incidents.find((item) => item.id === incidentId);
    if (!inc) return null;
    inc.rca_status = status;
    inc.updated_at = new Date().toISOString();
    return { ...inc };
  });
  if (updated) {
    sseBroker.publish({
      type: "status",
      incident_id: incidentId,
      rca_status: status,
      incident: updated,
      message,
      timestamp: new Date().toISOString(),
    });
  }
}

/**
 * 异步入队 Slow Path（1.5s 防抖合并窗 + 单事件并发锁）。
 * Fast Path 调用此函数后立即返回，绝不 await。
 */
export function scheduleSlowPathRca(
  incidentId: string,
  options?: { debounceMs?: number; immediate?: boolean },
): void {
  const debounceMs = options?.immediate ? 0 : (options?.debounceMs ?? DEFAULT_DEBOUNCE_MS);

  const prev = scheduler.timers.get(incidentId);
  if (prev) {
    clearTimeout(prev);
  }

  setIncidentRcaStatus(incidentId, "debouncing", `已入队防抖（${debounceMs}ms）`);

  const timer = setTimeout(() => {
    scheduler.timers.delete(incidentId);
    void runScheduledRca(incidentId);
  }, debounceMs);

  scheduler.timers.set(incidentId, timer);
}

async function runScheduledRca(incidentId: string): Promise<void> {
  if (scheduler.running.has(incidentId)) {
    return;
  }
  scheduler.running.add(incidentId);

  try {
    const snapshot = updateState((s) => {
      const inc = s.incidents.find((item) => item.id === incidentId);
      if (!inc) return null;
      inc.rca_status = "analyzing";
      return {
        incident: { ...inc },
        faultMode: s.fault_mode,
        customLogs: s.custom_logs[incidentId],
      };
    });

    if (!snapshot) return;

    sseBroker.publish({
      type: "status",
      incident_id: incidentId,
      rca_status: "analyzing",
      incident: snapshot.incident,
      message: "正在异步降噪日志并调用 AI 分析...",
      timestamp: new Date().toISOString(),
    });

    const result = await executeSlowPathPipeline({
      incident: snapshot.incident,
      logs: snapshot.customLogs,
      faultMode: snapshot.faultMode,
    });

    const finalIncident = updateState((s) => {
      const inc = s.incidents.find((item) => item.id === incidentId);
      if (!inc) return null;
      inc.denoised_logs = result.denoisedLogs;
      inc.denoise_stats = result.denoiseStats;
      inc.rca_output = result.rcaOutput;
      inc.latest_trace = result.trace;
      inc.rca_status = result.rcaOutput.status;
      inc.updated_at = new Date().toISOString();
      s.traces.unshift(result.trace);
      if (s.traces.length > 200) s.traces.length = 200;
      return { ...inc };
    });

    if (finalIncident) {
      sseBroker.publish({
        type: result.rcaOutput.status,
        incident_id: incidentId,
        rca_status: result.rcaOutput.status,
        incident: finalIncident,
        timestamp: new Date().toISOString(),
      });
    }
  } finally {
    scheduler.running.delete(incidentId);
  }
}

export function isIncidentRcaRunning(incidentId: string): boolean {
  return scheduler.running.has(incidentId);
}

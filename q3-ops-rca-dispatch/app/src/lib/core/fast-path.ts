import crypto from "node:crypto";
import { performance } from "node:perf_hooks";
import type {
  AlertInput,
  AlertRecord,
  AssignmentResult,
  FaultMode,
  Incident,
  NotificationRecord,
  Severity,
} from "./schemas";
import { findServiceOwner, getOnCallEngineer } from "./topology";

export const DEDUP_WINDOW_MS = 5 * 60 * 1000;

export function computeFingerprint(input: Pick<AlertInput, "service" | "alert_type" | "env">): string {
  return `${input.service}::${input.alert_type}::${input.env}`.toLowerCase();
}

const P0_KEYWORDS = ["pool_exhausted", "outage", "5xx_spike", "cert_expired", "down", "auth_failure"];
const P1_KEYWORDS = ["cache_breakdown", "slow_query", "timeout", "high_latency", "queue_lag", "disk_full", "oom"];

export function determineAssignment(input: AlertInput): AssignmentResult {
  const owner = findServiceOwner(input.service);
  const team = owner?.team ?? "platform-oncall";
  const oncall = getOnCallEngineer(team);

  let severity: Severity;
  let ruleReason: string;

  if (input.severity_hint) {
    severity = input.severity_hint;
    ruleReason = `采用告警上报级别 ${severity}，按服务归属表路由至 ${team}`;
  } else {
    const alertTypeLower = input.alert_type.toLowerCase();
    if (P0_KEYWORDS.some((kw) => alertTypeLower.includes(kw)) && input.env === "prod") {
      severity = "P0";
      ruleReason = `生产环境命中高危告警类型规则（${input.alert_type}），判定 P0，路由至 ${team}`;
    } else if (P1_KEYWORDS.some((kw) => alertTypeLower.includes(kw))) {
      severity = "P1";
      ruleReason = `命中重要功能受损规则（${input.alert_type}），判定 P1，路由至 ${team}`;
    } else {
      severity = owner?.defaultSeverity ?? "P2";
      ruleReason = owner
        ? `按服务归属表默认级别判定 ${severity}，路由至 ${team}`
        : `未匹配服务归属表，兜底路由至 ${team} 并判定 ${severity}`;
    }
  }

  return {
    team,
    oncall: oncall.displayName,
    severity,
    rule_reason: ruleReason,
  };
}

export function pickNotificationChannel(severity: Severity): NotificationRecord["channel"] {
  switch (severity) {
    case "P0":
      return "feishu_urgent";
    case "P1":
      return "feishu_group";
    case "P2":
      return "ticket_only";
  }
}

export interface FastPathInput {
  alert: AlertInput;
  existingIncidents: Incident[];
  faultMode: FaultMode;
  now?: string;
}

export interface FastPathOutput {
  alertRecord: AlertRecord;
  incident: Incident;
  deduplicated: boolean;
  notification: NotificationRecord | null;
  dispatch_ms: number;
}

/**
 * 快通道（Fast Path）同步执行逻辑：
 * 1. 计算指纹并在 5 分钟滚动窗口内合并到未关闭（open/acknowledged）的 Incident；
 * 2. resolved / closed 工单不参与合并；
 * 3. 按服务归属表与值班表确定性定级与分派；
 * 4. 生成模拟通知记录（P0 立即加急）；
 * 全程零 LLM / Provider 调用。
 */
export function runFastPath(params: FastPathInput): FastPathOutput {
  const started = performance.now();
  const { alert, existingIncidents, faultMode } = params;
  const now = params.now ?? alert.timestamp ?? new Date().toISOString();
  const nowMs = Date.parse(now);
  const fingerprint = computeFingerprint(alert);
  const alertId = alert.alert_id ?? `alt-${crypto.randomBytes(4).toString("hex")}`;

  const alertRecord: AlertRecord = {
    ...alert,
    alert_id: alertId,
    fingerprint,
    received_at: now,
  };

  // 仅在 open / acknowledged 状态且 5 分钟滚动窗口内合并
  const mergeTarget = existingIncidents.find((inc) => {
    if (inc.fingerprint !== fingerprint) return false;
    if (inc.status === "resolved" || inc.status === "closed") return false;
    const lastMs = Date.parse(inc.last_alert_at);
    return Number.isFinite(lastMs) && nowMs - lastMs <= DEDUP_WINDOW_MS && nowMs >= lastMs - 60_000;
  });

  if (mergeTarget) {
    const dispatchMs = Number((performance.now() - started).toFixed(2));
    const updatedIncident: Incident = {
      ...mergeTarget,
      alert_count: mergeTarget.alert_count + 1,
      last_alert_at: now,
      updated_at: now,
      dispatch_ms: dispatchMs,
      dispatch_fault_mode: faultMode,
    };

    return {
      alertRecord,
      incident: updatedIncident,
      deduplicated: true,
      notification: null,
      dispatch_ms: dispatchMs,
    };
  }

  const assignment = determineAssignment(alert);
  const incidentId = `inc-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`;
  const dispatchMs = Number((performance.now() - started).toFixed(2));

  const newIncident: Incident = {
    id: incidentId,
    fingerprint,
    service: alert.service,
    alert_type: alert.alert_type,
    env: alert.env,
    title: alert.title,
    summary: alert.summary,
    severity: assignment.severity,
    status: "open",
    team: assignment.team,
    oncall: assignment.oncall,
    assignment_reason: assignment.rule_reason,
    dispatch_ms: dispatchMs,
    dispatch_fault_mode: faultMode,
    alert_count: 1,
    created_at: now,
    last_alert_at: now,
    updated_at: now,
    rca_status: "idle",
    rca_output: null,
    latest_trace: null,
    denoised_logs: [],
    denoise_stats: null,
    reassigned_count: 0,
  };

  const notification: NotificationRecord = {
    notification_id: `ntf-${crypto.randomBytes(4).toString("hex")}`,
    incident_id: incidentId,
    channel: pickNotificationChannel(assignment.severity),
    severity: assignment.severity,
    team: assignment.team,
    oncall: assignment.oncall,
    message: `[${assignment.severity}] ${alert.service} - ${alert.title}，已分派给 ${assignment.oncall}`,
    sent_at: now,
  };

  return {
    alertRecord,
    incident: newIncident,
    deduplicated: false,
    notification,
    dispatch_ms: dispatchMs,
  };
}

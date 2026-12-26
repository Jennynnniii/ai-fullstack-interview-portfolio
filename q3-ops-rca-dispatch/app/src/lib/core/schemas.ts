import { z } from "zod";

export const SeveritySchema = z.enum(["P0", "P1", "P2"]);
export type Severity = z.infer<typeof SeveritySchema>;

export const IncidentStatusSchema = z.enum([
  "open",
  "acknowledged",
  "resolved",
  "closed",
]);
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;

export const RcaJobStatusSchema = z.enum([
  "idle",
  "debouncing",
  "denoising",
  "analyzing",
  "validating",
  "completed",
  "degraded",
  "failed",
]);
export type RcaJobStatus = z.infer<typeof RcaJobStatusSchema>;

export const FaultModeSchema = z.enum(["normal", "slow_10s", "down"]);
export type FaultMode = z.infer<typeof FaultModeSchema>;

export const ProviderNameSchema = z.enum(["mock", "openai", "dify"]);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

export const ConfidenceSchema = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof ConfidenceSchema>;

export const LogLevelSchema = z.enum(["DEBUG", "INFO", "WARN", "ERROR"]);
export type LogLevel = z.infer<typeof LogLevelSchema>;

export const AlertInputSchema = z.object({
  alert_id: z.string().min(1).optional(),
  service: z.string().min(1).max(80),
  alert_type: z.string().min(1).max(80),
  env: z.enum(["prod", "staging", "dev"]).default("prod"),
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(800).default(""),
  severity_hint: SeveritySchema.optional(),
  timestamp: z.string().datetime().optional(),
  tags: z.record(z.string()).default({}),
  /** 可选：用于演示/测试时附带自定义日志窗口，不污染默认模拟日志库 */
  inject_logs: z
    .array(
      z.object({
        log_id: z.string().min(1),
        service: z.string().min(1),
        level: LogLevelSchema,
        timestamp: z.string().datetime(),
        message: z.string().min(1),
        trace_id: z.string().optional(),
      }),
    )
    .optional(),
});
export type AlertInput = z.infer<typeof AlertInputSchema>;

export const AlertRecordSchema = AlertInputSchema.extend({
  alert_id: z.string().min(1),
  fingerprint: z.string().min(1),
  received_at: z.string().datetime(),
});
export type AlertRecord = z.infer<typeof AlertRecordSchema>;

export const LogEntrySchema = z.object({
  log_id: z.string().min(1),
  service: z.string().min(1),
  level: LogLevelSchema,
  timestamp: z.string().datetime(),
  message: z.string().min(1),
  trace_id: z.string().optional(),
});
export type LogEntry = z.infer<typeof LogEntrySchema>;

export const DenoiseStatsSchema = z.object({
  raw_log_count: z.number().int().nonnegative(),
  window_log_count: z.number().int().nonnegative(),
  topology_log_count: z.number().int().nonnegative(),
  anchor_count: z.number().int().nonnegative(),
  denoised_log_count: z.number().int().nonnegative(),
  dropped_log_count: z.number().int().nonnegative(),
  truncated: z.boolean(),
  services_included: z.array(z.string()),
});
export type DenoiseStats = z.infer<typeof DenoiseStatsSchema>;

export const RcaHypothesisRawSchema = z.object({
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(800),
  category: z.string().min(1).max(80),
  confidence: ConfidenceSchema,
  evidence_log_ids: z.array(z.string().min(1)),
  reasoning: z.string().min(1).max(1000),
  suggested_actions: z.array(z.string().min(1)).max(5).default([]),
});
export type RcaHypothesisRaw = z.infer<typeof RcaHypothesisRawSchema>;

export const RcaRawOutputSchema = z.object({
  overall_status: z.enum(["supported", "insufficient_evidence"]),
  summary: z.string().min(1).max(800),
  hypotheses: z.array(RcaHypothesisRawSchema).max(5),
});
export type RcaRawOutput = z.infer<typeof RcaRawOutputSchema>;

export const EvidenceStatusSchema = z.enum([
  "verified",
  "partial_dropped",
  "insufficient_evidence",
]);
export type EvidenceStatus = z.infer<typeof EvidenceStatusSchema>;

export const RcaHypothesisValidatedSchema = RcaHypothesisRawSchema.extend({
  id: z.string().min(1),
  verified_log_ids: z.array(z.string()),
  dropped_log_ids: z.array(z.string()),
  evidence_status: EvidenceStatusSchema,
  original_confidence: ConfidenceSchema,
  downgraded_reason: z.string().optional(),
});
export type RcaHypothesisValidated = z.infer<
  typeof RcaHypothesisValidatedSchema
>;

export const GuardSummarySchema = z.object({
  total_cited: z.number().int().nonnegative(),
  verified_count: z.number().int().nonnegative(),
  dropped_count: z.number().int().nonnegative(),
  dropped_log_ids: z.array(z.string()),
  downgraded_hypotheses: z.number().int().nonnegative(),
});
export type GuardSummary = z.infer<typeof GuardSummarySchema>;

export const RcaValidatedOutputSchema = z.object({
  status: z.enum(["completed", "degraded", "failed"]),
  overall_status: z.enum(["supported", "insufficient_evidence"]),
  summary: z.string(),
  hypotheses: z.array(RcaHypothesisValidatedSchema),
  guard_summary: GuardSummarySchema,
  degrade_reason: z.string().optional(),
  generated_at: z.string().datetime(),
});
export type RcaValidatedOutput = z.infer<typeof RcaValidatedOutputSchema>;

export const TraceRecordSchema = z.object({
  trace_id: z.string().min(1),
  incident_id: z.string().min(1),
  provider: ProviderNameSchema,
  model: z.string(),
  fault_mode: FaultModeSchema,
  started_at: z.string().datetime(),
  ended_at: z.string().datetime(),
  total_ms: z.number().nonnegative(),
  denoise_ms: z.number().nonnegative(),
  llm_ms: z.number().nonnegative(),
  guard_ms: z.number().nonnegative(),
  input_tokens: z.number().int().nonnegative(),
  output_tokens: z.number().int().nonnegative(),
  raw_log_count: z.number().int().nonnegative(),
  denoised_log_count: z.number().int().nonnegative(),
  dropped_log_count: z.number().int().nonnegative(),
  cited_log_count: z.number().int().nonnegative(),
  verified_log_count: z.number().int().nonnegative(),
  dropped_log_ids: z.array(z.string()),
  downgraded_hypotheses: z.number().int().nonnegative(),
  degrade_reason: z.string().optional(),
});
export type TraceRecord = z.infer<typeof TraceRecordSchema>;

export const NotificationRecordSchema = z.object({
  notification_id: z.string().min(1),
  incident_id: z.string().min(1),
  channel: z.enum(["phone_sms", "feishu_urgent", "feishu_group", "ticket_only"]),
  severity: SeveritySchema,
  team: z.string().min(1),
  oncall: z.string().min(1),
  message: z.string().min(1),
  sent_at: z.string().datetime(),
});
export type NotificationRecord = z.infer<typeof NotificationRecordSchema>;

export const ReassignRecordSchema = z.object({
  reassign_id: z.string().min(1),
  incident_id: z.string().min(1),
  from_team: z.string().min(1),
  to_team: z.string().min(1),
  reason: z.string().default(""),
  created_at: z.string().datetime(),
});
export type ReassignRecord = z.infer<typeof ReassignRecordSchema>;

export const FeedbackRecordSchema = z.object({
  feedback_id: z.string().min(1),
  incident_id: z.string().min(1),
  hypothesis_id: z.string().min(1),
  vote: z.enum(["helpful", "not_helpful"]),
  comment: z.string().default(""),
  created_at: z.string().datetime(),
});
export type FeedbackRecord = z.infer<typeof FeedbackRecordSchema>;

export const AssignmentResultSchema = z.object({
  team: z.string().min(1),
  oncall: z.string().min(1),
  severity: SeveritySchema,
  rule_reason: z.string().min(1),
});
export type AssignmentResult = z.infer<typeof AssignmentResultSchema>;

export const IncidentSchema = z.object({
  id: z.string().min(1),
  fingerprint: z.string().min(1),
  service: z.string().min(1),
  alert_type: z.string().min(1),
  env: z.enum(["prod", "staging", "dev"]),
  title: z.string().min(1),
  summary: z.string(),
  severity: SeveritySchema,
  status: IncidentStatusSchema,
  team: z.string().min(1),
  oncall: z.string().min(1),
  assignment_reason: z.string(),
  dispatch_ms: z.number().nonnegative(),
  dispatch_fault_mode: FaultModeSchema,
  alert_count: z.number().int().positive(),
  created_at: z.string().datetime(),
  last_alert_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  rca_status: RcaJobStatusSchema,
  rca_output: RcaValidatedOutputSchema.nullable(),
  latest_trace: TraceRecordSchema.nullable(),
  denoised_logs: z.array(LogEntrySchema),
  denoise_stats: DenoiseStatsSchema.nullable(),
  reassigned_count: z.number().int().nonnegative().default(0),
});
export type Incident = z.infer<typeof IncidentSchema>;

export const AppStateSchema = z.object({
  fault_mode: FaultModeSchema.default("normal"),
  incidents: z.array(IncidentSchema).default([]),
  alerts: z.array(AlertRecordSchema).default([]),
  notifications: z.array(NotificationRecordSchema).default([]),
  reassignments: z.array(ReassignRecordSchema).default([]),
  feedbacks: z.array(FeedbackRecordSchema).default([]),
  traces: z.array(TraceRecordSchema).default([]),
  /** 可选自定义日志注入，仅用于演示/测试场景（与业务规则解耦） */
  custom_logs: z.record(z.array(LogEntrySchema)).default({}),
});
export type AppState = z.infer<typeof AppStateSchema>;

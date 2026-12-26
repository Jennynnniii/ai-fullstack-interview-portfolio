import { z } from 'zod';

export const EvidenceTypeSchema = z.enum(['explicit', 'inferred']);
export type EvidenceType = z.infer<typeof EvidenceTypeSchema>;

export const TargetObjectSchema = z.enum(['opportunity', 'contact', 'next_step']);
export type TargetObject = z.infer<typeof TargetObjectSchema>;

export const ReviewDecisionSchema = z.enum(['pending', 'accept', 'edit', 'reject', 'skipped']);
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;

export const ProposalStatusSchema = z.enum([
  'pending_review',
  'conflict',
  'applied',
  'partially_applied',
  'rejected',
  'failed',
]);
export type ProposalStatus = z.infer<typeof ProposalStatusSchema>;

export const FaultModeSchema = z.enum(['none', 'timeout', 'outage', 'fake_explicit']);
export type FaultMode = z.infer<typeof FaultModeSchema>;

export const TranscriptSegmentSchema = z.object({
  id: z.string().min(1),
  speaker: z.string().min(1),
  timestamp: z.string().min(1),
  text: z.string().min(1),
});
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

export const FieldChangeCandidateSchema = z.object({
  target_object: TargetObjectSchema,
  field_path: z.string().min(1),
  field_label: z.string().min(1),
  proposed_value: z.string(),
  evidence_type: EvidenceTypeSchema,
  evidence_quote: z.string(),
  speaker: z.string(),
  timestamp: z.string(),
  rationale: z.string().min(1),
  confidence: z.number().min(0).max(1),
});
export type FieldChangeCandidate = z.infer<typeof FieldChangeCandidateSchema>;

export const ExtractionOutputSchema = z.object({
  summary: z.string().min(1),
  changes: z.array(FieldChangeCandidateSchema),
});
export type ExtractionOutput = z.infer<typeof ExtractionOutputSchema>;

export const ValidatedFieldChangeSchema = FieldChangeCandidateSchema.extend({
  id: z.string().min(1),
  base_value: z.string(),
  base_version: z.number().int().nonnegative(),
  original_evidence_type: EvidenceTypeSchema,
  auto_downgraded: z.boolean(),
  downgrade_reason: z.string().optional(),
  matched_segment_id: z.string().optional(),
  review_decision: ReviewDecisionSchema,
  edited_value: z.string().optional(),
  conflict_resolution: z.enum(['keep_live', 'force_overwrite']).optional(),
});
export type ValidatedFieldChange = z.infer<typeof ValidatedFieldChangeSchema>;

export const OpportunitySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  account_name: z.string().min(1),
  fields: z.record(z.string(), z.string()),
  field_versions: z.record(z.string(), z.number().int().nonnegative()),
  updated_at: z.string(),
});
export type Opportunity = z.infer<typeof OpportunitySchema>;

export const ProposalSchema = z.object({
  id: z.string().min(1),
  opportunity_id: z.string().min(1),
  opportunity_name: z.string().min(1),
  scenario_id: z.string().optional(),
  summary: z.string(),
  transcript: z.array(TranscriptSegmentSchema),
  changes: z.array(ValidatedFieldChangeSchema),
  status: ProposalStatusSchema,
  provider: z.enum(['mock', 'openai', 'dify']),
  model_name: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
  trace_id: z.string(),
  fault_mode: FaultModeSchema.optional(),
});
export type Proposal = z.infer<typeof ProposalSchema>;

export const AuditActionSchema = z.enum([
  'proposal_created',
  'auto_downgraded',
  'review_updated',
  'commit_conflict_blocked',
  'crm_written',
  'concurrent_edit_simulated',
]);

export const AuditLogSchema = z.object({
  id: z.string().min(1),
  timestamp: z.string(),
  proposal_id: z.string().optional(),
  opportunity_id: z.string(),
  actor: z.enum(['ai_agent', 'guard', 'human_review', 'other_sales_rep']),
  action: AuditActionSchema,
  detail: z.string(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

export const TraceRecordSchema = z.object({
  trace_id: z.string().min(1),
  proposal_id: z.string().optional(),
  provider: z.enum(['mock', 'openai', 'dify']),
  model_name: z.string(),
  timestamp: z.string(),
  total_ms: z.number().nonnegative(),
  node_timings: z.record(z.string(), z.number().nonnegative()),
  token_usage: z.object({
    prompt_tokens: z.number().int().nonnegative(),
    completion_tokens: z.number().int().nonnegative(),
    note: z.string().optional(),
  }),
  guard_stats: z.object({
    raw_count: z.number().int().nonnegative(),
    downgraded_count: z.number().int().nonnegative(),
    dropped_invalid_count: z.number().int().nonnegative(),
    downgrade_reasons: z.array(z.string()),
  }),
  fault_mode: FaultModeSchema,
  error: z.string().optional(),
});
export type TraceRecord = z.infer<typeof TraceRecordSchema>;

export const ConflictDetailSchema = z.object({
  change_id: z.string(),
  field_path: z.string(),
  field_label: z.string(),
  base_value: z.string(),
  base_version: z.number().int().nonnegative(),
  live_value: z.string(),
  live_version: z.number().int().nonnegative(),
  proposed_value: z.string(),
});
export type ConflictDetail = z.infer<typeof ConflictDetailSchema>;

export const FIELD_LABELS: Record<string, string> = {
  amount: '预计金额',
  stage: '商机阶段',
  close_date: '预计成交日',
  decision_maker: '关键决策人',
  competitor: '主要竞品',
  next_step: '下一步动作',
  budget_status: '预算状态',
  risk_notes: '风险备注',
};

export const ALLOWED_FIELDS = Object.keys(FIELD_LABELS);

export function makeFieldKey(targetObject: TargetObject, fieldPath: string): string {
  return targetObject === 'opportunity' ? fieldPath : `${targetObject}.${fieldPath}`;
}

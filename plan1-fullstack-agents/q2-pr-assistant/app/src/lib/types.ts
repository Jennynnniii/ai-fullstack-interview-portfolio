import { z } from "zod";

export const ProviderNameSchema = z.enum(["mock", "openai", "dify"]);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

export const FaultModeSchema = z.enum(["none", "timeout", "error", "malformed"]);
export type FaultMode = z.infer<typeof FaultModeSchema>;

export const RiskTierSchema = z.enum(["critical", "high", "medium", "low"]);
export type RiskTier = z.infer<typeof RiskTierSchema>;

export const SecurityRuleIdSchema = z.enum([
  "SEC-SECRET",
  "SEC-SQLI",
  "SEC-CMDI",
  "SEC-XSS",
  "SEC-TLS",
  "SEC-LOG-SENSITIVE",
]);
export type SecurityRuleId = z.infer<typeof SecurityRuleIdSchema>;

export const SecurityFindingStatusSchema = z.enum(["blocking", "suppressed"]);
export type SecurityFindingStatus = z.infer<typeof SecurityFindingStatusSchema>;

export interface AddedLine {
  lineNumber: number;
  content: string;
  isComment: boolean;
}

export interface DiffFile {
  path: string;
  riskTier: RiskTier;
  isTestOrDoc: boolean;
  isNoise: boolean;
  noiseReason?: string;
  addedLines: AddedLine[];
  rawLines: string[];
  byteSize: number;
}

export interface ParsedDiff {
  files: DiffFile[];
  noiseFiles: DiffFile[];
  totalAddedLines: number;
}

export interface DiffChunk {
  index: number;
  files: DiffFile[];
  byteSize: number;
  highestRisk: RiskTier;
}

export interface SecurityFinding {
  id: string;
  ruleId: SecurityRuleId;
  severity: "critical" | "high";
  status: SecurityFindingStatus;
  file: string;
  line: number;
  snippet: string;
  title: string;
  rationale: string;
  remediation: string;
  suppressionReason?: string;
}

export const PrDescriptionSchema = z.object({
  summary: z.string().min(10),
  changes: z
    .array(
      z.object({
        file: z.string().min(1),
        description: z.string().min(4),
      })
    )
    .min(1),
  risks: z.array(z.string()),
  testPlan: z.array(z.string()),
});
export type PrDescription = z.infer<typeof PrDescriptionSchema>;

export const AiReviewCommentSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive().nullable(),
  severity: z.enum(["info", "suggestion", "warning"]),
  category: z.enum(["quality", "maintainability", "performance", "testing", "reliability"]),
  title: z.string().min(3),
  body: z.string().min(6),
  suggestion: z.string().optional(),
});
export type AiReviewCommentItem = z.infer<typeof AiReviewCommentSchema>;

export interface AiReviewComment extends AiReviewCommentItem {
  id: string;
  feedback?: "accepted" | "dismissed";
}

export const AiReviewChunkOutputSchema = z.object({
  comments: z.array(AiReviewCommentSchema),
});
export type AiReviewChunkOutput = z.infer<typeof AiReviewChunkOutputSchema>;

export const WaiverScopeSchema = z.enum(["pr", "finding"]);
export type WaiverScope = z.infer<typeof WaiverScopeSchema>;

export interface BreakGlassWaiver {
  id: string;
  scope: WaiverScope;
  targetId: string;
  reason: string;
  actorRole: string;
  createdAt: string;
  revokedAt?: string;
}

export type GateVerdict = "passed" | "waived" | "blocked";

export interface GateSummary {
  verdict: GateVerdict;
  ciExitCode: 0 | 1;
  blockingCount: number;
  unwaivedCount: number;
  suppressedCount: number;
  unwaivedFindingIds: string[];
  activeWaiverIds: string[];
  explanation: string;
}

export type AiReviewStatus = "ok" | "degraded" | "failed_open";

export interface AiReviewSummary {
  status: AiReviewStatus;
  description: PrDescription | null;
  comments: AiReviewComment[];
  chunksTotal: number;
  chunksSucceeded: number;
  chunksFailed: number;
  degradationReasons: string[];
}

export interface TraceNode {
  name: string;
  kind: "D" | "L" | "G" | "H";
  owner: "app" | "dify" | "openai" | "mock";
  durationMs: number;
  status: "ok" | "degraded" | "failed_open" | "blocked";
  tokensEstimated?: number;
  guardIntercepted?: boolean;
  note?: string;
}

export interface ReviewTrace {
  traceId: string;
  timestamp: string;
  provider: ProviderName;
  model: string;
  faultMode: FaultMode;
  totalDurationMs: number;
  guardInterceptions: number;
  degradationReasons: string[];
  nodes: TraceNode[];
}

export interface ReviewResult {
  prId: string;
  title: string;
  parsedDiff: ParsedDiff;
  securityFindings: SecurityFinding[];
  aiReview: AiReviewSummary;
  gate: GateSummary;
  trace: ReviewTrace;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  action: "waiver_created" | "waiver_revoked" | "pr_merged" | "comment_feedback";
  prId: string;
  actorRole: string;
  targetId?: string;
  detail: string;
}

export interface PullRequestRecord {
  id: string;
  title: string;
  branch: string;
  author: string;
  scenarioTag?: string;
  scenarioGoal?: string;
  diff: string;
  mergedAt?: string;
  mergedWithWaiver?: boolean;
  waivers: BreakGlassWaiver[];
  feedback: Record<string, "accepted" | "dismissed">;
  latestReview: ReviewResult | null;
}

export interface RuntimeStore {
  prs: PullRequestRecord[];
  auditLog: AuditLogEntry[];
  updatedAt: string;
}

import { z } from "zod";

export const SeveritySchema = z.enum(["block", "warn", "suggest", "exempted"]);
export type Severity = z.infer<typeof SeveritySchema>;

export const IssueSourceSchema = z.enum(["rule", "ai", "rule_disambiguated"]);
export type IssueSource = z.infer<typeof IssueSourceSchema>;

export const IssueCategorySchema = z.enum([
  "absolute_claim",
  "medical_promise",
  "financial_promise",
  "false_guarantee",
  "implied_false_claim",
  "brand_tone",
  "misleading_promise",
]);
export type IssueCategory = z.infer<typeof IssueCategorySchema>;

export const DisambiguationContextSchema = z.enum([
  "negation",
  "proper_noun",
  "quotation",
  "educational",
  "none",
]);
export type DisambiguationContext = z.infer<typeof DisambiguationContextSchema>;

export const FaultModeSchema = z.enum(["none", "offline", "timeout", "malformed_json", "try_exempt_hardline"]);
export type FaultMode = z.infer<typeof FaultModeSchema>;

export const ComplianceIssueSchema = z.object({
  id: z.string().min(1),
  ruleId: z.string().optional(),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  quote: z.string().min(1),
  normalizedMatch: z.string().optional(),
  source: IssueSourceSchema,
  category: IssueCategorySchema,
  severity: SeveritySchema,
  originalSeverity: SeveritySchema.optional(),
  disambiguable: z.boolean(),
  clause: z.string().min(2),
  explanation: z.string().min(4),
  suggestion: z.string().min(1),
  disambiguation: z
    .object({
      contextType: DisambiguationContextSchema,
      confidence: z.number().min(0).max(1),
      evidenceQuote: z.string().min(1),
      explanation: z.string().min(4),
    })
    .optional(),
  isFalsePositive: z.boolean().optional(),
});
export type ComplianceIssue = z.infer<typeof ComplianceIssueSchema>;

export const DisambiguationSchema = z.object({
  ruleIssueId: z.string().min(1),
  decision: z.enum(["exempt", "keep"]),
  contextType: DisambiguationContextSchema,
  confidence: z.number().min(0).max(1),
  evidenceQuote: z.string().min(1),
  explanation: z.string().min(4),
});
export type Disambiguation = z.infer<typeof DisambiguationSchema>;

export const SemanticIssueSchema = z.object({
  quote: z.string().min(1),
  category: z.enum(["implied_false_claim", "brand_tone", "misleading_promise"]),
  severity: z.enum(["block", "warn", "suggest"]),
  clause: z.string().min(2),
  explanation: z.string().min(4),
  suggestion: z.string().min(1),
});
export type SemanticIssue = z.infer<typeof SemanticIssueSchema>;

export const L2ReviewOutputSchema = z.object({
  semanticIssues: z.array(SemanticIssueSchema),
  disambiguations: z.array(DisambiguationSchema),
});
export type L2ReviewOutput = z.infer<typeof L2ReviewOutputSchema>;

export const CheckTraceSchema = z.object({
  traceId: z.string().min(1),
  timestamp: z.string().min(1),
  provider: z.enum(["mock", "openai", "dify"]),
  model: z.string().min(1),
  aiOffline: z.boolean(),
  faultMode: FaultModeSchema,
  nodeTimingsMs: z.object({
    normalize: z.number().min(0),
    l1Rules: z.number().min(0),
    l2Ai: z.number().min(0),
    guardMerge: z.number().min(0),
    total: z.number().min(0),
  }),
  tokens: z.object({
    prompt: z.number().int().min(0),
    completion: z.number().int().min(0),
    total: z.number().int().min(0),
  }),
  l1HitCount: z.number().int().min(0),
  aiIssueCount: z.number().int().min(0),
  disambiguatedCount: z.number().int().min(0),
  guardDropCount: z.number().int().min(0),
  guardDropReasons: z.array(z.string()),
  fallbackReason: z.string(),
  gateDecision: z.enum(["allow", "blocked"]),
});
export type CheckTrace = z.infer<typeof CheckTraceSchema>;

export const CheckResultSchema = z.object({
  draftId: z.string().min(1),
  title: z.string(),
  content: z.string(),
  channel: z.string(),
  normalizedText: z.string(),
  issues: z.array(ComplianceIssueSchema),
  summary: z.object({
    blockCount: z.number().int().min(0),
    warnCount: z.number().int().min(0),
    suggestCount: z.number().int().min(0),
    exemptedCount: z.number().int().min(0),
    canPublish: z.boolean(),
  }),
  trace: CheckTraceSchema,
});
export type CheckResult = z.infer<typeof CheckResultSchema>;

export const CheckRequestSchema = z.object({
  title: z.string().default("未命名稿件"),
  content: z.string().min(1, "文案内容不能为空"),
  channel: z.string().default("通用渠道"),
  aiOffline: z.boolean().default(false),
  faultMode: FaultModeSchema.default("none"),
  recordHistory: z.boolean().default(true),
  providerOverride: z.enum(["mock", "openai", "dify"]).optional(),
});
export type CheckRequest = z.infer<typeof CheckRequestSchema>;

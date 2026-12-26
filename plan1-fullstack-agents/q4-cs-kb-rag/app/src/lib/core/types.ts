import { z } from "zod";

export const DocumentVersionSchema = z.object({
  docId: z.string().min(1),
  title: z.string().min(1),
  version: z.string().min(1),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiresAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  tags: z.array(z.string()).default([]),
  content: z.string().min(1),
  syncStatus: z
    .enum(["local_only", "synced", "pending_manual", "failed"])
    .optional(),
  syncNote: z.string().optional(),
});

export type DocumentVersion = z.infer<typeof DocumentVersionSchema>;

export type VersionStatus = "active" | "expired" | "superseded" | "scheduled";

export interface ClassifiedDocument extends DocumentVersion {
  status: VersionStatus;
}

export interface Chunk {
  chunkId: string;
  docId: string;
  title: string;
  version: string;
  heading: string;
  content: string;
}

export interface RetrievedChunk extends Chunk {
  bm25Raw: number;
  bm25Normalized: number;
  semanticScore: number;
  rrfScore: number;
  rank: number;
  matchedBy?: "exact_table" | "hybrid" | "dify";
}

export const StructuredEntrySchema = z.object({
  key: z.string().min(1),
  type: z.enum(["error_code", "membership", "other"]),
  title: z.string().min(1),
  docId: z.string().min(1),
  version: z.string().min(1),
  chunkId: z.string().min(1),
  summary: z.string().min(1),
  quote: z.string().min(1),
});

export type StructuredEntry = z.infer<typeof StructuredEntrySchema>;

export const CitationSchema = z.object({
  chunkId: z.string().min(1),
  quote: z.string().min(1),
});

export const RawLLMAnswerSchema = z.object({
  answerable: z.boolean(),
  refusalReason: z.string().optional(),
  answer: z.string(),
  citations: z.array(CitationSchema),
});

export type RawLLMAnswer = z.infer<typeof RawLLMAnswerSchema>;

export const RefusalLayerSchema = z.enum([
  "none",
  "layer1_low_score",
  "layer2_insufficient",
  "layer3_citation_guard",
  "fallback_error",
]);

export type RefusalLayer = z.infer<typeof RefusalLayerSchema>;

export const FaultModeSchema = z.enum([
  "none",
  "timeout",
  "provider_error",
  "hallucinated_citation",
  "missing_citation",
  "tampered_quote",
]);

export type FaultMode = z.infer<typeof FaultModeSchema>;

export const ProviderNameSchema = z.enum(["mock", "openai", "dify"]);
export type ProviderName = z.infer<typeof ProviderNameSchema>;

export interface ResolvedCitation {
  index: number;
  chunkId: string;
  docId: string;
  title: string;
  version: string;
  heading: string;
  quote: string;
  snippet: string;
  bm25Normalized: number;
  semanticScore: number;
}

export interface AskTrace {
  traceId: string;
  timestamp: string;
  query: string;
  provider: ProviderName;
  model: string;
  latencyMs: number;
  retrievalMs: number;
  llmMs: number;
  llmCalled: boolean;
  promptTokens: number;
  completionTokens: number;
  maxBm25Normalized: number;
  maxSemanticScore: number;
  bm25Threshold: number;
  semanticThreshold: number;
  lookupHit: string | null;
  guardTriggered: boolean;
  guardReason?: string;
  refusalLayer: RefusalLayer;
  faultMode: FaultMode;
  filteredOutChunksCount: number;
}

export interface AskResponse {
  traceId: string;
  status: "answered" | "refused";
  refusalLayer: RefusalLayer;
  answer: string;
  customerScript: string | null;
  citations: ResolvedCitation[];
  retrievedChunks: RetrievedChunk[];
  trace: AskTrace;
}

export const GapTicketStatusSchema = z.enum([
  "open",
  "triaged",
  "resolved",
  "dismissed",
]);
export type GapTicketStatus = z.infer<typeof GapTicketStatusSchema>;

export const GapTicketSchema = z.object({
  id: z.string(),
  query: z.string().min(1),
  refusalLayer: RefusalLayerSchema,
  traceId: z.string().optional(),
  note: z.string().optional(),
  status: GapTicketStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type GapTicket = z.infer<typeof GapTicketSchema>;

export const FeedbackEventSchema = z.object({
  id: z.string(),
  traceId: z.string(),
  query: z.string(),
  type: z.enum(["upvote", "downvote", "copy_script"]),
  reason: z.string().optional(),
  createdAt: z.string(),
});

export type FeedbackEvent = z.infer<typeof FeedbackEventSchema>;

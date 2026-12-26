import type {
  FaultMode,
  Opportunity,
  TranscriptSegment,
} from '@/lib/core/schema';

export interface ExtractionRequest {
  transcript: TranscriptSegment[];
  /** 仅注入只读快照（硬约束 1：物理隔离写 CRM 能力） */
  readonlyOpportunity: Readonly<Pick<Opportunity, 'id' | 'name' | 'account_name' | 'fields'>>;
  allowedFields: string[];
  faultMode?: FaultMode;
}

export interface ProviderExtractionResult {
  rawOutput: unknown;
  modelName: string;
  provider: 'mock' | 'openai' | 'dify';
  promptTokens: number;
  completionTokens: number;
  tokenNote?: string;
}

export interface LLMProvider {
  readonly name: 'mock' | 'openai' | 'dify';
  extractCrmChanges(request: ExtractionRequest): Promise<ProviderExtractionResult>;
}

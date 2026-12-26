import type { DiffChunk, DiffFile, FaultMode, ProviderName } from "@/lib/types";

export interface ProviderCallResult {
  raw: unknown;
  tokensEstimated?: number;
}

export interface LLMProvider {
  readonly name: ProviderName;
  readonly model: string;
  generatePrDescription(input: {
    title: string;
    files: DiffFile[];
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult>;
  reviewDiffChunk(input: {
    title: string;
    chunk: DiffChunk;
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult>;
}

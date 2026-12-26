import type {
  FaultMode,
  ProviderName,
  RawLLMAnswer,
  RetrievedChunk,
} from "../core/types";

export interface GenerateInput {
  query: string;
  retrievedChunks: RetrievedChunk[];
  faultMode?: FaultMode;
}

export interface GenerateOutput {
  raw: RawLLMAnswer;
  model: string;
  promptTokens: number;
  completionTokens: number;
  /** Dify 模式下由远端返回并映射的 retriever_resources */
  difyRetrievedChunks?: RetrievedChunk[];
}

export interface LLMProvider {
  readonly name: ProviderName;
  readonly model: string;
  generate(input: GenerateInput): Promise<GenerateOutput>;
}

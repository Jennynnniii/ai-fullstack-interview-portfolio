import type { ComplianceIssue, FaultMode, L2ReviewOutput } from "../core/schemas";

export interface L2ReviewInput {
  readonly originalText: string;
  readonly l1Hits: readonly ComplianceIssue[];
  readonly brandToneRules: string;
  readonly faultMode: FaultMode;
}

export interface L2ProviderResponse {
  readonly provider: "mock" | "openai" | "dify";
  readonly model: string;
  readonly rawOutput: unknown;
  readonly tokens: {
    readonly prompt: number;
    readonly completion: number;
    readonly total: number;
  };
}

export interface LLMProvider {
  readonly name: "mock" | "openai" | "dify";
  readonly model: string;
  review(input: L2ReviewInput): Promise<L2ProviderResponse>;
}

export const DEFAULT_BRAND_TONE_RULES =
  "保持专业、克制、客观、尊重用户的品牌调性；避免贬损竞品、夸张煽动、暗含医疗/金融功效承诺。";

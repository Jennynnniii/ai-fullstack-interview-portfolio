import { DifyProvider } from "./dify";
import { MockProvider } from "./mock";
import { OpenAICompatibleProvider } from "./openai";
import type { LLMProvider } from "./types";

export type ProviderName = "mock" | "openai" | "dify";

export function resolveProviderName(override?: ProviderName): ProviderName {
  if (override) return override;
  const envVal = (process.env.AI_PROVIDER ?? "mock").toLowerCase();
  if (envVal === "openai" || envVal === "dify") return envVal;
  return "mock";
}

export function createLLMProvider(override?: ProviderName): LLMProvider {
  const name = resolveProviderName(override);
  switch (name) {
    case "openai":
      return new OpenAICompatibleProvider();
    case "dify":
      return new DifyProvider();
    case "mock":
      return new MockProvider();
    default: {
      const _exhaustive: never = name;
      return _exhaustive;
    }
  }
}

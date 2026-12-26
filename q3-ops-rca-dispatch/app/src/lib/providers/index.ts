import type { ProviderName } from "../core/schemas";
import { DifyProvider } from "./dify-provider";
import { MockProvider } from "./mock-provider";
import { OpenAICompatibleProvider } from "./openai-provider";
import type { LLMProvider } from "./types";

export function createLLMProvider(override?: ProviderName): LLMProvider {
  const mode = (override ?? process.env.AI_PROVIDER ?? "mock").toLowerCase();
  switch (mode) {
    case "openai":
      return new OpenAICompatibleProvider();
    case "dify":
      return new DifyProvider();
    case "mock":
    default:
      return new MockProvider();
  }
}

export * from "./types";
export { MockProvider } from "./mock-provider";
export { OpenAICompatibleProvider } from "./openai-provider";
export { DifyProvider } from "./dify-provider";

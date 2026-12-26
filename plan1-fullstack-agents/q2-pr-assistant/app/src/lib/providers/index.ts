import type { ProviderName } from "@/lib/types";
import { DifyProvider } from "./dify";
import type { LLMProvider } from "./interface";
import { MockProvider } from "./mock";
import { OpenAICompatibleProvider } from "./openai";

export function createProvider(name?: ProviderName): LLMProvider {
  const envVal = process.env.AI_PROVIDER;
  const resolved: ProviderName =
    name ??
    (envVal === "openai" || envVal === "dify" || envVal === "mock" ? envVal : "mock");

  switch (resolved) {
    case "mock":
      return new MockProvider();
    case "openai":
      return new OpenAICompatibleProvider();
    case "dify":
      return new DifyProvider();
    default: {
      const _exhaustive: never = resolved;
      return _exhaustive;
    }
  }
}

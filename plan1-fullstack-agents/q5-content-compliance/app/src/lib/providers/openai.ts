import fs from "node:fs";
import path from "node:path";
import type { L2ProviderResponse, L2ReviewInput, LLMProvider } from "./types";

function loadSystemPrompt(): string {
  const promptPath = path.resolve(process.cwd(), "prompts/l2-review.md");
  try {
    return fs.readFileSync(promptPath, "utf-8");
  } catch {
    return "你是运营内容合规审查助手。请严格返回符合 L2ReviewOutputSchema 的 JSON 对象，包含 semanticIssues 和 disambiguations。";
  }
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = "openai" as const;
  readonly model: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor() {
    this.apiKey = process.env.LLM_API_KEY ?? "";
    this.baseUrl = (process.env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/+$/, "");
    this.model = process.env.LLM_MODEL ?? "gpt-4o-mini";
  }

  async review(input: L2ReviewInput): Promise<L2ProviderResponse> {
    if (!this.apiKey) {
      throw new Error("OPENAI_CONFIG_MISSING: LLM_API_KEY is not set");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const systemPrompt = loadSystemPrompt();
      const userPrompt = JSON.stringify(
        {
          originalText: input.originalText,
          l1HitsJson: input.l1Hits.map((h) => ({
            id: h.id,
            quote: h.quote,
            category: h.category,
            disambiguable: h.disambiguable,
            clause: h.clause,
          })),
          brandToneRules: input.brandToneRules,
        },
        null,
        2
      );

      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`OPENAI_HTTP_${res.status}: ${await res.text()}`);
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      const content = data.choices?.[0]?.message?.content ?? "";
      const rawOutput = extractJsonObject(content);

      return {
        provider: this.name,
        model: this.model,
        rawOutput,
        tokens: {
          prompt: data.usage?.prompt_tokens ?? 0,
          completion: data.usage?.completion_tokens ?? 0,
          total: data.usage?.total_tokens ?? 0,
        },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

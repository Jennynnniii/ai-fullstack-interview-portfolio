import type { L2ProviderResponse, L2ReviewInput, LLMProvider } from "./types";

function parseDifyResult(outputs: Record<string, unknown> | undefined): unknown {
  if (!outputs) return {};
  const raw = outputs.result ?? outputs.text ?? outputs.output ?? outputs;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
    const candidate = fenced ? fenced[1].trim() : trimmed;
    return JSON.parse(candidate);
  }
  return raw;
}

export class DifyProvider implements LLMProvider {
  readonly name = "dify" as const;
  readonly model = "dify-workflow-gemini";
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor() {
    this.baseUrl = (process.env.DIFY_BASE_URL ?? "https://api.dify.ai/v1").replace(/\/+$/, "");
    this.apiKey = process.env.DIFY_API_KEY_COMPLIANCE_L2 ?? process.env.DIFY_API_KEY ?? "";
  }

  async review(input: L2ReviewInput): Promise<L2ProviderResponse> {
    if (!this.apiKey) {
      throw new Error("DIFY_CONFIG_MISSING: DIFY_API_KEY_COMPLIANCE_L2 is not set");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(`${this.baseUrl}/workflows/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          inputs: {
            originalText: input.originalText,
            l1HitsJson: JSON.stringify(
              input.l1Hits.map((h) => ({
                id: h.id,
                quote: h.quote,
                category: h.category,
                disambiguable: h.disambiguable,
                clause: h.clause,
              }))
            ),
            brandToneRules: input.brandToneRules,
            mode: "review",
          },
          response_mode: "blocking",
          user: "compliance-workbench",
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        throw new Error(`DIFY_HTTP_${res.status}: ${await res.text()}`);
      }

      const data = (await res.json()) as {
        data?: {
          outputs?: Record<string, unknown>;
          total_tokens?: number;
        };
      };

      const rawOutput = parseDifyResult(data.data?.outputs);
      const totalTokens = data.data?.total_tokens ?? 0;

      return {
        provider: this.name,
        model: this.model,
        rawOutput,
        tokens: { prompt: 0, completion: 0, total: totalTokens },
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

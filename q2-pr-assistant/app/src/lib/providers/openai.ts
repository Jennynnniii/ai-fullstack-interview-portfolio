import type { DiffChunk, DiffFile, FaultMode } from "@/lib/types";
import type { LLMProvider, ProviderCallResult } from "./interface";

function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidate = (fenced ? fenced[1] : text).trim();
  return JSON.parse(candidate);
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = "openai" as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config?: { apiKey?: string; baseUrl?: string; model?: string }) {
    this.apiKey = config?.apiKey ?? process.env.LLM_API_KEY ?? "";
    this.baseUrl = (config?.baseUrl ?? process.env.LLM_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");
    this.model = config?.model ?? process.env.LLM_MODEL ?? "gpt-4o-mini";
  }

  private async chatJson(system: string, user: string, signal: AbortSignal): Promise<ProviderCallResult> {
    if (!this.apiKey) {
      throw new Error("未配置 LLM_API_KEY，无法调用 OpenAICompatibleProvider");
    }

    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      signal,
    });

    if (!res.ok) {
      throw new Error(`OpenAI 兼容接口返回 HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { total_tokens?: number };
    };
    const content = payload.choices?.[0]?.message?.content ?? "";
    return {
      raw: extractJson(content),
      tokensEstimated: payload.usage?.total_tokens,
    };
  }

  async generatePrDescription(input: {
    title: string;
    files: DiffFile[];
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult> {
    if (input.faultMode === "error") throw new Error("模拟 AI 服务故障");
    if (input.faultMode === "malformed") return { raw: { invalid: true } };

    const digest = input.files
      .map((f) => `- ${f.path} (${f.riskTier}, +${f.addedLines.length} lines)`)
      .join("\n");

    return this.chatJson(
      "你是资深研发工程师。严格输出 JSON：{summary, changes:[{file,description}], risks:[string], testPlan:[string]}。",
      `PR 标题：${input.title}\n改动文件：\n${digest}`,
      input.signal
    );
  }

  async reviewDiffChunk(input: {
    title: string;
    chunk: DiffChunk;
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult> {
    if (input.faultMode === "error") throw new Error("模拟 AI 服务故障");
    if (input.faultMode === "malformed") return { raw: { comments: "not-an-array" } };

    const diffText = input.chunk.files
      .map((f) => `### ${f.path}\n${f.addedLines.map((l) => `+${l.lineNumber}: ${l.content}`).join("\n")}`)
      .join("\n\n");

    return this.chatJson(
      "你是代码审查助手。仅提质量/可维护性/性能/测试/可靠性建议，不做阻断判决。严格输出 JSON：{comments:[{file,line,severity,category,title,body,suggestion?}]}。",
      `PR 标题：${input.title}\n${diffText}`,
      input.signal
    );
  }
}

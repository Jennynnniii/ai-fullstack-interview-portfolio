import fs from "fs";
import path from "path";
import type { GenerateInput, GenerateOutput, LLMProvider } from "./interface";
import { RawLLMAnswerSchema } from "../core/types";

function loadPromptTemplate(): string {
  try {
    const p = path.resolve(
      process.cwd(),
      "prompts",
      "answer-with-citations.md"
    );
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, "utf-8").replace(/^---[\s\S]*?---\s*/, "").trim();
    }
  } catch {
    // 回退默认系统提示词
  }
  return (
    "你是企业客服知识库问答助手。仅依据提供的片段回答，输出合法 JSON：" +
    '{"answerable":boolean,"refusalReason":string,"answer":string,"citations":[{"chunkId":string,"quote":string}]}。' +
    "citations[].quote 必须是对应片段内容中的逐字连续原文子串；若片段不足以回答，answerable 设为 false。"
  );
}

export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = "openai" as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(config?: {
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  }) {
    this.apiKey = config?.apiKey ?? process.env.LLM_API_KEY ?? "";
    this.baseUrl = (
      config?.baseUrl ??
      process.env.LLM_BASE_URL ??
      "https://api.openai.com/v1"
    ).replace(/\/$/, "");
    this.model = config?.model ?? process.env.LLM_MODEL ?? "gpt-4o-mini";
  }

  async generate(input: GenerateInput): Promise<GenerateOutput> {
    if (!this.apiKey) {
      throw new Error("未配置 LLM_API_KEY，无法调用 OpenAICompatibleProvider");
    }

    const context = input.retrievedChunks
      .map(
        (c, i) =>
          `[${i + 1}] chunkId=${c.chunkId}\n标题: ${c.title} (${c.version}) - ${c.heading}\n内容: ${c.content}`
      )
      .join("\n\n---\n\n");

    const systemPrompt = loadPromptTemplate();

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);

    try {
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
            {
              role: "user",
              content: `<retrieved_chunks>\n${context}\n</retrieved_chunks>\n\n问题：${input.query}`,
            },
          ],
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(`OpenAI API HTTP ${res.status}: ${text.slice(0, 200)}`);
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content ?? "{}";
      const parsed = RawLLMAnswerSchema.parse(JSON.parse(content));

      return {
        raw: parsed,
        model: data?.model ?? this.model,
        promptTokens: data?.usage?.prompt_tokens ?? 0,
        completionTokens: data?.usage?.completion_tokens ?? 0,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

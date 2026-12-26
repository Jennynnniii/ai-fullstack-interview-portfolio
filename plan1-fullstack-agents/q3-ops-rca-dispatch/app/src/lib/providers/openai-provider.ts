import { createOpenAI } from "@ai-sdk/openai";
import { generateObject } from "ai";
import { RcaRawOutputSchema } from "../core/schemas";
import {
  applyFaultInjection,
  formatLogsForPrompt,
  type LLMProvider,
  type RcaProviderInput,
  type RcaProviderResult,
} from "./types";

const SYSTEM_PROMPT = `你是资深 SRE 根因分析助手。请严格基于输入的降噪日志窗口给出根因假设。
硬性约束：
1. 每条根因假设的 evidence_log_ids 只能引用输入日志窗口中真实存在的 log_id，严禁编造。
2. 若日志信息不足以支撑判断，必须将 overall_status 设为 "insufficient_evidence"，confidence 设为 "low"，evidence_log_ids 置空。
3. 禁止在证据薄弱时输出 "high" 置信度。`;

export class OpenAICompatibleProvider implements LLMProvider {
  readonly name = "openai" as const;
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseURL: string;

  constructor(options?: { apiKey?: string; baseURL?: string; model?: string }) {
    this.apiKey = options?.apiKey ?? process.env.LLM_API_KEY ?? "";
    this.baseURL =
      options?.baseURL ?? process.env.LLM_BASE_URL ?? "https://api.openai.com/v1";
    this.model = options?.model ?? process.env.LLM_MODEL ?? "gpt-4o-mini";
  }

  async analyzeRca(input: RcaProviderInput): Promise<RcaProviderResult> {
    await applyFaultInjection(input);

    if (!this.apiKey) {
      throw new Error("未配置 LLM_API_KEY，请检查 app/.env.local 或切换 AI_PROVIDER=mock");
    }

    const client = createOpenAI({
      apiKey: this.apiKey,
      baseURL: this.baseURL,
    });

    const userPrompt = [
      `告警服务：${input.service}（环境：${input.env}，类型：${input.alertType}）`,
      `告警标题：${input.incidentTitle}`,
      input.incidentSummary ? `告警摘要：${input.incidentSummary}` : "",
      "",
      "降噪日志窗口（每行格式：log_id | timestamp | level | service | message）：",
      formatLogsForPrompt(input.denoisedLogs) || "（空）",
    ]
      .filter(Boolean)
      .join("\n");

    const { object, usage } = await generateObject({
      model: client(this.model),
      schema: RcaRawOutputSchema,
      system: SYSTEM_PROMPT,
      prompt: userPrompt,
      temperature: 0.1,
    });

    return {
      raw: object,
      provider: this.name,
      model: this.model,
      input_tokens: usage.promptTokens ?? 0,
      output_tokens: usage.completionTokens ?? 0,
    };
  }
}

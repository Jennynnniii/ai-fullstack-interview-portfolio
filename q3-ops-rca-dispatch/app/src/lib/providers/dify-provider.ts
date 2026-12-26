import { RcaRawOutputSchema } from "../core/schemas";
import {
  applyFaultInjection,
  formatLogsForPrompt,
  type LLMProvider,
  type RcaProviderInput,
  type RcaProviderResult,
} from "./types";

interface DifyWorkflowResponse {
  data?: {
    outputs?: {
      rca_json?: string;
    };
  };
}

/**
 * DifyProvider：调用 Dify Cloud 发布的异步根因分析 Workflow（dify/rca-workflow.yml）。
 * 返回的 JSON 仍会在 app/ 中重新经过 Zod Schema 校验与证据白名单校验器 [G]。
 */
export class DifyProvider implements LLMProvider {
  readonly name = "dify" as const;
  readonly model = "dify-workflow-rca";
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(options?: { baseUrl?: string; apiKey?: string }) {
    this.baseUrl = (
      options?.baseUrl ??
      process.env.DIFY_BASE_URL ??
      "https://api.dify.ai/v1"
    ).replace(/\/+$/, "");
    this.apiKey = options?.apiKey ?? process.env.DIFY_API_KEY_RCA ?? "";
  }

  async analyzeRca(input: RcaProviderInput): Promise<RcaProviderResult> {
    await applyFaultInjection(input);

    if (!this.apiKey) {
      throw new Error("未配置 DIFY_API_KEY_RCA，请参考 dify/README.md 导入并发布 Workflow");
    }

    const res = await fetch(`${this.baseUrl}/workflows/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        inputs: {
          alert_context: `${input.service} (${input.env}) [${input.alertType}]: ${input.incidentTitle}\n${input.incidentSummary}`,
          denoised_logs_text: formatLogsForPrompt(input.denoisedLogs),
        },
        response_mode: "blocking",
        user: "ops-rca-dispatch-app",
      }),
    });

    if (!res.ok) {
      throw new Error(`Dify Workflow 调用失败: HTTP ${res.status}`);
    }

    const body = (await res.json()) as DifyWorkflowResponse;
    const rawText = body.data?.outputs?.rca_json;
    if (!rawText) {
      throw new Error("Dify Workflow 返回缺少 outputs.rca_json 字段");
    }

    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsed = RcaRawOutputSchema.parse(JSON.parse(cleaned));

    return {
      raw: parsed,
      provider: this.name,
      model: this.model,
      input_tokens: 0,
      output_tokens: 0,
    };
  }
}

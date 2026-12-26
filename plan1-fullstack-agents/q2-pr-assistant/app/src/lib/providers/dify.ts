import type { DiffChunk, DiffFile, FaultMode } from "@/lib/types";
import type { LLMProvider, ProviderCallResult } from "./interface";

/**
 * DifyProvider：对接 Dify Cloud 发布的 Workflow API。
 * 所有返回结果回到 app 后仍会经过 Zod Schema 守卫与超时 fail-open。
 */
export class DifyProvider implements LLMProvider {
  readonly name = "dify" as const;
  readonly model = "dify-workflow";
  private readonly baseUrl: string;
  private readonly prDescKey: string;
  private readonly aiReviewKey: string;

  constructor(config?: { baseUrl?: string; prDescKey?: string; aiReviewKey?: string }) {
    this.baseUrl = (config?.baseUrl ?? process.env.DIFY_BASE_URL ?? "https://api.dify.ai/v1").replace(/\/$/, "");
    this.prDescKey = config?.prDescKey ?? process.env.DIFY_API_KEY_PR_DESC ?? "";
    this.aiReviewKey = config?.aiReviewKey ?? process.env.DIFY_API_KEY_AI_REVIEW ?? "";
  }

  private async runWorkflow(apiKey: string, inputs: Record<string, string>, signal: AbortSignal): Promise<ProviderCallResult> {
    if (!apiKey) {
      throw new Error("未配置 Dify Workflow API Key（DIFY_API_KEY_PR_DESC / DIFY_API_KEY_AI_REVIEW）");
    }

    const res = await fetch(`${this.baseUrl}/workflows/run`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        inputs,
        response_mode: "blocking",
        user: "q2-pr-assistant",
      }),
      signal,
    });

    if (!res.ok) {
      throw new Error(`Dify Workflow 返回 HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      data?: {
        outputs?: { result?: string | unknown };
        total_tokens?: number;
      };
    };
    const rawOutput = payload.data?.outputs?.result;
    const parsed = typeof rawOutput === "string" ? JSON.parse(rawOutput) : rawOutput;

    return {
      raw: parsed,
      tokensEstimated: payload.data?.total_tokens,
    };
  }

  async generatePrDescription(input: {
    title: string;
    files: DiffFile[];
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult> {
    if (input.faultMode === "error") throw new Error("模拟 Dify 服务故障");
    if (input.faultMode === "malformed") return { raw: { broken: true } };

    const fileSummary = input.files
      .map((f) => `${f.path} (${f.riskTier}, +${f.addedLines.length})`)
      .join("\n");

    return this.runWorkflow(
      this.prDescKey,
      { pr_title: input.title, file_summary: fileSummary },
      input.signal
    );
  }

  async reviewDiffChunk(input: {
    title: string;
    chunk: DiffChunk;
    faultMode: FaultMode;
    signal: AbortSignal;
  }): Promise<ProviderCallResult> {
    if (input.faultMode === "error") throw new Error("模拟 Dify 服务故障");
    if (input.faultMode === "malformed") return { raw: { comments: null } };

    const diffChunk = input.chunk.files
      .map((f) => `File: ${f.path}\n${f.addedLines.map((l) => `+${l.lineNumber}: ${l.content}`).join("\n")}`)
      .join("\n\n");

    return this.runWorkflow(
      this.aiReviewKey,
      { pr_title: input.title, diff_chunk: diffChunk },
      input.signal
    );
  }
}

import type { FaultMode, LogEntry, ProviderName, RcaRawOutput } from "../core/schemas";

export interface RcaProviderInput {
  incidentTitle: string;
  incidentSummary: string;
  service: string;
  alertType: string;
  env: string;
  denoisedLogs: LogEntry[];
  faultMode: FaultMode;
  /** 仅测试/对抗评测使用：让 Mock 跳过等待以加速单测 */
  skipSlowDelay?: boolean;
  /** 自定义慢速延迟毫秒数，默认 10000ms */
  slowDelayMs?: number;
}

export interface RcaProviderResult {
  raw: RcaRawOutput;
  provider: ProviderName;
  model: string;
  input_tokens: number;
  output_tokens: number;
}

export interface LLMProvider {
  readonly name: ProviderName;
  readonly model: string;
  analyzeRca(input: RcaProviderInput): Promise<RcaProviderResult>;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function applyFaultInjection(input: RcaProviderInput): Promise<void> {
  if (input.faultMode === "down") {
    throw new Error("AI Provider 模拟宕机（HTTP 503 Service Unavailable）");
  }
  if (input.faultMode === "slow_10s" && !input.skipSlowDelay) {
    await sleep(input.slowDelayMs ?? 10_000);
  }
}

export function formatLogsForPrompt(logs: LogEntry[]): string {
  return logs
    .map(
      (l) =>
        `${l.log_id} | ${l.timestamp} | ${l.level} | ${l.service} | ${l.message}`,
    )
    .join("\n");
}

import type { z } from "zod";

export type GuardResult<T> =
  | { ok: true; data: T; durationMs: number; tokensEstimated?: number }
  | {
      ok: false;
      reason: string;
      status: "degraded" | "failed_open";
      durationMs: number;
      guardIntercepted: boolean;
    };

export async function runWithTimeoutAndSchema<T>(params: {
  timeoutMs: number;
  schema: z.ZodSchema<T>;
  operation: (signal: AbortSignal) => Promise<{ raw: unknown; tokensEstimated?: number }>;
}): Promise<GuardResult<T>> {
  const start = Date.now();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error(`AI 节点超时（超过 ${params.timeoutMs}ms）`));
      }, params.timeoutMs);
    });

    const { raw, tokensEstimated } = await Promise.race([
      params.operation(controller.signal),
      timeoutPromise,
    ]);

    const parsed = params.schema.safeParse(raw);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return {
        ok: false,
        status: "degraded",
        guardIntercepted: true,
        durationMs: Date.now() - start,
        reason: `Zod Schema 校验失败（${issue?.path.join(".") || "root"}: ${issue?.message ?? "格式错误"}），已 fail-open 放行`,
      };
    }

    return {
      ok: true,
      data: parsed.data,
      durationMs: Date.now() - start,
      tokensEstimated,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isTimeout = message.includes("超时") || controller.signal.aborted;
    return {
      ok: false,
      status: isTimeout ? "failed_open" : "failed_open",
      guardIntercepted: true,
      durationMs: Date.now() - start,
      reason: `${message}，已 fail-open 放行`,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

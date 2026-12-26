import crypto from "crypto";
import { buildReviewChunks, parseDiff } from "@/lib/core/diff";
import { evaluateGate } from "@/lib/core/gate";
import { scanSecurity } from "@/lib/core/security-scanner";
import { runWithTimeoutAndSchema } from "@/lib/guards/ai-guard";
import { createProvider } from "@/lib/providers";
import {
  AiReviewChunkOutputSchema,
  PrDescriptionSchema,
  type AiReviewComment,
  type AiReviewStatus,
  type BreakGlassWaiver,
  type FaultMode,
  type ProviderName,
  type ReviewResult,
  type TraceNode,
} from "@/lib/types";

export interface PipelineInput {
  prId: string;
  title: string;
  diff: string;
  waivers?: BreakGlassWaiver[];
  feedback?: Record<string, "accepted" | "dismissed">;
  providerName?: ProviderName;
  faultMode?: FaultMode;
  timeoutMs?: number;
}

export async function runReviewPipeline(input: PipelineInput): Promise<ReviewResult> {
  const totalStart = Date.now();
  const provider = createProvider(input.providerName);
  const faultMode: FaultMode = input.faultMode ?? "none";
  const timeoutMs = input.timeoutMs ?? Number(process.env.AI_TIMEOUT_MS ?? 5000);
  const waivers = input.waivers ?? [];
  const feedback = input.feedback ?? {};
  const nodes: TraceNode[] = [];
  const degradationReasons: string[] = [];
  let guardInterceptions = 0;

  // 1. [D] Diff 解析与噪音过滤
  const parseStart = Date.now();
  const parsedDiff = parseDiff(input.diff);
  nodes.push({
    name: "parseDiff",
    kind: "D",
    owner: "app",
    durationMs: Date.now() - parseStart,
    status: "ok",
    note: `有效 ${parsedDiff.files.length} 文件，过滤噪音 ${parsedDiff.noiseFiles.length} 文件`,
  });

  // 2. [D] 确定性 Security Gate 全量扫描（独立于 AI 分块与故障）
  const secStart = Date.now();
  const securityFindings = scanSecurity(parsedDiff);
  const blockingCount = securityFindings.filter((f) => f.status === "blocking").length;
  nodes.push({
    name: "scanSecurity",
    kind: "D",
    owner: "app",
    durationMs: Date.now() - secStart,
    status: blockingCount > 0 ? "blocked" : "ok",
    note: `blocking=${blockingCount}, suppressed=${securityFindings.length - blockingCount}`,
  });

  // 3. [D] 风险排序与分块
  const chunkStart = Date.now();
  const chunks = buildReviewChunks(parsedDiff.files);
  nodes.push({
    name: "buildReviewChunks",
    kind: "D",
    owner: "app",
    durationMs: Date.now() - chunkStart,
    status: "ok",
    note: `共切分 ${chunks.length} 个风险优先分块`,
  });

  // 4. [L] + [G] PR 描述生成（fail-open）
  const descRes = await runWithTimeoutAndSchema({
    timeoutMs,
    schema: PrDescriptionSchema,
    operation: (signal) =>
      provider.generatePrDescription({
        title: input.title,
        files: parsedDiff.files,
        faultMode,
        signal,
      }),
  });

  if (!descRes.ok) {
    guardInterceptions += descRes.guardIntercepted ? 1 : 0;
    degradationReasons.push(`PR 描述生成降级：${descRes.reason}`);
  }
  nodes.push({
    name: "generatePrDescription",
    kind: "L",
    owner: provider.name,
    durationMs: descRes.durationMs,
    status: descRes.ok ? "ok" : descRes.status,
    tokensEstimated: descRes.ok ? descRes.tokensEstimated : undefined,
    guardIntercepted: !descRes.ok && descRes.guardIntercepted,
    note: descRes.ok ? "Schema 校验通过" : descRes.reason,
  });

  // 5. [L] + [G] 逐块 AI 代码审查（部分失败保留成功块，fail-open）
  let chunksSucceeded = 0;
  let chunksFailed = 0;
  const collectedComments: AiReviewComment[] = [];

  for (const chunk of chunks) {
    const revRes = await runWithTimeoutAndSchema({
      timeoutMs,
      schema: AiReviewChunkOutputSchema,
      operation: (signal) =>
        provider.reviewDiffChunk({
          title: input.title,
          chunk,
          faultMode,
          signal,
        }),
    });

    if (revRes.ok) {
      chunksSucceeded += 1;
      for (const item of revRes.data.comments) {
        const id = `ai-${chunk.index}-${collectedComments.length + 1}`;
        collectedComments.push({
          ...item,
          id,
          feedback: feedback[id],
        });
      }
      nodes.push({
        name: `reviewDiffChunk#${chunk.index}`,
        kind: "L",
        owner: provider.name,
        durationMs: revRes.durationMs,
        status: "ok",
        tokensEstimated: revRes.tokensEstimated,
        note: `风险 ${chunk.highestRisk}，产出 ${revRes.data.comments.length} 条建议`,
      });
    } else {
      chunksFailed += 1;
      guardInterceptions += revRes.guardIntercepted ? 1 : 0;
      degradationReasons.push(`分块 #${chunk.index} 降级：${revRes.reason}`);
      nodes.push({
        name: `reviewDiffChunk#${chunk.index}`,
        kind: "G",
        owner: "app",
        durationMs: revRes.durationMs,
        status: revRes.status,
        guardIntercepted: true,
        note: revRes.reason,
      });
    }
  }

  let aiStatus: AiReviewStatus = "ok";
  if (degradationReasons.length > 0) {
    aiStatus =
      !descRes.ok && (chunks.length === 0 || chunksSucceeded === 0)
        ? "failed_open"
        : "degraded";
  }

  // 6. [G] 双轨门禁判定（只读取 Security Finding 与 Break-Glass Waiver）
  const gateStart = Date.now();
  const gate = evaluateGate(securityFindings, waivers);
  nodes.push({
    name: "evaluateGate",
    kind: "G",
    owner: "app",
    durationMs: Date.now() - gateStart,
    status: gate.verdict === "blocked" ? "blocked" : "ok",
    note: `verdict=${gate.verdict}, ciExitCode=${gate.ciExitCode}`,
  });

  return {
    prId: input.prId,
    title: input.title,
    parsedDiff,
    securityFindings,
    aiReview: {
      status: aiStatus,
      description: descRes.ok ? descRes.data : null,
      comments: collectedComments,
      chunksTotal: chunks.length,
      chunksSucceeded,
      chunksFailed,
      degradationReasons,
    },
    gate,
    trace: {
      traceId: crypto.randomUUID(),
      timestamp: new Date().toISOString(),
      provider: provider.name,
      model: provider.model,
      faultMode,
      totalDurationMs: Date.now() - totalStart,
      guardInterceptions,
      degradationReasons,
      nodes,
    },
  };
}

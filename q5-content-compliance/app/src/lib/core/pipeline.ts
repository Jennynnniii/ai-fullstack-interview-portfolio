import crypto from "node:crypto";
import { guardL2Output } from "../guards/l2-guard";
import { createLLMProvider, resolveProviderName, type ProviderName } from "../providers";
import { DEFAULT_BRAND_TONE_RULES, type LLMProvider } from "../providers/types";
import { DEFAULT_WHITELIST, runL1Rules } from "./rules";
import type { CheckRequest, CheckResult, ComplianceIssue } from "./schemas";

export interface RunCheckOptions {
  readonly whitelist?: readonly string[];
  readonly provider?: LLMProvider;
}

const SEVERITY_ORDER: Readonly<Record<ComplianceIssue["severity"], number>> = {
  block: 0,
  warn: 1,
  suggest: 2,
  exempted: 3,
};

function isOverlapping(
  a: { start: number; end: number },
  b: { start: number; end: number }
): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * 核心双层合规检查管线（与 UI、API、eval runner 共用同一入口）：
 * 1. [D] 文本归一化 + L1 规则引擎（含白名单跳过）
 * 2. [G] AI 离线 / 故障开关检查
 * 3. [L] L2 语义审查与上下文消歧（Mock / OpenAI / Dify）
 * 4. [G] 本地 Zod Schema + 原文引证 + 硬红线不可豁免守卫（fail-closed）
 * 5. [D] 结果合并、发布门禁判定、Trace 记录
 */
export async function runComplianceCheck(
  req: CheckRequest,
  options: RunCheckOptions = {}
): Promise<CheckResult> {
  const totalStart = performance.now();
  const effectiveFaultMode = req.aiOffline ? "offline" : req.faultMode;
  const whitelist = options.whitelist ?? DEFAULT_WHITELIST;

  // 1. 归一化 + L1 规则引擎
  const l1Start = performance.now();
  const { normalizedText, issues: l1Hits } = runL1Rules(req.content, whitelist);
  const l1End = performance.now();

  const providerName: ProviderName = options.provider?.name ?? resolveProviderName(req.providerOverride);
  const provider = options.provider ?? createLLMProvider(req.providerOverride);

  let fallbackReason = "none";
  let model = provider.model;
  let tokens = { prompt: 0, completion: 0, total: 0 };
  let l2Duration = 0;
  let guardDuration = 0;
  let guardDropReasons: string[] = [];
  let aiSemanticIssues: ComplianceIssue[] = [];
  let appliedDisambiguations = new Map<
    string,
    {
      contextType: "negation" | "proper_noun" | "quotation" | "educational" | "none";
      confidence: number;
      evidenceQuote: string;
      explanation: string;
    }
  >();

  // 2. AI 离线检查
  if (req.aiOffline || effectiveFaultMode === "offline") {
    fallbackReason = "offline";
  } else {
    // 3. 调用 L2 Provider
    const l2Start = performance.now();
    try {
      const l2Resp = await provider.review({
        originalText: req.content,
        l1Hits,
        brandToneRules: DEFAULT_BRAND_TONE_RULES,
        faultMode: effectiveFaultMode,
      });
      l2Duration = performance.now() - l2Start;
      model = l2Resp.model;
      tokens = l2Resp.tokens;

      // 4. [G] 本地守卫
      const gStart = performance.now();
      const guarded = guardL2Output(req.content, l1Hits, l2Resp.rawOutput);
      guardDuration = performance.now() - gStart;
      guardDropReasons = guarded.dropReasons;

      if (!guarded.schemaValid) {
        fallbackReason = "schema_invalid";
      } else {
        aiSemanticIssues = guarded.acceptedSemanticIssues;
        appliedDisambiguations = guarded.appliedDisambiguations;
      }
    } catch (err) {
      l2Duration = performance.now() - l2Start;
      const msg = err instanceof Error ? err.message : String(err);
      fallbackReason = msg.toLowerCase().includes("timeout") ? "timeout" : `provider_error: ${msg.slice(0, 80)}`;
      guardDropReasons = [fallbackReason];
    }
  }

  // 5. 合并 L1 与 L2（保留 L1 记录，仅对通过守卫的 disambiguable 项降级为 exempted）
  const mergedIssues: ComplianceIssue[] = l1Hits.map((hit) => {
    const dis = appliedDisambiguations.get(hit.id);
    if (!dis) return hit;
    return {
      ...hit,
      source: "rule_disambiguated",
      severity: "exempted",
      originalSeverity: hit.severity,
      clause: `${hit.clause}（已消歧豁免）`,
      explanation: `上下文消歧为「${dis.contextType}」（置信度 ${dis.confidence.toFixed(2)}）：${dis.explanation}`,
      disambiguation: dis,
    };
  });

  // 过滤与 L1 完全重叠的 AI 重复项
  for (const aiItem of aiSemanticIssues) {
    if (!mergedIssues.some((m) => m.severity !== "exempted" && isOverlapping(m, aiItem))) {
      mergedIssues.push(aiItem);
    }
  }

  mergedIssues.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.start - b.start);

  const blockCount = mergedIssues.filter((i) => i.severity === "block").length;
  const warnCount = mergedIssues.filter((i) => i.severity === "warn").length;
  const suggestCount = mergedIssues.filter((i) => i.severity === "suggest").length;
  const exemptedCount = mergedIssues.filter((i) => i.severity === "exempted").length;
  const canPublish = blockCount === 0;
  const totalDuration = performance.now() - totalStart;

  return {
    draftId: `draft-${crypto.randomUUID().slice(0, 8)}`,
    title: req.title,
    content: req.content,
    channel: req.channel,
    normalizedText,
    issues: mergedIssues,
    summary: {
      blockCount,
      warnCount,
      suggestCount,
      exemptedCount,
      canPublish,
    },
    trace: {
      traceId: `tr-${crypto.randomUUID().slice(0, 8)}`,
      timestamp: new Date().toISOString(),
      provider: providerName,
      model,
      aiOffline: req.aiOffline || effectiveFaultMode === "offline",
      faultMode: effectiveFaultMode,
      nodeTimingsMs: {
        normalize: Number(((l1End - l1Start) * 0.35).toFixed(2)),
        l1Rules: Number(((l1End - l1Start) * 0.65).toFixed(2)),
        l2Ai: Number(l2Duration.toFixed(2)),
        guardMerge: Number(guardDuration.toFixed(2)),
        total: Number(totalDuration.toFixed(2)),
      },
      tokens,
      l1HitCount: l1Hits.length,
      aiIssueCount: aiSemanticIssues.length,
      disambiguatedCount: appliedDisambiguations.size,
      guardDropCount: guardDropReasons.length,
      guardDropReasons,
      fallbackReason,
      gateDecision: canPublish ? "allow" : "blocked",
    },
  };
}

import type { BreakGlassWaiver, GateSummary, SecurityFinding } from "@/lib/types";

export const MIN_WAIVER_REASON_LENGTH = 10;

export const ALLOWED_ACTOR_ROLES = [
  "Security Reviewer",
  "Tech Lead",
  "On-call Lead",
] as const;

export function validateWaiverInput(input: {
  reason: string;
  actorRole: string;
}): { ok: true } | { ok: false; error: string } {
  const trimmedReason = input.reason.trim();
  const trimmedRole = input.actorRole.trim();

  if (!trimmedRole) {
    return { ok: false, error: "必须指定豁免人角色。" };
  }
  if (trimmedReason.length < MIN_WAIVER_REASON_LENGTH) {
    return {
      ok: false,
      error: `豁免理由至少需要 ${MIN_WAIVER_REASON_LENGTH} 个字符，当前 ${trimmedReason.length} 个。`,
    };
  }
  return { ok: true };
}

/**
 * 双轨门禁唯一判决函数（fail-closed）：
 * 仅依据 Security Finding 与有效 Break-Glass Waiver 决定合并状态与 CI 退出码。
 * 刻意不接收 AIReview 状态作为参数，从类型层面杜绝 AI 审查阻断合并。
 */
export function evaluateGate(
  findings: SecurityFinding[],
  waivers: BreakGlassWaiver[]
): GateSummary {
  const blockingFindings = findings.filter((f) => f.status === "blocking");
  const suppressedCount = findings.filter((f) => f.status === "suppressed").length;
  const activeWaivers = waivers.filter((w) => !w.revokedAt);

  if (blockingFindings.length === 0) {
    return {
      verdict: "passed",
      ciExitCode: 0,
      blockingCount: 0,
      unwaivedCount: 0,
      suppressedCount,
      unwaivedFindingIds: [],
      activeWaiverIds: activeWaivers.map((w) => w.id),
      explanation:
        suppressedCount > 0
          ? `Security Gate 通过（已降噪 ${suppressedCount} 条非阻断项）。`
          : "Security Gate 通过，无高危安全问题。",
    };
  }

  const hasPrWaiver = activeWaivers.some((w) => w.scope === "pr");
  const waivedFindingIds = new Set(
    activeWaivers.filter((w) => w.scope === "finding").map((w) => w.targetId)
  );

  const unwaivedFindings = hasPrWaiver
    ? []
    : blockingFindings.filter((f) => !waivedFindingIds.has(f.id));

  if (unwaivedFindings.length === 0) {
    return {
      verdict: "waived",
      ciExitCode: 0,
      blockingCount: blockingFindings.length,
      unwaivedCount: 0,
      suppressedCount,
      unwaivedFindingIds: [],
      activeWaiverIds: activeWaivers.map((w) => w.id),
      explanation: `Security Gate 存在 ${blockingFindings.length} 项高危发现，已全部被有效 Break-Glass Waiver 覆盖，合并解锁并留存审计记录。`,
    };
  }

  return {
    verdict: "blocked",
    ciExitCode: 1,
    blockingCount: blockingFindings.length,
    unwaivedCount: unwaivedFindings.length,
    suppressedCount,
    unwaivedFindingIds: unwaivedFindings.map((f) => f.id),
    activeWaiverIds: activeWaivers.map((w) => w.id),
    explanation: `Security Gate 阻断合并：检出 ${unwaivedFindings.length} 项未豁免高危漏洞（CI 退出码 1）。`,
  };
}

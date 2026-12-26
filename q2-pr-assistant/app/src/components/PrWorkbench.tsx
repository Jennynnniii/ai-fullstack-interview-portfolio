"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDiff,
  GitMerge,
  Lock,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  X,
} from "lucide-react";
import type {
  FaultMode,
  PrDescription,
  ProviderName,
  PullRequestRecord,
  RuntimeStore,
  SecurityFinding,
  WaiverScope,
} from "@/lib/types";

const FAULT_OPTIONS: Array<{ value: FaultMode; label: string }> = [
  { value: "none", label: "正常" },
  { value: "timeout", label: "模拟 AI 超时" },
  { value: "error", label: "模拟 AI 宕机" },
  { value: "malformed", label: "模拟畸形 JSON" },
];

const ACTOR_ROLES = ["Tech Lead", "Security Reviewer", "On-call Lead"];

function descriptionToMarkdown(title: string, desc: PrDescription): string {
  const lines: string[] = [
    `## ${title}`,
    "",
    `### 背景`,
    desc.summary,
    "",
    `### 改动文件`,
    ...desc.changes.map((c) => `- \`${c.file}\`: ${c.description}`),
    "",
    `### 硬约束影响`,
    ...desc.risks.map((r) => `- ${r}`),
    "",
    `### 测试与评测建议`,
    ...desc.testPlan.map((t) => `- [ ] ${t}`),
  ];
  return lines.join("\n");
}

interface ChatTurn {
  id: string;
  prId: string;
  userLabel: string;
  timestamp: string;
}

export function PrWorkbench() {
  const [store, setStore] = useState<RuntimeStore | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState<string>("");
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [faultMode, setFaultMode] = useState<FaultMode>("none");
  const [providerName, setProviderName] = useState<ProviderName>("mock");
  const [debugOpen, setDebugOpen] = useState<boolean>(false);
  const [busy, setBusy] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedDiffs, setExpandedDiffs] = useState<Record<string, boolean>>({});
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [waiverModal, setWaiverModal] = useState<{
    prId: string;
    scope: WaiverScope;
    targetId: string;
    label: string;
  } | null>(null);
  const [waiverReason, setWaiverReason] = useState("");
  const [waiverRole, setWaiverRole] = useState(ACTOR_ROLES[0]);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const fetchStore = async () => {
    const res = await fetch("/api/prs", { cache: "no-store" });
    const data = (await res.json()) as RuntimeStore;
    setStore(data);
    return data;
  };

  useEffect(() => {
    void fetchStore();
  }, []);

  useEffect(() => {
    if (turns.length > 0) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [turns.length]);

  const prMap = useMemo(() => {
    const map = new Map<string, PullRequestRecord>();
    for (const pr of store?.prs ?? []) {
      map.set(pr.id, pr);
    }
    return map;
  }, [store]);

  const postAction = async (url: string, body?: object): Promise<RuntimeStore | null> => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg((data as { error?: string }).error ?? "操作失败");
        return null;
      }
      const next = data as RuntimeStore;
      setStore(next);
      return next;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "网络请求失败");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const triggerReview = async (params: {
    prId: string;
    userLabel: string;
    customDiff?: string;
    customTitle?: string;
    overrideFault?: FaultMode;
  }) => {
    const activeFault = params.overrideFault ?? faultMode;
    const nextStore = await postAction("/api/prs/review", {
      prId: params.prId,
      customDiff: params.customDiff,
      customTitle: params.customTitle,
      providerName,
      faultMode: activeFault,
    });
    if (!nextStore) return;
    const turnId = `${params.prId}-${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        prId: params.prId,
        userLabel: params.userLabel,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ]);
    setExpandedDiffs((prev) => ({ ...prev, [turnId]: true }));
  };

  const handleSend = async () => {
    const text = draft.trim();
    if (!store) return;

    if (selectedPresetId) {
      const pr = prMap.get(selectedPresetId);
      if (pr) {
        setDraft("");
        setSelectedPresetId("");
        await triggerReview({
          prId: pr.id,
          userLabel: pr.title,
          overrideFault: pr.id === "pr-105-ai-fault" && faultMode === "none" ? "timeout" : undefined,
        });
      }
      return;
    }

    if (!text) return;
    const isDiff = text.includes("diff --git") || text.includes("+++ b/") || text.includes("@@");
    const targetPr = store.prs[0];
    setDraft("");
    await triggerReview({
      prId: targetPr.id,
      userLabel: isDiff ? `粘贴 Diff 审查（${text.split("\n").length} 行）` : text.slice(0, 60),
      customDiff: isDiff ? text : undefined,
      customTitle: isDiff ? "自定义 Diff 审查" : text.slice(0, 60),
    });
  };

  const handleCopyMarkdown = async (turnId: string, title: string, desc: PrDescription) => {
    try {
      await navigator.clipboard.writeText(descriptionToMarkdown(title, desc));
      setCopiedId(turnId);
      setTimeout(() => setCopiedId((prev) => (prev === turnId ? null : prev)), 2000);
    } catch {
      setErrorMsg("浏览器未允许写入剪贴板，请手动复制。");
    }
  };

  const submitWaiver = async () => {
    if (!waiverModal) return;
    const next = await postAction("/api/prs/waiver", {
      prId: waiverModal.prId,
      scope: waiverModal.scope,
      targetId: waiverModal.targetId,
      reason: waiverReason,
      actorRole: waiverRole,
    });
    if (next) {
      setWaiverModal(null);
      setWaiverReason("");
    }
  };

  const starterCards = (store?.prs ?? []).slice(0, 4);

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] text-[#374151]">
      {/* 极简顶栏 */}
      <header className="fixed inset-x-0 top-0 z-30 border-b border-[#e5e7eb] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[960px] items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold text-[#111827]">PR 智能审查助手</span>
            {faultMode !== "none" && (
              <span className="rounded-full border border-[#fde68a] bg-[#fffbeb] px-2 py-0.5 text-[11px] font-medium text-[#b45309]">
                故障演练：{FAULT_OPTIONS.find((f) => f.value === faultMode)?.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setErrorMsg(null);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[#374151] transition-colors hover:bg-[#f2f3f5]"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              新对话
            </button>
            <Link
              href="/eval"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[#374151] transition-colors hover:bg-[#f2f3f5]"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              评测报告
            </Link>
            <button
              type="button"
              onClick={() => setDebugOpen((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 transition-colors ${
                debugOpen
                  ? "bg-[#e6f4f3] font-medium text-[#006665]"
                  : "text-[#374151] hover:bg-[#f2f3f5]"
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              调试
            </button>
          </div>
        </div>

        {/* 调试折叠面板（收纳模拟 AI 故障、Provider 切换与重置状态） */}
        {debugOpen && (
          <div className="border-t border-[#e5e7eb] bg-[#fafafa]">
            <div className="mx-auto flex max-w-[960px] flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-[#6b7280]">模拟 AI 故障：</span>
                {FAULT_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFaultMode(opt.value)}
                    className={`rounded-md border px-2.5 py-1 transition-colors ${
                      faultMode === opt.value
                        ? opt.value === "none"
                          ? "border-[#006665] bg-[#e6f4f3] font-medium text-[#006665]"
                          : "border-[#f59e0b] bg-[#fffbeb] font-medium text-[#b45309]"
                        : "border-[#e5e7eb] bg-white text-[#374151] hover:bg-[#f2f3f5]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={providerName}
                  onChange={(e) => setProviderName(e.target.value as ProviderName)}
                  aria-label="选择模型 Provider"
                  className="h-7 rounded-md border border-[#d1d5db] bg-white px-2 text-xs text-[#111827]"
                >
                  <option value="mock">MockProvider</option>
                  <option value="openai">OpenAICompatibleProvider</option>
                  <option value="dify">DifyProvider</option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    void postAction("/api/prs/reset").then((res) => {
                      if (res) {
                        setTurns([]);
                        setDebugOpen(false);
                      }
                    });
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[#d1d5db] bg-white px-2.5 text-[#6b7280] hover:border-[#006665] hover:text-[#006665]"
                >
                  <RotateCcw className="h-3 w-3" />
                  重置状态
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* 主体居中聊天流 */}
      <main className="mx-auto w-full max-w-[860px] flex-1 px-4 pb-36 pt-20">
        {errorMsg && (
          <div className="mb-4 flex items-center justify-between rounded-lg border border-[#fecaca] bg-[#fef2f2] px-4 py-2.5 text-xs text-[#dc2626]">
            <span>{errorMsg}</span>
            <button type="button" onClick={() => setErrorMsg(null)} aria-label="关闭提示">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {turns.length === 0 ? (
          <div className="flex flex-col items-center py-12 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e6f4f3] text-[#006665]">
              <Bot className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-semibold text-[#111827]">
              把 PR 或 <code className="rounded bg-[#e6f4f3] px-1.5 py-0.5 font-mono text-[17px] text-[#006665]">git diff</code> 发给我，帮你生成描述并做双轨审查
            </h1>
            <p className="mt-2 max-w-[540px] text-sm text-[#6b7280]">
              <span className="font-medium text-[#dc2626]">Security Gate [Required]</span> 确定性扫描高危漏洞并强阻断；
              <span className="font-medium text-[#006665]">AI Review [Advisory]</span> 永不阻断合并，故障时自动降级放行。
            </p>

            <div className="mt-8 w-full text-left">
              <div className="mb-3 text-xs font-medium text-[#6b7280]">试试审一个 PR</div>
              <div className="grid gap-3 sm:grid-cols-2">
                {starterCards.map((pr) => (
                  <button
                    key={pr.id}
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void triggerReview({
                        prId: pr.id,
                        userLabel: pr.title,
                      })
                    }
                    className="group rounded-xl border border-[#e5e7eb] bg-white p-4 text-left transition-all hover:border-[#006665] hover:shadow-sm disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#006665]">
                        {pr.scenarioTag ?? pr.id}
                      </span>
                      <span className="font-mono text-[11px] text-[#9ca3af] group-hover:text-[#006665]">
                        点击审查 →
                      </span>
                    </div>
                    <div className="mt-1.5 text-sm font-medium text-[#111827]">{pr.title}</div>
                    <p className="mt-1 line-clamp-2 text-xs text-[#6b7280]">{pr.scenarioGoal}</p>
                  </button>
                ))}
              </div>
              {store && store.prs[4] && (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void triggerReview({
                        prId: store.prs[4].id,
                        userLabel: store.prs[4].title,
                        overrideFault: "timeout",
                      })
                    }
                    className="text-xs text-[#6b7280] underline decoration-[#d1d5db] underline-offset-4 hover:text-[#006665]"
                  >
                    或者演练：{store.prs[4].scenarioTag}（模拟 AI 超时降级）
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {turns.map((turn) => {
              const pr = prMap.get(turn.prId);
              if (!pr || !pr.latestReview) return null;

              const review = pr.latestReview;
              const { gate, aiReview, securityFindings, parsedDiff, trace } = review;
              const blockingFindings = securityFindings.filter((f) => f.status === "blocking");
              const suppressedFindings = securityFindings.filter((f) => f.status === "suppressed");
              const activeWaivers = pr.waivers.filter((w) => !w.revokedAt);
              const diffOpen = Boolean(expandedDiffs[turn.id]);
              const traceOpen = Boolean(expandedTraces[turn.id]);

              const hitMap = new Map<string, SecurityFinding[]>();
              for (const f of securityFindings) {
                const k = `${f.file}:${f.line}`;
                hitMap.set(k, [...(hitMap.get(k) ?? []), f]);
              }

              return (
                <article key={turn.id} className="space-y-4">
                  {/* 用户消息气泡 */}
                  <div className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#006665] px-4 py-2.5 text-sm text-white shadow-xs">
                      <div className="font-medium">{turn.userLabel}</div>
                      <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-white/75">
                        <span>{pr.branch}</span>
                        <span>·</span>
                        <span>{turn.timestamp}</span>
                      </div>
                    </div>
                  </div>

                  {/* AI 回复流（内嵌三类结构化卡片） */}
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#b5dedc] bg-[#e6f4f3] text-[#006665]">
                      <Bot className="h-4 w-4" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex items-center justify-between text-xs text-[#6b7280]">
                        <span>已完成双轨门禁审查 · 耗时 {trace.totalDurationMs}ms</span>
                        <span className="font-mono text-[11px]">
                          {trace.provider} · CI 退出码 {gate.ciExitCode}
                        </span>
                      </div>

                      {/* 卡片 1：双轨门禁状态卡 */}
                      <section className="rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                                gate.verdict === "blocked"
                                  ? "border-[#fecaca] bg-[#fef2f2] text-[#dc2626]"
                                  : gate.verdict === "waived"
                                  ? "border-[#b5dedc] bg-[#e6f4f3] text-[#006665]"
                                  : "border-[#bbf7d0] bg-[#f0fdf4] text-[#16a34a]"
                              }`}
                            >
                              {gate.verdict === "blocked" ? (
                                <ShieldAlert className="h-3.5 w-3.5" />
                              ) : gate.verdict === "waived" ? (
                                <ShieldOff className="h-3.5 w-3.5" />
                              ) : (
                                <ShieldCheck className="h-3.5 w-3.5" />
                              )}
                              Security Gate [Required] ·{" "}
                              {gate.verdict === "blocked"
                                ? `阻断 (${gate.unwaivedCount})`
                                : gate.verdict === "waived"
                                ? "已豁免放行"
                                : "通过"}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium ${
                                aiReview.status === "ok"
                                  ? "border-[#bbf7d0] bg-[#f0fdf4] text-[#16a34a]"
                                  : "border-[#fde68a] bg-[#fffbeb] text-[#b45309]"
                              }`}
                            >
                              {aiReview.status === "ok" ? (
                                <Sparkles className="h-3.5 w-3.5" />
                              ) : (
                                <AlertTriangle className="h-3.5 w-3.5" />
                              )}
                              AI Review [Advisory] ·{" "}
                              {aiReview.status === "ok"
                                ? `正常 (${aiReview.comments.length} 条建议)`
                                : aiReview.status === "degraded"
                                ? "降级放行"
                                : "故障放行"}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {gate.verdict === "blocked" && (
                              <button
                                type="button"
                                onClick={() =>
                                  setWaiverModal({
                                    prId: pr.id,
                                    scope: "pr",
                                    targetId: pr.id,
                                    label: `${pr.title}（整单豁免）`,
                                  })
                                }
                                className="h-8 rounded-lg border border-[#006665] bg-[#e6f4f3] px-3 text-xs font-medium text-[#006665] hover:bg-[#d3ecea]"
                              >
                                Break-glass 豁免
                              </button>
                            )}
                            {gate.verdict === "blocked" ? (
                              <button
                                type="button"
                                disabled
                                data-testid="merge-button"
                                className="inline-flex h-8 cursor-not-allowed items-center gap-1.5 rounded-lg border border-[#fecaca] bg-[#fef2f2] px-3 text-xs font-medium text-[#dc2626]"
                              >
                                <Lock className="h-3.5 w-3.5" />
                                合并已锁定
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busy || Boolean(pr.mergedAt)}
                                data-testid="merge-button"
                                onClick={() => void postAction("/api/prs/merge", { prId: pr.id })}
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#006665] px-3.5 text-xs font-medium text-white hover:bg-[#005251] disabled:bg-[#e5e7eb] disabled:text-[#6b7280]"
                              >
                                <GitMerge className="h-3.5 w-3.5" />
                                {pr.mergedAt
                                  ? pr.mergedWithWaiver
                                    ? "已豁免合并"
                                    : "已合并"
                                  : gate.verdict === "waived"
                                  ? "确认豁免合并"
                                  : "合并 PR"}
                              </button>
                            )}
                          </div>
                        </div>

                        <p className="mt-2.5 text-xs text-[#6b7280]">{gate.explanation}</p>

                        {/* 阻断发现与豁免列表 */}
                        {blockingFindings.length > 0 && (
                          <ul className="mt-3 space-y-2 border-t border-[#f2f3f5] pt-3">
                            {blockingFindings.map((f) => {
                              const w = activeWaivers.find(
                                (x) => x.scope === "pr" || (x.scope === "finding" && x.targetId === f.id)
                              );
                              return (
                                <li
                                  key={f.id}
                                  className={`rounded-lg border px-3 py-2 text-xs ${
                                    w
                                      ? "border-[#b5dedc] bg-[#e6f4f3]/60 text-[#006665]"
                                      : "border-[#fecaca] bg-[#fef2f2] text-[#dc2626]"
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono font-semibold">
                                      {f.ruleId} · {f.file}:{f.line}
                                    </span>
                                    {w ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void postAction("/api/prs/waiver/revoke", {
                                            prId: pr.id,
                                            waiverId: w.id,
                                            actorRole: "Security Reviewer",
                                          })
                                        }
                                        className="rounded border border-[#d1d5db] bg-white px-2 py-0.5 text-[11px] text-[#374151] hover:text-[#dc2626]"
                                      >
                                        撤销豁免
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setWaiverModal({
                                            prId: pr.id,
                                            scope: "finding",
                                            targetId: f.id,
                                            label: `${f.ruleId}（${f.file}:${f.line}）`,
                                          })
                                        }
                                        className="rounded border border-[#006665] bg-white px-2 py-0.5 text-[11px] font-medium text-[#006665]"
                                      >
                                        单条豁免
                                      </button>
                                    )}
                                  </div>
                                  <div className="mt-1 text-[#111827]">{f.title} — {f.remediation}</div>
                                  {w && (
                                    <div className="mt-1 text-[11px]">
                                      已由 {w.actorRole} 豁免：{w.reason}
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {suppressedFindings.length > 0 && (
                          <div className="mt-3 rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs text-[#b45309]">
                            已自动降噪 {suppressedFindings.length} 项非阻断命中（注释 / 测试占位符）：
                            {suppressedFindings.map((f) => `${f.ruleId}(${f.file}:${f.line})`).join("、")}
                          </div>
                        )}
                      </section>

                      {/* 卡片 2：自动生成的 PR 描述卡（带一键复制 Markdown） */}
                      <section className="rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-xs">
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#111827]">
                            <Sparkles className="h-4 w-4 text-[#006665]" />
                            自动生成的 PR 描述
                          </h3>
                          {aiReview.description && (
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyMarkdown(turn.id, pr.title, aiReview.description!)
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#e5e7eb] bg-white px-2.5 text-xs text-[#374151] hover:border-[#006665] hover:text-[#006665]"
                            >
                              {copiedId === turn.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#16a34a]" />
                                  已复制 Markdown
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  复制 Markdown
                                </>
                              )}
                            </button>
                          )}
                        </div>

                        {aiReview.description ? (
                          <div className="space-y-2.5 text-xs leading-relaxed text-[#374151]">
                            <p>{aiReview.description.summary}</p>
                            <ul className="space-y-1">
                              {aiReview.description.changes.map((c) => (
                                <li key={c.file} className="flex flex-wrap items-baseline gap-2">
                                  <code className="rounded bg-[#f2f3f5] px-1.5 py-0.5 text-[11px] text-[#111827]">
                                    {c.file}
                                  </code>
                                  <span className="text-[#6b7280]">{c.description}</span>
                                </li>
                              ))}
                            </ul>
                            <div className="grid gap-2 pt-1 sm:grid-cols-2">
                              <div className="rounded-lg bg-[#f7f7f8] p-2.5">
                                <div className="mb-1 font-medium text-[#111827]">硬约束影响</div>
                                <ul className="list-disc space-y-0.5 pl-4 text-[#6b7280]">
                                  {aiReview.description.risks.map((r, i) => (
                                    <li key={i}>{r}</li>
                                  ))}
                                </ul>
                              </div>
                              <div className="rounded-lg bg-[#f7f7f8] p-2.5">
                                <div className="mb-1 font-medium text-[#111827]">测试与评测建议</div>
                                <ul className="list-disc space-y-0.5 pl-4 text-[#6b7280]">
                                  {aiReview.description.testPlan.map((t, i) => (
                                    <li key={i}>{t}</li>
                                  ))}
                                </ul>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-[#fde68a] bg-[#fffbeb] px-3 py-2 text-xs text-[#b45309]">
                            AI 描述生成已触发 fail-open 降级：{aiReview.degradationReasons[0] ?? "服务暂不可用"}。不影响安全门禁与合并流程。
                          </div>
                        )}
                      </section>

                      {/* 卡片 3：可展开的行级代码 Diff 与审查建议评论卡 */}
                      <section className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white shadow-xs">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDiffs((prev) => ({ ...prev, [turn.id]: !diffOpen }))
                          }
                          className="flex w-full items-center justify-between px-4 py-3 text-left text-xs hover:bg-[#fafafa]"
                        >
                          <span className="flex items-center gap-2 font-semibold text-[#111827]">
                            <FileDiff className="h-4 w-4 text-[#006665]" />
                            代码 Diff 与审查建议（{parsedDiff.files.length} 个文件 · {aiReview.comments.length} 条 AI 建议）
                          </span>
                          <span className="flex items-center gap-1 text-[#6b7280]">
                            {diffOpen ? "收起" : "展开"}
                            {diffOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                          </span>
                        </button>

                        {diffOpen && (
                          <div className="space-y-4 border-t border-[#e5e7eb] p-4">
                            {parsedDiff.noiseFiles.length > 0 && (
                              <div className="text-[11px] text-[#6b7280]">
                                已自动过滤噪音文件：
                                {parsedDiff.noiseFiles
                                  .map((n) => `${n.path}(${n.noiseReason})`)
                                  .join("、")}
                              </div>
                            )}

                            <div className="space-y-2.5">
                              {parsedDiff.files.map((file) => (
                                <div
                                  key={file.path}
                                  className="overflow-hidden rounded-lg border border-[#e5e7eb]"
                                >
                                  <div className="flex items-center justify-between border-b border-[#e5e7eb] bg-[#f7f7f8] px-3 py-1.5 font-mono text-[11px] text-[#111827]">
                                    <span>{file.path}</span>
                                    <span className="text-[#6b7280]">
                                      风险：{file.riskTier}
                                    </span>
                                  </div>
                                  <div className="divide-y divide-[#f2f3f5] font-mono text-[11.5px]">
                                    {file.addedLines.map((line) => {
                                      const hits = hitMap.get(`${file.path}:${line.lineNumber}`) ?? [];
                                      const blocked = hits.some((h) => h.status === "blocking");
                                      const suppressed = !blocked && hits.length > 0;
                                      return (
                                        <div key={`${file.path}-${line.lineNumber}`}>
                                          <div
                                            className={`flex gap-3 px-3 py-1 ${
                                              blocked
                                                ? "bg-[#fef2f2] text-[#dc2626]"
                                                : suppressed
                                                ? "bg-[#fffbeb] text-[#92400e]"
                                                : "bg-[#f0fdf4]/70 text-[#111827]"
                                            }`}
                                          >
                                            <span className="w-6 shrink-0 select-none text-right text-[#9ca3af]">
                                              {line.lineNumber}
                                            </span>
                                            <span className="break-all">+{line.content}</span>
                                          </div>
                                          {hits.map((h) => (
                                            <div
                                              key={h.id}
                                              className={`px-12 py-1 font-sans text-[11px] ${
                                                h.status === "blocking"
                                                  ? "bg-[#fef2f2] text-[#dc2626]"
                                                  : "bg-[#fffbeb] text-[#b45309]"
                                              }`}
                                            >
                                              {h.status === "blocking" ? "阻断" : "已降噪"} · {h.ruleId}：
                                              {h.suppressionReason ?? h.title}
                                            </div>
                                          ))}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>

                            {aiReview.comments.length > 0 && (
                              <div className="space-y-2 border-t border-[#f2f3f5] pt-3">
                                <div className="text-xs font-semibold text-[#111827]">
                                  AI 审查建议（Advisory，不阻断合并）
                                </div>
                                {aiReview.comments.map((c) => (
                                  <div
                                    key={c.id}
                                    className="rounded-lg border border-[#e5e7eb] bg-[#f7f7f8] p-3 text-xs"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <span className="font-medium text-[#111827]">{c.title}</span>
                                      <span className="rounded bg-[#e6f4f3] px-1.5 py-0.5 font-mono text-[10px] text-[#006665]">
                                        {c.category}
                                      </span>
                                    </div>
                                    <div className="mt-0.5 font-mono text-[11px] text-[#6b7280]">
                                      {c.file}
                                      {c.line ? `:${c.line}` : ""}
                                    </div>
                                    <p className="mt-1 text-[#374151]">{c.body}</p>
                                    <div className="mt-2 flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void postAction("/api/prs/feedback", {
                                            prId: pr.id,
                                            commentId: c.id,
                                            feedback: "accepted",
                                          })
                                        }
                                        className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] ${
                                          c.feedback === "accepted"
                                            ? "border-[#bbf7d0] bg-[#f0fdf4] font-medium text-[#16a34a]"
                                            : "border-[#d1d5db] bg-white text-[#6b7280] hover:text-[#111827]"
                                        }`}
                                      >
                                        <ThumbsUp className="h-3 w-3" /> 采纳
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void postAction("/api/prs/feedback", {
                                            prId: pr.id,
                                            commentId: c.id,
                                            feedback: "dismissed",
                                          })
                                        }
                                        className={`inline-flex h-6 items-center gap-1 rounded border px-2 text-[11px] ${
                                          c.feedback === "dismissed"
                                            ? "border-[#d1d5db] bg-[#e5e7eb] font-medium text-[#111827]"
                                            : "border-[#d1d5db] bg-white text-[#6b7280] hover:text-[#111827]"
                                        }`}
                                      >
                                        <ThumbsDown className="h-3 w-3" /> 无用
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </section>

                      {/* 轻量 Trace 折叠条 */}
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraces((prev) => ({ ...prev, [turn.id]: !traceOpen }))
                          }
                          className="text-[11px] text-[#6b7280] hover:text-[#006665]"
                        >
                          {traceOpen ? "隐藏" : "查看"}执行 Trace（守卫拦截 {trace.guardInterceptions} 次 · {trace.nodes.length} 个节点）
                        </button>
                        {traceOpen && (
                          <div className="mt-2 rounded-lg border border-[#e5e7eb] bg-white p-3 font-mono text-[11px] text-[#6b7280]">
                            {trace.nodes.map((n) => (
                              <div key={n.name} className="flex justify-between py-0.5">
                                <span>
                                  [{n.kind}] {n.name} ({n.status})
                                </span>
                                <span>{n.durationMs}ms</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {/* 底部固定输入框 */}
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-[#e5e7eb] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto max-w-[860px] px-4 py-3">
          <div className="flex items-end gap-2 rounded-2xl border border-[#d1d5db] bg-[#f7f7f8] p-2 focus-within:border-[#006665] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#006665]/15">
            <select
              value={selectedPresetId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedPresetId(val);
                const pr = prMap.get(val);
                if (pr) setDraft(pr.title);
              }}
              aria-label="选择 PR 快捷发送"
              className="h-9 max-w-[180px] shrink-0 rounded-xl border border-[#e5e7eb] bg-white px-2.5 text-xs text-[#374151] focus:outline-none"
            >
              <option value="">选择 PR…</option>
              {(store?.prs ?? []).map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.scenarioTag ?? pr.id}
                </option>
              ))}
            </select>
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (selectedPresetId) setSelectedPresetId("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="粘贴 git diff 内容，或从左侧选择 PR 发送审查…"
              className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-sm text-[#111827] placeholder:text-[#9ca3af] focus:outline-none"
            />
            <button
              type="button"
              disabled={busy || (!draft.trim() && !selectedPresetId)}
              onClick={() => void handleSend()}
              aria-label="发送审查"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#006665] text-white transition-colors hover:bg-[#005251] disabled:bg-[#d1d5db]"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-[#9ca3af]">
            <span>Enter 发送，Shift+Enter 换行 · 审计日志记录 {store?.auditLog.length ?? 0} 条</span>
            <span>Security Gate 强阻断 · AI Review 永不阻断</span>
          </div>
        </div>
      </footer>

      {/* Break-Glass 豁免弹窗 */}
      {waiverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-[480px] rounded-xl border border-[#e5e7eb] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] px-5 py-3.5">
              <h3 className="text-sm font-semibold text-[#111827]">Break-glass 豁免申请</h3>
              <button
                type="button"
                onClick={() => setWaiverModal(null)}
                aria-label="关闭弹窗"
                className="text-[#6b7280] hover:text-[#111827]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3.5 px-5 py-4 text-xs">
              <div className="rounded-lg border border-[#b5dedc] bg-[#e6f4f3] px-3 py-2 text-[#006665]">
                豁免目标：{waiverModal.label}。提交后写入不可变审计日志，合并后标注“已豁免合并”。
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#111827]">豁免人角色</label>
                <select
                  value={waiverRole}
                  onChange={(e) => setWaiverRole(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#d1d5db] bg-white px-3 text-xs text-[#111827]"
                >
                  {ACTOR_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium text-[#111827]">
                  豁免理由（至少 10 个字符）
                </label>
                <textarea
                  rows={3}
                  value={waiverReason}
                  onChange={(e) => setWaiverReason(e.target.value)}
                  placeholder="例如：线上关键链路紧急止血，已在安全工单中排期今日修复"
                  className="w-full rounded-lg border border-[#d1d5db] px-3 py-2 text-xs text-[#111827] focus:border-[#006665] focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[#e5e7eb] px-5 py-3 text-xs">
              <button
                type="button"
                onClick={() => setWaiverModal(null)}
                className="h-8 rounded-lg border border-[#d1d5db] px-3.5 text-[#374151] hover:bg-[#f7f7f8]"
              >
                取消
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void submitWaiver()}
                className="h-8 rounded-lg bg-[#006665] px-3.5 font-medium text-white hover:bg-[#005251] disabled:opacity-50"
              >
                确认豁免并留痕
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

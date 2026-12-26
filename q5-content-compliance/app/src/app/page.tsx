"use client";

import { useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { TopNav } from "@/components/TopNav";
import { DEMO_SCENARIOS } from "@/lib/core/scenarios";
import type { CheckResult, CheckTrace, ComplianceIssue, FaultMode, Severity } from "@/lib/core/schemas";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  title?: string;
  channel?: string;
  result?: CheckResult;
  replacedIds?: string[];
  markedFpIds?: string[];
  publishedMode?: "normal" | "bypass";
}

const STARTER_CARDS = DEMO_SCENARIOS.slice(0, 4);

const SEVERITY_META: Record<Severity, { label: string; tag: string; underline: string }> = {
  block: {
    label: "阻断",
    tag: "bg-red-50 text-red-700 border-red-200",
    underline: "bg-red-50 text-red-900 border-b-2 border-red-500",
  },
  warn: {
    label: "提醒",
    tag: "bg-amber-50 text-amber-800 border-amber-200",
    underline: "bg-amber-50 text-amber-900 border-b-2 border-amber-500",
  },
  suggest: {
    label: "建议",
    tag: "bg-blue-50 text-blue-700 border-blue-200",
    underline: "bg-blue-50 text-blue-900 border-b-2 border-blue-500",
  },
  exempted: {
    label: "已豁免",
    tag: "bg-gray-100 text-gray-600 border-gray-200",
    underline: "bg-gray-100 text-gray-600 border-b border-dashed border-gray-400",
  },
};

function sourceLabel(source: ComplianceIssue["source"]): string {
  if (source === "rule") return "L1 规则";
  if (source === "ai") return "L2 AI";
  return "规则经 AI 消歧";
}

function HighlightPreview({ text, issues }: { text: string; issues: ComplianceIssue[] }) {
  const parts = useMemo(() => {
    const valid = [...issues]
      .filter((i) => i.start >= 0 && i.end > i.start && i.end <= text.length)
      .sort((a, b) => a.start - b.start || b.end - a.end);

    const picked: ComplianceIssue[] = [];
    for (const item of valid) {
      const prev = picked[picked.length - 1];
      if (!prev || item.start >= prev.end) {
        picked.push(item);
      }
    }

    const out: Array<{ key: string; text: string; issue?: ComplianceIssue }> = [];
    let cursor = 0;
    for (const it of picked) {
      if (it.start > cursor) {
        out.push({ key: `p-${cursor}`, text: text.slice(cursor, it.start) });
      }
      out.push({ key: it.id, text: text.slice(it.start, it.end), issue: it });
      cursor = it.end;
    }
    if (cursor < text.length) {
      out.push({ key: `p-${cursor}`, text: text.slice(cursor) });
    }
    return out;
  }, [text, issues]);

  return (
    <div className="rounded-lg border border-gray-100 bg-[#f7f7f8] px-3.5 py-3 text-[14px] leading-7 text-gray-800 whitespace-pre-wrap">
      {parts.map((seg) =>
        seg.issue ? (
          <mark
            key={seg.key}
            title={`${SEVERITY_META[seg.issue.severity].label}：${seg.issue.clause}`}
            className={`rounded-sm px-0.5 ${SEVERITY_META[seg.issue.severity].underline}`}
          >
            {seg.text}
          </mark>
        ) : (
          <span key={seg.key}>{seg.text}</span>
        )
      )}
    </div>
  );
}

function ReviewCard({
  message,
  onReplaceOne,
  onMarkFp,
  onPublish,
  onOpenBypass,
}: {
  message: ChatMessage;
  onReplaceOne: (msgId: string, issue: ComplianceIssue) => void;
  onMarkFp: (msgId: string, issue: ComplianceIssue) => void;
  onPublish: (msgId: string, result: CheckResult) => void;
  onOpenBypass: (msgId: string, result: CheckResult) => void;
}) {
  const [showExempted, setShowExempted] = useState(false);
  const res = message.result;
  if (!res) return null;

  const activeIssues = res.issues.filter((i) => i.severity !== "exempted");
  const exemptedIssues = res.issues.filter((i) => i.severity === "exempted");
  const isBlocked = res.summary.blockCount > 0;
  const isFallback = res.trace.fallbackReason && res.trace.fallbackReason !== "none";

  return (
    <div className="w-full rounded-2xl border border-gray-200/90 bg-white shadow-sm overflow-hidden">
      {/* 卡片顶部：简洁结论徽章 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
        <div className="flex items-center gap-2">
          {isBlocked ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
              <ShieldAlert className="h-3.5 w-3.5" />
              存在红线阻断
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              可发布
            </span>
          )}
          <span className="text-xs text-gray-500">
            阻断 {res.summary.blockCount} · 提醒 {res.summary.warnCount} · 建议 {res.summary.suggestCount}
          </span>
          {isFallback && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">
              降级：{res.trace.fallbackReason}（L1 兜底）
            </span>
          )}
        </div>
        <span className="text-[11px] text-gray-400">
          {res.trace.provider} · {res.trace.nodeTimingsMs.total}ms
        </span>
      </div>

      <div className="space-y-4 p-4">
        {/* ① 原文高亮预览区 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-medium text-gray-500">原文高亮预览</span>
            <div className="flex items-center gap-2.5 text-[11px] text-gray-400">
              <span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-red-500" />阻断</span>
              <span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-amber-500" />提醒</span>
              <span className="inline-flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-blue-500" />建议</span>
            </div>
          </div>
          <HighlightPreview text={res.content} issues={res.issues} />
        </div>

        {/* ② 可解释问题列表 */}
        {activeIssues.length > 0 ? (
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-gray-500">
              发现 {activeIssues.length} 项待关注问题
            </div>
            {activeIssues.map((it) => {
              const meta = SEVERITY_META[it.severity];
              const fpMarked = message.markedFpIds?.includes(it.id);
              return (
                <div
                  key={it.id}
                  className="rounded-xl border border-gray-100 bg-white p-3.5 ring-1 ring-gray-100 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium ${meta.tag}`}>
                        {meta.label}
                      </span>
                      {!it.disambiguable && it.source === "rule" && (
                        <span className="rounded bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-700">
                          硬红线
                        </span>
                      )}
                      <span className="text-[11px] text-gray-400">{sourceLabel(it.source)}</span>
                    </div>
                    <span className="text-xs font-medium text-gray-900">“{it.quote}”</span>
                  </div>

                  <div className="text-xs text-gray-600">
                    <span className="font-medium text-gray-800">法规依据：</span>
                    {it.clause}
                  </div>
                  <div className="text-xs leading-5 text-gray-600">
                    <span className="font-medium text-gray-800">通俗解释：</span>
                    {it.explanation}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <button
                      type="button"
                      onClick={() => onReplaceOne(message.id, it)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#006665] px-2.5 py-1 text-xs font-medium text-white transition hover:bg-[#0d7a78]"
                    >
                      <Sparkles className="h-3 w-3" />
                      一键替换为合规文案：{it.suggestion}
                    </button>

                    <button
                      type="button"
                      disabled={fpMarked}
                      onClick={() => onMarkFp(message.id, it)}
                      className={`text-xs transition ${
                        fpMarked
                          ? "cursor-default text-gray-400"
                          : "text-gray-500 hover:text-[#006665] underline underline-offset-2"
                      }`}
                    >
                      {fpMarked ? "已标记误报" : "标记误报"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800">
            未检测到需要阻断或修改的问题，这段文案可以直接发布。
          </div>
        )}

        {/* ③ 已豁免项折叠为一行灰色提示 */}
        {exemptedIssues.length > 0 && (
          <div className="rounded-lg bg-gray-50 border border-gray-100">
            <button
              type="button"
              onClick={() => setShowExempted((v) => !v)}
              className="flex w-full items-center justify-between px-3 py-2 text-xs text-gray-500 hover:text-gray-700"
            >
              <span>
                已通过 L2 上下文消歧自动豁免 {exemptedIssues.length} 项（不打扰发布）
              </span>
              {showExempted ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
            {showExempted && (
              <div className="space-y-2 border-t border-gray-100 px-3 py-2.5">
                {exemptedIssues.map((ex) => (
                  <div key={ex.id} className="text-xs text-gray-600 space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-gray-800">“{ex.quote}”</span>
                      <span className="rounded bg-gray-200/70 px-1.5 py-0.5 text-[10px] text-gray-600">
                        {ex.disambiguation?.contextType ?? "exempted"} ·{" "}
                        {ex.disambiguation ? `${Math.round(ex.disambiguation.confidence * 100)}%` : ""}
                      </span>
                    </div>
                    <div>{ex.explanation}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ④ 发布门禁轻量操作 */}
        <div className="flex items-center justify-end gap-2 border-t border-gray-100 pt-3">
          {message.publishedMode ? (
            <span className="text-xs text-emerald-700 font-medium">
              {message.publishedMode === "bypass" ? "已记录特批绕过发布" : "已确认发布"}
            </span>
          ) : isBlocked ? (
            <>
              <button
                type="button"
                onClick={() => onOpenBypass(message.id, res)}
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
              >
                申请特批绕过
              </button>
              <button
                type="button"
                disabled
                className="cursor-not-allowed rounded-lg bg-gray-100 px-3 py-1.5 text-xs text-gray-400"
              >
                存在阻断，暂不可发布
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onPublish(message.id, res)}
              className="rounded-lg bg-[#006665] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#0d7a78]"
            >
              确认发布
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ChatCompliancePage() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [aiOffline, setAiOffline] = useState(false);
  const [faultMode, setFaultMode] = useState<FaultMode>("none");
  const [latestTrace, setLatestTrace] = useState<CheckTrace | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [bypassTarget, setBypassTarget] = useState<{ msgId: string; result: CheckResult } | null>(null);
  const [bypassReason, setBypassReason] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  const showToast = (text: string) => {
    setToast(text);
    window.setTimeout(() => setToast(null), 3200);
  };

  const sendDraft = async (text: string, title = "待审文案", channel = "社群运营") => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
      title,
      channel,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          channel,
          content: trimmed,
          aiOffline,
          faultMode,
          recordHistory: true,
        }),
      });
      const data = (await res.json()) as CheckResult & { error?: string };
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: "assistant", text: data.error ?? "审查失败，请重试。" },
        ]);
        return;
      }
      setLatestTrace(data.trace);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text:
            data.summary.blockCount > 0
              ? `已为你完成审查：发现 ${data.summary.blockCount} 项阻断风险，建议修改后再发布。`
              : "已为你完成审查：未发现阻断风险，可结合下方提示确认发布。",
          result: data,
          markedFpIds: [],
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: "assistant", text: "网络请求失败，请确认服务正在运行。" },
      ]);
    } finally {
      setSending(false);
      window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
    }
  };

  const handleReplaceOne = (msgId: string, issue: ComplianceIssue) => {
    const msg = messages.find((m) => m.id === msgId);
    if (!msg?.result) return;
    const orig = msg.result.content;
    const updated = `${orig.slice(0, issue.start)}${issue.suggestion}${orig.slice(issue.end)}`;
    showToast(`已将「${issue.quote}」替换为合规表述并重新送审`);
    void sendDraft(updated, msg.result.title, msg.result.channel);
  };

  const handleMarkFp = async (msgId: string, issue: ComplianceIssue) => {
    const msg = messages.find((m) => m.id === msgId);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: msg?.result?.draftId ?? "draft-unknown",
          ruleId: issue.ruleId ?? "ai-semantic",
          quote: issue.quote,
          reason: "对话流中标记误报",
          addToWhitelist: false,
        }),
      });
      if (!res.ok) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, markedFpIds: [...(m.markedFpIds ?? []), issue.id] } : m
        )
      );
      showToast(`已标记「${issue.quote}」为误报，计入规则健康度`);
    } catch {
      showToast("标记误报失败");
    }
  };

  const handlePublish = async (msgId: string, result: CheckResult, mode: "normal" | "bypass" = "normal", reason?: string) => {
    try {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          draftId: result.draftId,
          title: result.title,
          content: result.content,
          channel: result.channel,
          aiOffline,
          mode,
          bypassReason: reason,
        }),
      });
      if (!res.ok) {
        const d = (await res.json()) as { error?: string };
        showToast(d.error ?? "发布失败");
        return;
      }
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, publishedMode: mode } : m))
      );
      setBypassTarget(null);
      setBypassReason("");
      showToast(mode === "bypass" ? "已记录特批绕过发布" : "文案已通过合规检查并发布");
    } catch {
      showToast("发布接口异常");
    }
  };

  const handleResetData = async () => {
    await fetch("/api/rules/health", { method: "POST" });
    showToast("已重置本地统计与白名单");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8]">
      <TopNav
        onNewChat={() => setMessages([])}
        aiOffline={aiOffline}
        onToggleAiOffline={(val) => {
          setAiOffline(val);
          setFaultMode(val ? "offline" : "none");
        }}
        faultMode={faultMode}
        onChangeFaultMode={(mode) => {
          setFaultMode(mode);
          setAiOffline(mode === "offline");
        }}
        latestTrace={latestTrace}
        onResetData={() => void handleResetData()}
      />

      {toast && (
        <div className="fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full bg-gray-900 px-4 py-1.5 text-xs text-white shadow-md">
          {toast}
        </div>
      )}

      {/* 主体居中对话流 */}
      <main className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 pb-36 pt-6 sm:px-6">
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12">
            <div className="mb-3 inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#006665] text-base font-semibold text-white shadow-sm">
              云
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-gray-900">
              粘贴待审文案，帮你把关发布合规
            </h1>
            <p className="mt-1.5 text-center text-sm text-gray-500">
              结合 L1 规则引擎兜底与 L2 AI 语义消歧，给出依据、通俗解释与一键合规改写。
            </p>

            <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-2">
              {STARTER_CARDS.map((sc) => (
                <button
                  key={sc.key}
                  type="button"
                  onClick={() => void sendDraft(sc.content, sc.title, sc.channel)}
                  className="group flex flex-col items-start rounded-xl border border-gray-200 bg-white p-4 text-left transition hover:border-[#006665] hover:shadow-sm"
                >
                  <div className="mb-1.5 flex w-full items-center justify-between">
                    <span className="text-xs font-semibold text-gray-900 group-hover:text-[#006665]">
                      {sc.label}
                    </span>
                    <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500">
                      {sc.channel}
                    </span>
                  </div>
                  <p className="line-clamp-2 text-xs leading-5 text-gray-500">{sc.content}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((msg) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[82%] rounded-2xl rounded-tr-sm bg-[#006665] px-4 py-3 text-[14px] leading-6 text-white shadow-sm whitespace-pre-wrap">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-3">
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#006665] text-xs font-semibold text-white">
                    云
                  </span>
                  <div className="min-w-0 flex-1 space-y-2">
                    <p className="text-sm text-gray-700">{msg.text}</p>
                    {msg.result && (
                      <ReviewCard
                        message={msg}
                        onReplaceOne={handleReplaceOne}
                        onMarkFp={(id, it) => void handleMarkFp(id, it)}
                        onPublish={(id, r) => void handlePublish(id, r)}
                        onOpenBypass={(id, r) => setBypassTarget({ msgId: id, result: r })}
                      />
                    )}
                  </div>
                </div>
              )
            )}

            {sending && (
              <div className="flex items-center gap-3">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#006665] text-xs font-semibold text-white">
                  云
                </span>
                <div className="rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-xs text-gray-500">
                  正在执行归一化、L1 规则扫描与 L2 语义消歧…
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
        )}
      </main>

      {/* 底部固定多行输入框 */}
      <div className="fixed bottom-0 left-0 right-0 z-20 border-t border-gray-200/70 bg-gradient-to-t from-[#f7f7f8] via-[#f7f7f8] to-[#f7f7f8]/80 pb-5 pt-3">
        <div className="mx-auto max-w-[860px] px-4 sm:px-6">
          {(aiOffline || faultMode !== "none") && (
            <div className="mb-2 flex items-center justify-center">
              <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-0.5 text-[11px] text-amber-800">
                调试模式已开启：{aiOffline ? "AI 离线（仅 L1 规则兜底）" : faultMode}
              </span>
            </div>
          )}
          <div className="flex items-end gap-2 rounded-2xl border border-gray-300 bg-white p-2 shadow-sm focus-within:border-[#006665] focus-within:ring-2 focus-within:ring-[#006665]/15">
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendDraft(input);
                }
              }}
              rows={2}
              placeholder="粘贴待审稿件或运营公告，按 Enter 发送审查（Shift + Enter 换行）"
              className="max-h-40 flex-1 resize-none bg-transparent px-2 py-1.5 text-sm leading-6 text-gray-900 placeholder:text-gray-400 focus:outline-none"
            />
            <button
              type="button"
              disabled={!input.trim() || sending}
              onClick={() => void sendDraft(input)}
              aria-label="发送审查"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#006665] text-white transition hover:bg-[#0d7a78] disabled:cursor-not-allowed disabled:bg-gray-200 disabled:text-gray-400"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 特批绕过弹窗 */}
      {bypassTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md space-y-3 rounded-2xl bg-white p-5 shadow-xl">
            <h3 className="text-sm font-semibold text-gray-900">申请特批绕过发布</h3>
            <p className="text-xs leading-5 text-gray-500">
              当前稿件存在 {bypassTarget.result.summary.blockCount} 项未解决阻断项，提交特批将写入审计日志并计入绕过次数。
            </p>
            <textarea
              value={bypassReason}
              onChange={(e) => setBypassReason(e.target.value)}
              rows={3}
              placeholder="请填写特批原因（至少 4 个字）"
              className="chat-input w-full rounded-xl border border-gray-200 p-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBypassTarget(null)}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() =>
                  void handlePublish(bypassTarget.msgId, bypassTarget.result, "bypass", bypassReason)
                }
                className="rounded-lg bg-[#006665] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0d7a78]"
              >
                确认提交留痕
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

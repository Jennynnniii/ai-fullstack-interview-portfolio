"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  FaultMode,
  Incident,
  LogEntry,
  NotificationRecord,
  RcaJobStatus,
  Severity,
} from "@/lib/core/schemas";
import {
  DIAGNOSTIC_TRIAD,
  classifyIncidentCategory,
} from "@/lib/core/ticket-categories";

interface ChatTurn {
  id: string;
  userText: string;
  createdAt: string;
  incident: Incident;
  notification: NotificationRecord | null;
}

const QUICK_CARDS = [
  {
    scenarioId: "p0_payment_pool" as const,
    severity: "P0" as const,
    category: "数仓值班故障",
    title: "离线核心基线作业延迟 +48m（Spark OOM）",
    desc: "触发 Fast Path 毫秒级分派，并定位 OOMKilled 与 StarRocks 连接池打满日志证据",
    promptText:
      "【P0 告警】spark-batch-core 核心离线基线作业 dws_order_daily_agg 延迟 +48m，Stage 18 出现 9.8x 数据倾斜，executor-27 疑似 OOMKilled。",
  },
  {
    scenarioId: "p1_order_redis" as const,
    severity: "P1" as const,
    category: "底层能力 | 数据引擎",
    title: "Flink Checkpoint 超时 + Kafka 积压",
    desc: "演示跨服务 1 跳依赖关联，自动关联 kafka-orders-bus 与 paimon-catalog",
    promptText:
      "【P1 告警】flink-rt-orders 实时作业 Checkpoint 941 在 60s 内超时失败，上游 Kafka 积压 14.8 万条。",
  },
  {
    scenarioId: "p2_insufficient_logs" as const,
    severity: "P2" as const,
    category: "平台问题排查",
    title: "开发中心偶发报错（信息不足）",
    desc: "验证诚实降级：无 ERROR 锚点时不编造根因，提示补全诊断三要素",
    promptText:
      "【P2 报障】datacloud-ide 保存草稿时偶发提示异常，目前手头没有报错日志和任务链接。",
  },
] as const;

const RCA_BADGE: Record<RcaJobStatus, { text: string; cls: string }> = {
  idle: { text: "等待分析", cls: "bg-gray-100 text-gray-600 border-gray-200" },
  debouncing: { text: "防抖合并中…", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  denoising: { text: "日志降噪中…", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  analyzing: { text: "AI 异步分析中…", cls: "bg-sky-50 text-sky-700 border-sky-200 animate-pulse" },
  validating: { text: "证据校验中…", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  completed: { text: "已完成 · 证据已校验", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  degraded: { text: "证据不足 · 已诚实降级", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  failed: { text: "AI 不可用 · 已安全降级", cls: "bg-red-50 text-red-700 border-red-200" },
};

const SEV_BADGE: Record<Severity, { text: string; cls: string }> = {
  P0: { text: "P0 紧急", cls: "bg-red-50 text-red-700 border-red-200" },
  P1: { text: "P1 严重", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  P2: { text: "P2 一般", cls: "bg-[#e6f4f3] text-[#006665] border-[#b3d9d7]" },
};

const CONF_BADGE: Record<string, { text: string; cls: string }> = {
  high: { text: "高置信", cls: "bg-red-50 text-red-700 border-red-200" },
  medium: { text: "中置信", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  low: { text: "低置信", cls: "bg-gray-100 text-gray-600 border-gray-200" },
};

function formatClock(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString("zh-CN", { hour12: false });
  } catch {
    return iso;
  }
}

/**
 * 纯前端轻量解析：用户直接粘贴告警描述/报错日志时，构造 POST /api/alerts 参数。
 * 不改动任何后端逻辑与 API 契约。
 */
function parseUserAlertText(text: string) {
  const lower = text.toLowerCase();
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const firstLine = (lines[0] ?? text.trim()).slice(0, 140);

  let service = "datacloud-ide";
  if (lower.includes("spark")) service = "spark-batch-core";
  else if (lower.includes("starrocks") || lower.includes("be ")) service = "starrocks-be";
  else if (lower.includes("flink") || lower.includes("checkpoint")) service = "flink-rt-orders";
  else if (lower.includes("kafka")) service = "kafka-orders-bus";
  else if (lower.includes("payment")) service = "payment-service";
  else if (lower.includes("order")) service = "order-service";
  else if (lower.includes("redis")) service = "redis-cluster";

  let severity: Severity | undefined;
  if (/\bP0\b|紧急|中断|核心基线|OOMKilled|pool exhausted/i.test(text)) severity = "P0";
  else if (/\bP1\b|严重|超时|积压|checkpoint|timeout/i.test(text)) severity = "P1";
  else if (/\bP2\b|偶发|轻微|一般|提示/i.test(text)) severity = "P2";

  let alertType = "platform_intermittent_error";
  if (lower.includes("oom") || lower.includes("137")) alertType = "baseline_oom_delay";
  else if (lower.includes("checkpoint")) alertType = "checkpoint_timeout";
  else if (lower.includes("pool") || lower.includes("连接池") || lower.includes("too many connections"))
    alertType = "db_pool_exhausted";
  else if (lower.includes("lag") || lower.includes("积压")) alertType = "queue_lag";
  else if (lower.includes("timeout") || lower.includes("超时")) alertType = "upstream_timeout";

  const now = Date.now();
  const injectedLogs: LogEntry[] = [];
  lines.forEach((line, idx) => {
    const isErr = /ERROR|Exception|OOMKilled|FATAL|timeout|exhausted|failed|expired/i.test(line);
    const isWarn = /WARN|slow_query|lag=|GC overhead|skew/i.test(line);
    if (lines.length > 1 || isErr || isWarn) {
      injectedLogs.push({
        log_id: `LOG-${String(idx + 1).padStart(3, "0")}`,
        service,
        level: isErr ? "ERROR" : isWarn ? "WARN" : "INFO",
        timestamp: new Date(now - (lines.length - idx) * 2000).toISOString(),
        message: line,
      });
    }
  });

  return {
    service,
    alert_type: alertType,
    env: "prod" as const,
    title: firstLine,
    summary: text.slice(0, 600),
    severity_hint: severity,
    timestamp: new Date(now).toISOString(),
    tags: { source: "chat-input", platform: "DataCloud" },
    inject_logs: injectedLogs,
  };
}

export function ChatAssistant() {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [inputText, setInputText] = useState("");
  const [sending, setSending] = useState(false);
  const [faultMode, setFaultMode] = useState<FaultMode>("normal");
  const [debugOpen, setDebugOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [drawerState, setDrawerState] = useState<{
    incidentId: string;
    logId: string;
  } | null>(null);
  const [votes, setVotes] = useState<Record<string, "helpful" | "not_helpful">>({});
  const sourcesRef = useRef<Map<string, EventSource>>(new Map());
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const drawerLogRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  // 读取当前故障模式
  useEffect(() => {
    void fetch("/api/demo/fault", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { fault_mode: FaultMode }) => setFaultMode(d.fault_mode))
      .catch(() => {});
  }, []);

  // 组件卸载时关闭所有 SSE 连接
  useEffect(() => {
    const map = sourcesRef.current;
    return () => {
      for (const es of map.values()) es.close();
      map.clear();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns.length]);

  useEffect(() => {
    if (drawerState && drawerLogRef.current) {
      drawerLogRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [drawerState]);

  const subscribeIncident = useCallback((incidentId: string) => {
    if (sourcesRef.current.has(incidentId)) return;
    const es = new EventSource(`/api/incidents/${incidentId}/events`);
    sourcesRef.current.set(incidentId, es);
    es.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data) as {
          type: string;
          incident?: Incident;
        };
        if (payload.incident) {
          const updated = payload.incident;
          setTurns((prev) =>
            prev.map((t) =>
              t.incident.id === updated.id ? { ...t, incident: updated } : t,
            ),
          );
          if (
            payload.type === "completed" ||
            payload.type === "degraded" ||
            payload.type === "failed"
          ) {
            es.close();
            sourcesRef.current.delete(incidentId);
          }
        }
      } catch {
        // ignore invalid payload
      }
    };
    es.onerror = () => {
      es.close();
      sourcesRef.current.delete(incidentId);
    };
  }, []);

  const handleQuickScenario = async (card: (typeof QUICK_CARDS)[number]) => {
    if (sending) return;
    setSending(true);
    try {
      const res = await fetch("/api/demo/scenario", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario_id: card.scenarioId }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        incident: Incident;
        notification: NotificationRecord | null;
        dispatch_ms: number;
        fault_mode: FaultMode;
      };
      setFaultMode(data.fault_mode);
      setTurns((prev) => [
        ...prev,
        {
          id: `turn-${data.incident.id}`,
          userText: card.promptText,
          createdAt: new Date().toISOString(),
          incident: data.incident,
          notification: data.notification,
        },
      ]);
      subscribeIncident(data.incident.id);
    } finally {
      setSending(false);
    }
  };

  const handleSend = async () => {
    const text = inputText.trim();
    if (!text || sending) return;
    setSending(true);
    setInputText("");
    try {
      const payload = parseUserAlertText(text);
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        showToast("发送失败，请检查告警内容格式");
        return;
      }
      const data = (await res.json()) as {
        incident: Incident;
        notification: NotificationRecord | null;
        dispatch_ms: number;
      };
      setTurns((prev) => [
        ...prev,
        {
          id: `turn-${Date.now()}`,
          userText: text,
          createdAt: new Date().toISOString(),
          incident: data.incident,
          notification: data.notification,
        },
      ]);
      subscribeIncident(data.incident.id);
    } finally {
      setSending(false);
    }
  };

  const handleNewChat = () => {
    for (const es of sourcesRef.current.values()) es.close();
    sourcesRef.current.clear();
    setTurns([]);
    setDrawerState(null);
    setInputText("");
  };

  const handleFaultMode = async (mode: FaultMode) => {
    const res = await fetch("/api/demo/fault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fault_mode: mode }),
    });
    if (res.ok) {
      setFaultMode(mode);
      showToast(
        mode === "normal"
          ? "AI 模式已恢复正常"
          : mode === "slow_10s"
            ? "已开启模拟 AI 超慢 10s（仅作用于 Slow Path）"
            : "已开启模拟 AI 宕机（仅作用于 Slow Path）",
      );
    }
  };

  const handleResetBackend = async () => {
    const res = await fetch("/api/demo/reset", { method: "POST" });
    if (res.ok) {
      handleNewChat();
      setFaultMode("normal");
      setDebugOpen(false);
      showToast("已重置后端演示状态");
    }
  };

  const handleRerunRca = async (incidentId: string) => {
    const res = await fetch(`/api/incidents/${incidentId}/rca`, { method: "POST" });
    if (res.ok) {
      subscribeIncident(incidentId);
      showToast("已重新触发异步根因分析");
    }
  };

  const handleVote = async (
    incidentId: string,
    hypothesisId: string,
    vote: "helpful" | "not_helpful",
  ) => {
    const res = await fetch(`/api/incidents/${incidentId}/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hypothesis_id: hypothesisId, vote }),
    });
    if (res.ok) {
      setVotes((prev) => ({ ...prev, [hypothesisId]: vote }));
      showToast(vote === "helpful" ? "已记录反馈：有用" : "已记录反馈：无用");
    }
  };

  const drawerIncident = drawerState
    ? turns.find((t) => t.incident.id === drawerState.incidentId)?.incident ?? null
    : null;

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] text-[#111827]">
      {/* 极简顶栏：仅标题 + 新对话 / 评测报告 / 调试 */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#e5e7eb] bg-white/95 px-5 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-xs font-bold text-white">
            AI
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-[#111827]">
            星云数智平台 · 运维排障助手
          </span>
          {faultMode !== "normal" && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                faultMode === "slow_10s"
                  ? "border-amber-200 bg-amber-50 text-amber-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {faultMode === "slow_10s" ? "调试：AI 慢 10s" : "调试：AI 宕机"}
            </span>
          )}
        </div>

        <nav className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleNewChat}
            className="h-8 rounded-md px-3 text-[13px] font-medium text-[#374151] transition hover:bg-[#f3f4f6]"
          >
            新对话
          </button>
          <Link
            href="/eval"
            className="flex h-8 items-center rounded-md px-3 text-[13px] font-medium text-[#374151] transition hover:bg-[#f3f4f6]"
          >
            评测报告
          </Link>
          <button
            type="button"
            onClick={() => setDebugOpen((v) => !v)}
            className={`h-8 rounded-md border px-3 text-[13px] font-medium transition ${
              debugOpen || faultMode !== "normal"
                ? "border-[#006665] bg-[#e6f4f3] text-[#006665]"
                : "border-[#e5e7eb] bg-white text-[#374151] hover:bg-[#f9fafb]"
            }`}
          >
            调试
          </button>
        </nav>
      </header>

      {/* 「调试」折叠面板（收纳故障注入开关与重置） */}
      {debugOpen && (
        <div className="border-b border-[#e5e7eb] bg-white px-5 py-3 shadow-sm">
          <div className="mx-auto flex max-w-[860px] flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12.5px] font-medium text-[#4b5563]">
                AI 故障注入开关（仅影响 Slow Path）：
              </span>
              <div className="inline-flex overflow-hidden rounded-md border border-[#e5e7eb] bg-[#f9fafb]">
                {(
                  [
                    { id: "normal", label: "正常" },
                    { id: "slow_10s", label: "模拟超慢 10s" },
                    { id: "down", label: "模拟宕机" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void handleFaultMode(item.id)}
                    className={`border-r border-[#e5e7eb] px-3 py-1 text-[12px] font-medium last:border-r-0 ${
                      faultMode === item.id
                        ? item.id === "down"
                          ? "bg-red-600 text-white"
                          : item.id === "slow_10s"
                            ? "bg-amber-600 text-white"
                            : "bg-[#006665] text-white"
                        : "text-[#4b5563] hover:bg-gray-100"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleResetBackend()}
                className="rounded-md border border-[#e5e7eb] bg-white px-3 py-1 text-[12px] text-[#4b5563] hover:border-red-300 hover:text-red-600"
              >
                重置数据
              </button>
              <button
                type="button"
                onClick={() => setDebugOpen(false)}
                className="rounded-md px-2 py-1 text-[12px] text-[#6b7280] hover:bg-gray-100"
              >
                收起
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 轻量 Toast */}
      {toast && (
        <div className="fixed left-1/2 top-16 z-40 -translate-x-1/2 rounded-full bg-[#111827] px-4 py-1.5 text-[12.5px] text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* 主体居中聊天流 */}
      <main className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 pb-36 pt-6">
        {turns.length === 0 ? (
          /* 空对话态：居中引导 + 3 张快捷模拟告警卡片 */
          <div className="my-auto flex flex-col items-center py-10">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#006665] text-sm font-bold text-white shadow-sm">
              DC
            </div>
            <h1 className="text-center text-[24px] font-semibold tracking-tight text-[#111827]">
              发送告警或粘贴报错日志，秒级分派并定位根因
            </h1>
            <p className="mt-2 max-w-xl text-center text-[14px] text-[#6b7280]">
              Fast Path 同步完成去重、定级、分派与 P0 通知（零 LLM）；Slow Path 异步拉取降噪日志并经证据白名单校验后流式回传。
            </p>

            <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:grid-cols-3">
              {QUICK_CARDS.map((card) => {
                const sev = SEV_BADGE[card.severity];
                return (
                  <button
                    key={card.scenarioId}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleQuickScenario(card)}
                    className="group flex flex-col rounded-xl border border-[#e5e7eb] bg-white p-4 text-left transition hover:border-[#006665] hover:shadow-sm disabled:opacity-60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${sev.cls}`}
                      >
                        {sev.text}
                      </span>
                      <span className="text-[11px] text-[#6b7280]">{card.category}</span>
                    </div>
                    <div className="mt-3 text-[13.5px] font-semibold leading-snug text-[#111827] group-hover:text-[#006665]">
                      {card.title}
                    </div>
                    <div className="mt-1.5 text-[12px] leading-relaxed text-[#6b7280]">
                      {card.desc}
                    </div>
                    <div className="mt-3 text-[11.5px] font-medium text-[#006665]">
                      发送这条模拟告警
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* 对话消息流 */
          <div className="space-y-6">
            {turns.map((turn) => {
              const inc = turn.incident;
              const sev = SEV_BADGE[inc.severity];
              const rcaMeta = RCA_BADGE[inc.rca_status];
              const cat = classifyIncidentCategory(inc);

              return (
                <div key={turn.id} className="space-y-3">
                  {/* 用户消息气泡 */}
                  <div className="flex justify-end">
                    <div className="max-w-[82%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-[#111827] px-4 py-2.5 text-[13.5px] leading-relaxed text-white">
                      {turn.userText}
                    </div>
                  </div>

                  {/* AI 回复流：双通道卡片 */}
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#006665] text-[11px] font-bold text-white">
                      AI
                    </div>

                    <div className="min-w-0 flex-1 space-y-3">
                      {/* 第一张卡：Fast Path 分派回执卡（同步秒回） */}
                      <div className="rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-semibold text-[#111827]">
                              Fast Path 分派回执
                            </span>
                            <span className={`rounded border px-1.5 py-0.5 text-[11px] font-semibold ${sev.cls}`}>
                              {sev.text}
                            </span>
                            <span className="rounded border border-[#b3d9d7] bg-[#e6f4f3] px-1.5 py-0.5 text-[11px] text-[#006665]">
                              {cat.label}
                            </span>
                          </div>
                          <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[11.5px] font-semibold text-emerald-700">
                            同步耗时 {inc.dispatch_ms}ms · 零 LLM
                          </span>
                        </div>

                        <div className="mt-3 grid grid-cols-2 gap-3 text-[12.5px] sm:grid-cols-4">
                          <div>
                            <div className="text-[11px] text-[#6b7280]">归属团队</div>
                            <div className="mt-0.5 font-medium text-[#111827]">{inc.team}</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[#6b7280]">值班人</div>
                            <div className="mt-0.5 font-medium text-[#111827]">{inc.oncall}</div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[#6b7280]">通知状态</div>
                            <div className="mt-0.5 font-medium text-[#111827]">
                              {inc.severity === "P0"
                                ? "已发加急通知"
                                : inc.severity === "P1"
                                  ? "已发值班群"
                                  : "仅建单"}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-[#6b7280]">目标服务</div>
                            <div className="mt-0.5 font-mono text-[12px] text-[#111827]">
                              {inc.service}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 text-[12px] text-[#6b7280]">
                          {inc.assignment_reason}
                          {turn.notification ? ` · ${turn.notification.channel}` : ""}
                        </div>
                      </div>

                      {/* 第二张卡：Slow Path 根因分析卡（SSE 实时更新） */}
                      <div
                        className={`rounded-xl border p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ${
                          inc.rca_status === "degraded"
                            ? "border-amber-200 bg-[#fffdf5]"
                            : inc.rca_status === "failed"
                              ? "border-red-200 bg-red-50/40"
                              : "border-[#e5e7eb] bg-white"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13px] font-semibold text-[#111827]">
                              Slow Path 根因分析
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${rcaMeta.cls}`}
                            >
                              {rcaMeta.text}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {inc.latest_trace && (
                              <span className="font-mono text-[11px] text-[#6b7280]">
                                AI {inc.latest_trace.llm_ms}ms · 降噪 {inc.denoised_logs.length} 行
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleRerunRca(inc.id)}
                              className="rounded border border-[#e5e7eb] bg-white px-2 py-0.5 text-[11px] text-[#4b5563] hover:border-[#006665] hover:text-[#006665]"
                            >
                              重跑
                            </button>
                          </div>
                        </div>

                        {!inc.rca_output ? (
                          <div className="mt-3 rounded-lg border border-dashed border-[#d1d5db] bg-[#f9fafb] px-4 py-4 text-[12.5px] text-[#6b7280]">
                            正在后台异步拉取并降噪日志（状态：{inc.rca_status}）。分派已完成，无需等待 AI。
                          </div>
                        ) : (
                          <div className="mt-3 space-y-3">
                            <p className="text-[13px] text-[#374151]">{inc.rca_output.summary}</p>

                            {/* 守卫拦截提示 */}
                            {inc.rca_output.guard_summary.dropped_count > 0 && (
                              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
                                证据校验器已剔除{" "}
                                <strong>{inc.rca_output.guard_summary.dropped_count}</strong>{" "}
                                条无效引用：
                                <span className="ml-1 font-mono">
                                  {inc.rca_output.guard_summary.dropped_log_ids.join(", ")}
                                </span>
                              </div>
                            )}

                            {/* 证据不足：诚实提示补全诊断三要素 */}
                            {inc.rca_status === "degraded" && (
                              <div className="rounded-lg border border-[#b3d9d7] bg-[#e6f4f3] px-3.5 py-2.5">
                                <div className="text-[12px] font-semibold text-[#006665]">
                                  请补充以下三要素后升级人工排查：
                                </div>
                                <div className="mt-1.5 grid grid-cols-1 gap-1 text-[12px] text-[#1f2937] sm:grid-cols-3">
                                  {DIAGNOSTIC_TRIAD.map((item) => (
                                    <div key={item.key}>
                                      <span className="font-medium text-[#006665]">
                                        {item.label}：
                                      </span>
                                      {item.hint}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* 根因假设列表 */}
                            <div className="space-y-2.5">
                              {inc.rca_output.hypotheses.map((hyp) => {
                                const conf = CONF_BADGE[hyp.confidence] ?? CONF_BADGE.low;
                                const voted = votes[hyp.id];
                                return (
                                  <div
                                    key={hyp.id}
                                    className="rounded-lg border border-[#f0f1f3] bg-[#fafafa] p-3"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="text-[13px] font-semibold text-[#111827]">
                                        {hyp.title}
                                      </div>
                                      <span
                                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10.5px] font-medium ${conf?.cls ?? ""}`}
                                      >
                                        {conf?.text ?? "低置信"}
                                      </span>
                                    </div>
                                    <p className="mt-1 text-[12.5px] text-[#4b5563]">
                                      {hyp.summary}
                                    </p>

                                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-[11px] text-[#6b7280]">证据:</span>
                                        {hyp.verified_log_ids.length > 0 ? (
                                          hyp.verified_log_ids.map((logId) => (
                                            <button
                                              key={logId}
                                              type="button"
                                              onClick={() =>
                                                setDrawerState({ incidentId: inc.id, logId })
                                              }
                                              className={`rounded-full border px-2 py-0.5 font-mono text-[11px] transition ${
                                                drawerState?.incidentId === inc.id &&
                                                drawerState.logId === logId
                                                  ? "border-[#006665] bg-[#006665] text-white"
                                                  : "border-[#b3d9d7] bg-[#e6f4f3] text-[#006665] hover:bg-[#cde8e6]"
                                              }`}
                                            >
                                              {logId}
                                            </button>
                                          ))
                                        ) : (
                                          <span className="text-[11px] text-[#9ca3af]">
                                            无有效日志证据
                                          </span>
                                        )}
                                        {hyp.dropped_log_ids.map((logId) => (
                                          <span
                                            key={logId}
                                            title="不在白名单内，已被剔除"
                                            className="rounded-full border border-dashed border-amber-400 bg-amber-50 px-2 py-0.5 font-mono text-[11px] text-amber-800 line-through"
                                          >
                                            {logId}
                                          </span>
                                        ))}
                                      </div>

                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          onClick={() => void handleVote(inc.id, hyp.id, "helpful")}
                                          className={`rounded border px-2 py-0.5 text-[11px] ${
                                            voted === "helpful"
                                              ? "border-[#006665] bg-[#006665] text-white"
                                              : "border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#006665]"
                                          }`}
                                        >
                                          有用
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleVote(inc.id, hyp.id, "not_helpful")
                                          }
                                          className={`rounded border px-2 py-0.5 text-[11px] ${
                                            voted === "not_helpful"
                                              ? "border-[#374151] bg-[#374151] text-white"
                                              : "border-[#e5e7eb] bg-white text-[#6b7280] hover:border-[#374151]"
                                          }`}
                                        >
                                          无用
                                        </button>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </main>

      {/* 底部固定输入框 */}
      <footer className="fixed bottom-0 left-0 right-0 z-10 border-t border-[#e5e7eb]/70 bg-gradient-to-t from-[#f7f7f8] via-[#f7f7f8] to-[#f7f7f8]/80 px-4 pb-4 pt-2">
        <div className="mx-auto max-w-[860px]">
          <div className="flex items-end gap-2 rounded-2xl border border-[#d1d5db] bg-white p-2 shadow-sm focus-within:border-[#006665]">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder="输入告警描述或直接粘贴报错日志…（Enter 发送，Shift+Enter 换行）"
              className="flex-1 resize-none bg-transparent px-2 py-1 text-[13.5px] leading-relaxed text-[#111827] placeholder:text-[#9ca3af] focus:outline-none"
            />
            <button
              type="button"
              disabled={sending || !inputText.trim()}
              onClick={() => void handleSend()}
              className="h-9 shrink-0 rounded-xl bg-[#006665] px-4 text-[13px] font-medium text-white transition hover:bg-[#005251] disabled:cursor-not-allowed disabled:bg-gray-300"
            >
              {sending ? "发送中" : "发送"}
            </button>
          </div>
          <div className="mt-1.5 text-center text-[11px] text-[#9ca3af]">
            AI 结论经降噪日志窗口白名单强校验 · 点击任意 log_id 胶囊查看日志上下文
          </div>
        </div>
      </footer>

      {/* 证据日志折叠抽屉 */}
      {drawerState && drawerIncident && (
        <div className="fixed inset-0 z-30 flex justify-end bg-black/20">
          <div className="flex h-full w-full max-w-[520px] flex-col border-l border-[#e5e7eb] bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] px-5 py-3.5">
              <div>
                <div className="text-[14px] font-semibold text-[#111827]">
                  降噪日志证据上下文
                </div>
                <div className="mt-0.5 font-mono text-[11.5px] text-[#6b7280]">
                  {drawerIncident.service} · 共 {drawerIncident.denoised_logs.length} 行（高亮{" "}
                  {drawerState.logId}）
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerState(null)}
                className="rounded-md border border-[#e5e7eb] px-2.5 py-1 text-[12px] text-[#4b5563] hover:bg-gray-50"
              >
                关闭
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {drawerIncident.denoised_logs.map((log) => {
                const active = log.log_id === drawerState.logId;
                const lvlCls =
                  log.level === "ERROR"
                    ? "bg-red-50 text-red-700 border-red-200"
                    : log.level === "WARN"
                      ? "bg-amber-50 text-amber-700 border-amber-200"
                      : "bg-gray-100 text-gray-500 border-gray-200";
                return (
                  <div
                    key={log.log_id}
                    ref={active ? drawerLogRef : undefined}
                    onClick={() =>
                      setDrawerState({ incidentId: drawerIncident.id, logId: log.log_id })
                    }
                    className={`cursor-pointer border-b border-[#f0f1f3] px-4 py-3 font-mono text-[12px] leading-relaxed ${
                      active
                        ? "border-l-4 border-l-[#006665] bg-[#e6f4f3]"
                        : "border-l-4 border-l-transparent hover:bg-[#f9fafb]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#006665]">{log.log_id}</span>
                      <span className={`rounded border px-1.5 py-0 text-[10px] font-medium ${lvlCls}`}>
                        {log.level}
                      </span>
                      <span className="text-[11px] text-[#6b7280]">
                        {formatClock(log.timestamp)} · {log.service}
                      </span>
                    </div>
                    <div className="mt-1 break-all text-[#1f2937]">{log.message}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

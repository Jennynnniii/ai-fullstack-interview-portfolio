'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuditLog,
  ConflictDetail,
  FaultMode,
  Opportunity,
  Proposal,
  TraceRecord,
  TranscriptSegment,
} from '@/lib/core/schema';

interface PresetScenario {
  id: string;
  title: string;
  badge: string;
  description: string;
  proves_constraint: string;
  opportunity_id: string;
  transcript: TranscriptSegment[];
  concurrent_edit_hint?: {
    field_key: string;
    field_label: string;
    new_value: string;
    actor: string;
    note: string;
  };
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text?: string;
  transcript?: TranscriptSegment[];
  proposal?: Proposal;
  trace?: TraceRecord;
  error?: string;
  conflicts?: ConflictDetail[];
  resolutions?: Record<string, 'keep_live' | 'force_overwrite'>;
  activeEvidenceId?: string;
  commitNotice?: string;
}

function parseRawTranscriptInput(raw: string): TranscriptSegment[] {
  const lines = raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.map((line, i) => {
    const m = line.match(/^\[?(\d{1,2}:\d{2})\]?\s*([^:：]{1,24})[:：]\s*(.+)$/);
    if (m) {
      return {
        id: `u-seg-${i + 1}`,
        timestamp: m[1],
        speaker: m[2].trim(),
        text: m[3].trim(),
      };
    }
    return {
      id: `u-seg-${i + 1}`,
      timestamp: `00:${String(i * 15).padStart(2, '0')}`,
      speaker: '会议记录',
      text: line,
    };
  });
}

function formatTranscriptForInput(segments: TranscriptSegment[]): string {
  return segments.map((s) => `[${s.timestamp}] ${s.speaker}: ${s.text}`).join('\n');
}

export default function ChatAssistantPage() {
  const [scenarios, setScenarios] = useState<PresetScenario[]>([]);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [providerMode, setProviderMode] = useState<string>('mock');
  const [selectedOppId, setSelectedOppId] = useState<string>('opp-east-data-01');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState<string>('');
  const [pendingScenarioId, setPendingScenarioId] = useState<string | undefined>(undefined);
  const [faultMode, setFaultMode] = useState<FaultMode>('none');
  const [loading, setLoading] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [debugTab, setDebugTab] = useState<'controls' | 'trace' | 'audit'>('controls');
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [traces, setTraces] = useState<TraceRecord[]>([]);
  const [debugToast, setDebugToast] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<string>('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadBootstrap = useCallback(async () => {
    const res = await fetch('/api/scenarios');
    const data = await res.json();
    setScenarios(data.scenarios || []);
    setOpportunities(data.opportunities || []);
    setProviderMode(data.provider || 'mock');
    if (data.scenarios?.length) {
      setSelectedOppId((prev) => prev || data.scenarios[0].opportunity_id);
    }
  }, []);

  const loadObservability = useCallback(async () => {
    const [audRes, trcRes] = await Promise.all([fetch('/api/audit-logs'), fetch('/api/traces')]);
    const aud = await audRes.json();
    const trc = await trcRes.json();
    setAuditLogs(aud.audit_logs || []);
    setTraces(trc.traces || []);
  }, []);

  useEffect(() => {
    loadBootstrap();
    loadObservability();
  }, [loadBootstrap, loadObservability]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  const activeScenarioForOpp = scenarios.find((s) => s.opportunity_id === selectedOppId);
  const activeOpp = opportunities.find((o) => o.id === selectedOppId);

  function handleNewChat() {
    setMessages([]);
    setInputText('');
    setPendingScenarioId(undefined);
    setEditingKey(null);
  }

  async function sendTranscript(params: {
    transcript: TranscriptSegment[];
    opportunityId: string;
    scenarioId?: string;
    displayText?: string;
  }) {
    const userMsgId = `msg-u-${Date.now()}`;
    const assistantMsgId = `msg-a-${Date.now() + 1}`;
    const rawDisplay = params.displayText ?? formatTranscriptForInput(params.transcript);

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text: rawDisplay, transcript: params.transcript },
    ]);
    setInputText('');
    setPendingScenarioId(undefined);
    setLoading(true);

    try {
      const res = await fetch('/api/proposals/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          opportunityId: params.opportunityId,
          transcript: params.transcript,
          scenarioId: params.scenarioId,
          faultMode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: 'assistant',
            error: `生成失败（已触发安全兜底，未修改 CRM）：${data.error}`,
          },
        ]);
        await loadObservability();
        return;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          proposal: data.proposal,
          trace: data.trace,
          transcript: params.transcript,
          resolutions: {},
        },
      ]);
      await loadObservability();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          error: `请求异常：${err instanceof Error ? err.message : String(err)}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function handleSendFromInput() {
    const trimmed = inputText.trim();
    if (!trimmed || loading) return;
    const matchedScenario = scenarios.find((s) => s.id === pendingScenarioId);
    const segments = matchedScenario ? matchedScenario.transcript : parseRawTranscriptInput(trimmed);
    const oppId = matchedScenario ? matchedScenario.opportunity_id : selectedOppId;
    await sendTranscript({
      transcript: segments,
      opportunityId: oppId,
      scenarioId: matchedScenario?.id,
      displayText: trimmed,
    });
  }

  function handleQuickScenarioClick(scenario: PresetScenario) {
    setSelectedOppId(scenario.opportunity_id);
    setPendingScenarioId(scenario.id);
    setInputText(formatTranscriptForInput(scenario.transcript));
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendFromInput();
    }
  }

  async function handleAcceptAllExplicit(msgId: string, proposalId: string) {
    const res = await fetch(`/api/proposals/${proposalId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ acceptAllExplicit: true }),
    });
    const data = await res.json();
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, proposal: data.proposal } : m)),
      );
      await loadObservability();
    }
  }

  async function handleUpdateDecision(
    msgId: string,
    proposalId: string,
    changeId: string,
    decision: 'accept' | 'edit' | 'reject',
    editedValue?: string,
  ) {
    const res = await fetch(`/api/proposals/${proposalId}/review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updates: [{ change_id: changeId, decision, edited_value: editedValue }],
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, proposal: data.proposal } : m)),
      );
      setEditingKey(null);
      await loadObservability();
    }
  }

  async function handleCommit(msg: ChatMessage) {
    if (!msg.proposal) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/proposals/${msg.proposal.id}/commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          triggeredBy: 'human_review',
          resolutions: msg.resolutions ?? {},
        }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msg.id
              ? {
                  ...m,
                  proposal: data.proposal,
                  conflicts: data.conflicts || [],
                  commitNotice: undefined,
                }
              : m,
          ),
        );
        await loadObservability();
        return;
      }
      if (!res.ok) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, error: `提交失败：${data.error}` } : m)),
        );
        return;
      }
      setOpportunities((prev) =>
        prev.map((o) => (o.id === data.opportunity.id ? data.opportunity : o)),
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                proposal: data.proposal,
                conflicts: [],
                commitNotice: `已写入 CRM：${data.applied_fields.join('、') || '无'}（跳过：${data.skipped_fields.join('、') || '无'}）`,
              }
            : m,
        ),
      );
      await loadObservability();
    } finally {
      setLoading(false);
    }
  }

  async function handleSimulateConcurrentEdit() {
    const hint =
      scenarios.find((s) => s.id === 'scenario-3-concurrent-conflict')?.concurrent_edit_hint;
    if (!hint) return;
    const res = await fetch('/api/crm/simulate-concurrent-edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        opportunityId: 'opp-north-fin-03',
        fieldKey: hint.field_key,
        newValue: hint.new_value,
        actor: hint.actor,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setOpportunities((prev) =>
        prev.map((o) => (o.id === data.opportunity.id ? data.opportunity : o)),
      );
      setDebugToast(`已模拟并发修改：${hint.note}`);
      await loadObservability();
    }
  }

  async function handleResetAll() {
    const res = await fetch('/api/scenarios/reset', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      setOpportunities(data.opportunities || []);
      setMessages([]);
      setDebugToast('已重置运行时线索快照与审计记录。');
      await loadObservability();
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#f7f7f8] text-[#111827]">
      {/* 极简顶栏 */}
      <header className="sticky top-0 z-20 h-14 border-b border-[#e5e7eb] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1040px] items-center justify-between px-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-xs font-semibold text-white">
                星
              </span>
              <span className="text-sm font-semibold text-[#111827]">星途智行 · CRM 跟进助手</span>
            </div>

            <nav className="flex items-center gap-1" aria-label="快捷入口">
              <button
                onClick={handleNewChat}
                className="rounded-md px-2.5 py-1 text-xs font-medium text-[#4b5563] transition hover:bg-[#f3f4f6] hover:text-[#111827]"
              >
                新对话
              </button>
              <Link
                href="/eval"
                className="rounded-md px-2.5 py-1 text-xs font-medium text-[#4b5563] transition hover:bg-[#f3f4f6] hover:text-[#111827]"
              >
                评测报告
              </Link>
              <button
                onClick={() => setDebugOpen(true)}
                className="rounded-md px-2.5 py-1 text-xs font-medium text-[#4b5563] transition hover:bg-[#f3f4f6] hover:text-[#111827]"
              >
                调试
              </button>
            </nav>
          </div>

          <div className="hidden items-center gap-2 text-xs text-[#6b7280] sm:flex">
            <span className="rounded-full bg-[#e6f7f7] px-2.5 py-0.5 font-medium text-[#006665]">
              {providerMode === 'dify' ? 'Dify Cloud · Gemini' : providerMode}
            </span>
          </div>
        </div>
      </header>

      {/* 居中对话流 */}
      <main className="mx-auto flex w-full max-w-[860px] flex-1 flex-col px-4 pb-44 pt-8">
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col items-center text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-[#006665] text-lg font-semibold text-white">
              星
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">
              粘贴会议转写稿，生成待确认 CRM 提案
            </h1>
            <p className="mt-2 max-w-[540px] text-sm text-[#6b7280]">
              AI 只负责提取字段变更并标注原文证据（explicit / inferred）。所有写入必须经过你的确认，并发修改会被乐观锁拦截。
            </p>

            {/* 3 张清爽快捷卡片 */}
            <div className="mt-8 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-3">
              {scenarios.map((s) => (
                <button
                  key={s.id}
                  onClick={() => handleQuickScenarioClick(s)}
                  className="group flex flex-col rounded-xl border border-[#e5e7eb] bg-white p-4 transition hover:border-[#006665] hover:shadow-sm"
                >
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#111827] group-hover:text-[#006665]">
                      {s.title}
                    </span>
                    <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[11px] text-[#4b5563]">
                      {s.badge}
                    </span>
                  </div>
                  <p className="line-clamp-3 text-xs leading-relaxed text-[#6b7280]">
                    {s.description}
                  </p>
                  <span className="mt-3 text-[11px] font-medium text-[#006665]">
                    填入输入框 →
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 text-xs text-[#9ca3af]">试试这样开始：点击上方任一场景卡片，或直接在下方粘贴客户沟通记录</div>
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-[#006665] px-4 py-3 text-xs leading-relaxed text-white shadow-sm">
                      {msg.text}
                    </div>
                  </div>
                );
              }

              const proposal = msg.proposal;
              const isFinalized =
                proposal?.status === 'applied' || proposal?.status === 'partially_applied';
              const readyCount =
                proposal?.changes.filter(
                  (c) => c.review_decision === 'accept' || c.review_decision === 'edit',
                ).length ?? 0;
              const unresolvedConflicts = (msg.conflicts ?? []).filter(
                (cf) => !msg.resolutions?.[cf.change_id],
              ).length;

              return (
                <div key={msg.id} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#006665] text-xs font-semibold text-white">
                    星
                  </div>
                  <div className="min-w-0 flex-1 space-y-3">
                    {msg.error && (
                      <div className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-xs text-[#991b1b]">
                        {msg.error}
                      </div>
                    )}

                    {proposal && (
                      <div className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white shadow-sm">
                        {/* 摘要头 */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f0f0f0] px-4 py-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[#111827]">
                                {proposal.opportunity_name}
                              </span>
                              <span className="rounded bg-[#e6f7f7] px-2 py-0.5 text-[11px] font-medium text-[#006665]">
                                {proposal.status}
                              </span>
                            </div>
                            <p className="mt-0.5 text-xs text-[#6b7280]">{proposal.summary}</p>
                          </div>

                          {proposal.changes.length > 0 && (
                            <button
                              disabled={isFinalized}
                              onClick={() => handleAcceptAllExplicit(msg.id, proposal.id)}
                              className="rounded-md border border-[#d1d5db] bg-white px-2.5 py-1 text-xs font-medium text-[#374151] transition hover:border-[#006665] hover:text-[#006665] disabled:opacity-50"
                            >
                              一键采纳明确项
                            </button>
                          )}
                        </div>

                        {/* 409 冲突裁决内嵌提示 */}
                        {msg.conflicts && msg.conflicts.length > 0 && (
                          <div className="border-b border-[#fecaca] bg-[#fef2f2] px-4 py-3">
                            <div className="mb-2 text-xs font-semibold text-[#b91c1c]">
                              检测到 409 乐观锁冲突：审核期间有同事更新了以下字段
                            </div>
                            <div className="space-y-2">
                              {msg.conflicts.map((cf) => (
                                <div
                                  key={cf.change_id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#fecaca] bg-white px-3 py-2 text-xs"
                                >
                                  <div className="tabular-nums">
                                    <strong>{cf.field_label}</strong>：基准{' '}
                                    <del className="text-[#9ca3af]">{cf.base_value}</del> (v
                                    {cf.base_version}) → 线上{' '}
                                    <span className="font-semibold text-[#b91c1c]">
                                      {cf.live_value}
                                    </span>{' '}
                                    (v{cf.live_version}) vs 建议{' '}
                                    <span className="font-semibold text-[#006665]">
                                      {cf.proposed_value}
                                    </span>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <button
                                      onClick={() =>
                                        setMessages((prev) =>
                                          prev.map((m) =>
                                            m.id === msg.id
                                              ? {
                                                  ...m,
                                                  resolutions: {
                                                    ...(m.resolutions ?? {}),
                                                    [cf.change_id]: 'keep_live',
                                                  },
                                                }
                                              : m,
                                          ),
                                        )
                                      }
                                      className={`rounded border px-2 py-0.5 text-xs ${
                                        msg.resolutions?.[cf.change_id] === 'keep_live'
                                          ? 'border-[#006665] bg-[#006665] text-white'
                                          : 'border-[#d1d5db] bg-white text-[#374151]'
                                      }`}
                                    >
                                      保留线上值
                                    </button>
                                    <button
                                      onClick={() =>
                                        setMessages((prev) =>
                                          prev.map((m) =>
                                            m.id === msg.id
                                              ? {
                                                  ...m,
                                                  resolutions: {
                                                    ...(m.resolutions ?? {}),
                                                    [cf.change_id]: 'force_overwrite',
                                                  },
                                                }
                                              : m,
                                          ),
                                        )
                                      }
                                      className={`rounded border px-2 py-0.5 text-xs ${
                                        msg.resolutions?.[cf.change_id] === 'force_overwrite'
                                          ? 'border-[#dc2626] bg-[#dc2626] text-white'
                                          : 'border-[#fca5a5] bg-white text-[#dc2626]'
                                      }`}
                                    >
                                      强制覆盖
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 字段变更 Diff 列表 */}
                        {proposal.changes.length === 0 ? (
                          <div className="px-4 py-6 text-center text-xs text-[#6b7280]">
                            本次转写稿未识别出需要更新的 CRM 字段。
                          </div>
                        ) : (
                          <div className="divide-y divide-[#f3f4f6]">
                            {proposal.changes.map((c) => {
                              const eKey = `${msg.id}:${c.id}`;
                              const displayVal =
                                c.review_decision === 'edit'
                                  ? (c.edited_value ?? c.proposed_value)
                                  : c.proposed_value;

                              return (
                                <div key={c.id} className="space-y-2 px-4 py-3 text-xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <strong className="text-[13px] text-[#111827]">
                                        {c.field_label}
                                      </strong>
                                      {c.auto_downgraded ? (
                                        <span className="rounded bg-[#fffbe6] px-1.5 py-0.5 text-[11px] font-medium text-[#b45309] ring-1 ring-inset ring-[#fde68a]">
                                          inferred · 已自动降级
                                        </span>
                                      ) : c.evidence_type === 'explicit' ? (
                                        <span className="rounded bg-[#f0fdf4] px-1.5 py-0.5 text-[11px] font-medium text-[#15803d] ring-1 ring-inset ring-[#bbf7d0]">
                                          explicit
                                        </span>
                                      ) : (
                                        <span className="rounded bg-[#fffbe6] px-1.5 py-0.5 text-[11px] font-medium text-[#b45309] ring-1 ring-inset ring-[#fde68a]">
                                          inferred
                                        </span>
                                      )}
                                      {c.review_decision !== 'pending' && (
                                        <span className="rounded bg-[#f3f4f6] px-1.5 py-0.5 text-[11px] text-[#4b5563]">
                                          {c.review_decision}
                                        </span>
                                      )}
                                    </div>
                                    <span className="tabular-nums text-[11px] text-[#6b7280]">
                                      置信度 {(c.confidence * 100).toFixed(0)}%
                                    </span>
                                  </div>

                                  <div className="tabular-nums flex items-center gap-2 rounded-md bg-[#f9fafb] px-3 py-1.5">
                                    <span className="text-[#9ca3af] line-through">
                                      {c.base_value} (v{c.base_version})
                                    </span>
                                    <span className="text-[#9ca3af]">→</span>
                                    <strong className="text-[#111827]">{displayVal}</strong>
                                  </div>

                                  {c.auto_downgraded && c.downgrade_reason && (
                                    <div className="rounded bg-[#fffbeb] px-2.5 py-1 text-[11px] text-[#92400e]">
                                      降级原因：{c.downgrade_reason}
                                    </div>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <button
                                      onClick={() =>
                                        setMessages((prev) =>
                                          prev.map((m) =>
                                            m.id === msg.id
                                              ? {
                                                  ...m,
                                                  activeEvidenceId:
                                                    m.activeEvidenceId === c.id ? undefined : c.id,
                                                }
                                              : m,
                                          ),
                                        )
                                      }
                                      className="rounded border border-dashed border-[#d1d5db] px-2 py-0.5 text-[11px] text-[#4b5563] transition hover:border-[#006665] hover:text-[#006665]"
                                    >
                                      证据 [{c.timestamp}] {c.speaker}
                                      {c.matched_segment_id ? ' · 点击展开原文' : ' · 未命中原文'}
                                    </button>

                                    {editingKey !== eKey && (
                                      <div className="flex gap-1.5">
                                        <button
                                          disabled={isFinalized}
                                          onClick={() =>
                                            handleUpdateDecision(msg.id, proposal.id, c.id, 'accept')
                                          }
                                          className={`rounded border px-2 py-0.5 text-[11px] font-medium disabled:opacity-50 ${
                                            c.review_decision === 'accept'
                                              ? 'border-[#006665] bg-[#006665] text-white'
                                              : 'border-[#d1d5db] bg-white text-[#374151] hover:border-[#006665]'
                                          }`}
                                        >
                                          采纳
                                        </button>
                                        <button
                                          disabled={isFinalized}
                                          onClick={() => {
                                            setEditingKey(eKey);
                                            setEditDraft(displayVal);
                                          }}
                                          className="rounded border border-[#d1d5db] bg-white px-2 py-0.5 text-[11px] font-medium text-[#374151] hover:border-[#006665] disabled:opacity-50"
                                        >
                                          改值
                                        </button>
                                        <button
                                          disabled={isFinalized}
                                          onClick={() =>
                                            handleUpdateDecision(msg.id, proposal.id, c.id, 'reject')
                                          }
                                          className={`rounded border px-2 py-0.5 text-[11px] font-medium disabled:opacity-50 ${
                                            c.review_decision === 'reject'
                                              ? 'border-[#dc2626] bg-[#dc2626] text-white'
                                              : 'border-[#d1d5db] bg-white text-[#374151] hover:border-[#dc2626]'
                                          }`}
                                        >
                                          拒绝
                                        </button>
                                      </div>
                                    )}
                                  </div>

                                  {editingKey === eKey && (
                                    <div className="flex items-center gap-2 pt-1">
                                      <input
                                        value={editDraft}
                                        onChange={(e) => setEditDraft(e.target.value)}
                                        className="h-7 flex-1 rounded border border-[#d1d5db] px-2 text-xs"
                                      />
                                      <button
                                        onClick={() =>
                                          handleUpdateDecision(
                                            msg.id,
                                            proposal.id,
                                            c.id,
                                            'edit',
                                            editDraft,
                                          )
                                        }
                                        className="h-7 rounded bg-[#006665] px-2.5 text-xs text-white"
                                      >
                                        保存
                                      </button>
                                      <button
                                        onClick={() => setEditingKey(null)}
                                        className="h-7 rounded border border-[#d1d5db] px-2.5 text-xs text-[#4b5563]"
                                      >
                                        取消
                                      </button>
                                    </div>
                                  )}

                                  {/* 内嵌高亮原文证据区 */}
                                  {msg.activeEvidenceId === c.id && (
                                    <div className="rounded-md border border-[#b3e6e5] bg-[#e6f7f7] p-2.5 text-[11px] text-[#003e3d]">
                                      <div className="mb-1 font-semibold">
                                        原文摘录（{c.timestamp} · {c.speaker}）
                                      </div>
                                      <div>“{c.evidence_quote}”</div>
                                      <div className="mt-1 text-[#006665]">理由：{c.rationale}</div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 卡片底栏：确认写入 CRM */}
                        {proposal.changes.length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#f0f0f0] bg-[#fafafa] px-4 py-2.5">
                            <span className="tabular-nums text-[11px] text-[#6b7280]">
                              {msg.trace
                                ? `耗时 ${msg.trace.total_ms}ms · 降级 ${msg.trace.guard_stats.downgraded_count} 条 · AI 未直接写库`
                                : 'AI 未直接写库'}
                            </span>
                            <button
                              disabled={loading || isFinalized || unresolvedConflicts > 0}
                              onClick={() => handleCommit(msg)}
                              className="h-8 rounded-md bg-[#006665] px-3.5 text-xs font-medium text-white transition hover:bg-[#005251] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {isFinalized ? '已写入 CRM' : `确认写入 CRM（${readyCount} 项）`}
                            </button>
                          </div>
                        )}

                        {msg.commitNotice && (
                          <div className="border-t border-[#bbf7d0] bg-[#f0fdf4] px-4 py-2 text-xs text-[#166534]">
                            {msg.commitNotice}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-3 text-xs text-[#6b7280]">
                <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-xs font-semibold text-white">
                  星
                </div>
                <span>正在提取结构化变更并执行原文证据校验...</span>
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </main>

      {/* 底部固定输入框 */}
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-[#e5e7eb] bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-[860px]">
          <div className="flex items-end gap-2 rounded-xl border border-[#d1d5db] bg-white p-2 shadow-sm">
            <textarea
              rows={2}
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                setPendingScenarioId(undefined);
              }}
              onKeyDown={handleKeyDown}
              placeholder="粘贴会议转写稿（支持 [MM:SS] 说话人: 内容），按 Enter 发送生成提案，Shift+Enter 换行..."
              className="max-h-40 flex-1 resize-none border-0 bg-transparent px-2 py-1 text-sm text-[#111827] placeholder:text-[#9ca3af] focus:shadow-none"
            />
            <button
              onClick={handleSendFromInput}
              disabled={!inputText.trim() || loading}
              className="h-9 shrink-0 rounded-lg bg-[#006665] px-4 text-xs font-medium text-white transition hover:bg-[#005251] disabled:cursor-not-allowed disabled:opacity-40"
            >
              发送
            </button>
          </div>
          <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-[#9ca3af]">
            <span>
              当前线索：{activeOpp?.name ?? selectedOppId}
              {activeScenarioForOpp ? `（${activeScenarioForOpp.badge}）` : ''}
            </span>
            <span>AI 只生成提案，经你确认后才会写入 CRM</span>
          </div>
        </div>
      </div>

      {/* 「调试」折叠抽屉（收起重置、模拟并发冲突、故障开关、Trace、审计日志） */}
      {debugOpen && (
        <div className="fixed inset-0 z-30 flex justify-end bg-black/30">
          <div className="flex h-full w-full max-w-[460px] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-[#e5e7eb] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#111827]">调试与可观测面板</h2>
              <button
                onClick={() => setDebugOpen(false)}
                className="rounded border border-[#d1d5db] px-2.5 py-0.5 text-xs text-[#4b5563] hover:text-[#111827]"
              >
                关闭
              </button>
            </div>

            <div className="flex gap-1 border-b border-[#e5e7eb] px-5 pt-2">
              {(
                [
                  ['controls', '调试开关'],
                  ['trace', `Trace (${traces.length})`],
                  ['audit', `审计日志 (${auditLogs.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setDebugTab(key)}
                  className={`border-b-2 px-3 py-2 text-xs font-medium ${
                    debugTab === key
                      ? 'border-[#006665] text-[#006665]'
                      : 'border-transparent text-[#6b7280]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 text-xs">
              {debugToast && (
                <div className="mb-3 rounded border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-2 text-[#166534]">
                  {debugToast}
                </div>
              )}

              {debugTab === 'controls' && (
                <div className="space-y-4">
                  <div>
                    <label className="mb-1 block font-medium text-[#374151]">关联 CRM 线索</label>
                    <select
                      value={selectedOppId}
                      onChange={(e) => setSelectedOppId(e.target.value)}
                      className="h-9 w-full rounded-md border border-[#d1d5db] px-2.5 text-xs"
                    >
                      {opportunities.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block font-medium text-[#374151]">故障注入开关</label>
                    <select
                      aria-label="故障开关"
                      value={faultMode}
                      onChange={(e) => setFaultMode(e.target.value as FaultMode)}
                      className="h-9 w-full rounded-md border border-[#d1d5db] px-2.5 text-xs"
                    >
                      <option value="none">正常模式</option>
                      <option value="fake_explicit">注入伪造 explicit 摘录（测试自动降级）</option>
                      <option value="timeout">模拟 AI 超时</option>
                      <option value="outage">模拟 AI 服务宕机</option>
                    </select>
                  </div>

                  <div className="space-y-2 border-t border-[#f0f0f0] pt-4">
                    <button
                      onClick={handleSimulateConcurrentEdit}
                      className="h-9 w-full rounded-md border border-[#fca5a5] bg-[#fef2f2] font-medium text-[#b91c1c] hover:bg-[#fee2e2]"
                    >
                      模拟同事并发修改 CRM（线索 X9-3019）
                    </button>
                    <button
                      onClick={handleResetAll}
                      className="h-9 w-full rounded-md border border-[#d1d5db] bg-white font-medium text-[#374151] hover:bg-[#f9fafb]"
                    >
                      重置运行时数据
                    </button>
                  </div>
                </div>
              )}

              {debugTab === 'trace' && (
                <div className="space-y-2.5">
                  {traces.length === 0 ? (
                    <p className="text-[#6b7280]">暂无 Trace 记录。</p>
                  ) : (
                    traces.map((t) => (
                      <div key={t.trace_id} className="rounded-lg border border-[#e5e7eb] p-3">
                        <div className="mb-1 flex justify-between">
                          <strong>{t.trace_id}</strong>
                          <span className="tabular-nums text-[#6b7280]">{t.total_ms} ms</span>
                        </div>
                        <div className="text-[#4b5563]">
                          {t.provider} ({t.model_name}) · fault: {t.fault_mode}
                        </div>
                        <div className="tabular-nums text-[#6b7280]">
                          raw: {t.guard_stats.raw_count} · downgraded:{' '}
                          {t.guard_stats.downgraded_count}
                        </div>
                        {t.error && <div className="mt-1 text-[#b91c1c]">{t.error}</div>}
                      </div>
                    ))
                  )}
                </div>
              )}

              {debugTab === 'audit' && (
                <div className="space-y-2.5">
                  {auditLogs.length === 0 ? (
                    <p className="text-[#6b7280]">暂无审计日志。</p>
                  ) : (
                    auditLogs.map((log) => (
                      <div key={log.id} className="rounded-lg border border-[#e5e7eb] p-3">
                        <div className="mb-1 flex justify-between">
                          <span className="font-medium text-[#006665]">{log.action}</span>
                          <span className="tabular-nums text-[#6b7280]">
                            {log.timestamp.slice(11, 19)}
                          </span>
                        </div>
                        <p className="text-[#374151]">{log.detail}</p>
                        <div className="mt-1 text-[11px] text-[#9ca3af]">actor: {log.actor}</div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

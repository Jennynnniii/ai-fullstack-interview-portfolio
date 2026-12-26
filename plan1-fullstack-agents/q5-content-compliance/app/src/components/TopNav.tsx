"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Bug, MessageSquarePlus, RotateCcw, X } from "lucide-react";
import type { CheckTrace, FaultMode } from "@/lib/core/schemas";

interface TopNavProps {
  onNewChat?: () => void;
  aiOffline?: boolean;
  onToggleAiOffline?: (val: boolean) => void;
  faultMode?: FaultMode;
  onChangeFaultMode?: (mode: FaultMode) => void;
  latestTrace?: CheckTrace | null;
  onResetData?: () => void;
}

export function TopNav({
  onNewChat,
  aiOffline = false,
  onToggleAiOffline,
  faultMode = "none",
  onChangeFaultMode,
  latestTrace,
  onResetData,
}: TopNavProps) {
  const pathname = usePathname();
  const [debugOpen, setDebugOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 h-14 border-b border-gray-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-full max-w-[1120px] items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#006665] text-xs font-semibold text-white">
            云
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-gray-900">
            星云数智 · 合规审查助手
          </span>
        </Link>

        <nav className="flex items-center gap-1" aria-label="主导航">
          {pathname === "/" && onNewChat ? (
            <button
              type="button"
              onClick={onNewChat}
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              新对话
            </button>
          ) : (
            <Link
              href="/"
              className="inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
            >
              新对话
            </Link>
          )}

          <Link
            href="/health"
            className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition ${
              pathname === "/health"
                ? "bg-[#e6f4f3] text-[#006665]"
                : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            }`}
          >
            规则健康
          </Link>

          <Link
            href="/eval"
            className={`inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium transition ${
              pathname === "/eval"
                ? "bg-[#e6f4f3] text-[#006665]"
                : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            }`}
          >
            评测报告
          </Link>

          <div className="relative ml-1">
            <button
              type="button"
              onClick={() => setDebugOpen((v) => !v)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition ${
                aiOffline || faultMode !== "none"
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900"
              }`}
            >
              <Bug className="h-3.5 w-3.5" />
              调试
              {(aiOffline || faultMode !== "none") && (
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              )}
            </button>

            {debugOpen && (
              <div className="fixed right-4 top-16 z-50 w-80 rounded-xl border border-gray-200 bg-white p-4 shadow-lg sm:absolute sm:right-0 sm:top-10">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-gray-900">调试与故障模拟</span>
                  <button
                    type="button"
                    onClick={() => setDebugOpen(false)}
                    className="rounded p-0.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                    aria-label="关闭调试面板"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  {onToggleAiOffline && (
                    <label className="flex cursor-pointer items-center justify-between rounded-lg border border-gray-100 bg-gray-50 px-3 py-2">
                      <span className="text-gray-700">模拟 AI 离线（仅 L1 兜底）</span>
                      <input
                        type="checkbox"
                        checked={aiOffline}
                        onChange={(e) => onToggleAiOffline(e.target.checked)}
                        className="accent-[#006665]"
                      />
                    </label>
                  )}

                  {onChangeFaultMode && (
                    <div className="space-y-1">
                      <span className="text-[11px] text-gray-500">故障注入模式</span>
                      <select
                        value={faultMode}
                        onChange={(e) => onChangeFaultMode(e.target.value as FaultMode)}
                        aria-label="故障注入模式"
                        className="w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs text-gray-800 focus:border-[#006665] focus:outline-none"
                      >
                        <option value="none">正常（在线审查）</option>
                        <option value="offline">AI 离线（fail-closed）</option>
                        <option value="timeout">模拟 L2 超时</option>
                        <option value="malformed_json">模拟畸形 JSON 输出</option>
                        <option value="try_exempt_hardline">模拟尝试豁免硬红线</option>
                      </select>
                    </div>
                  )}

                  {latestTrace && (
                    <div className="space-y-1 rounded-lg border border-gray-100 bg-gray-50 p-2.5 font-mono text-[10px] leading-4 text-gray-600">
                      <div className="font-sans text-[11px] font-medium text-gray-700">最近一次 Trace</div>
                      <div>provider: {latestTrace.provider} ({latestTrace.model})</div>
                      <div>
                        total: {latestTrace.nodeTimingsMs.total}ms (L1 {latestTrace.nodeTimingsMs.l1Rules}ms / L2 {latestTrace.nodeTimingsMs.l2Ai}ms)
                      </div>
                      <div>tokens: {latestTrace.tokens.total} | drops: {latestTrace.guardDropCount}</div>
                      <div>fallback: {latestTrace.fallbackReason}</div>
                    </div>
                  )}

                  {onResetData && (
                    <button
                      type="button"
                      onClick={() => {
                        onResetData();
                        setDebugOpen(false);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 transition hover:bg-gray-50 hover:text-gray-900"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      重置本地统计与白名单
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </nav>
      </div>
    </header>
  );
}

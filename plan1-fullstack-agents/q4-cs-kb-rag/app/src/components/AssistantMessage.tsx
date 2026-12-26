"use client";

import { useState } from "react";
import type { AskResponse } from "@/lib/core/types";

interface AssistantMessageProps {
  result: AskResponse;
  onToast: (msg: string) => void;
}

export function AssistantMessage({ result, onToast }: AssistantMessageProps) {
  const [activeCite, setActiveCite] = useState<number | null>(null);
  const [showTrace, setShowTrace] = useState(false);
  const [gapReported, setGapReported] = useState(false);
  const [voted, setVoted] = useState<"upvote" | "downvote" | null>(null);
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState("");

  const isRefused = result.status === "refused";
  const isLayer3 = result.refusalLayer === "layer3_citation_guard";

  const activeChunk =
    activeCite !== null
      ? result.citations.find((c) => c.index === activeCite) ?? null
      : null;

  async function handleCopyScript() {
    if (!result.customerScript) return;
    await navigator.clipboard?.writeText(result.customerScript).catch(() => {});
    fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        traceId: result.traceId,
        query: result.trace.query,
        type: "copy_script",
      }),
    }).catch(() => {});
    onToast("已复制纯净对外话术");
  }

  async function handleVote(type: "upvote" | "downvote", voteReason?: string) {
    setVoted(type);
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        traceId: result.traceId,
        query: result.trace.query,
        type,
        reason: voteReason?.trim() || undefined,
      }),
    }).catch(() => {});
    if (type === "downvote") setShowReason(false);
    onToast(type === "upvote" ? "已记录点赞" : "已记录点踩");
  }

  async function handleReportGap() {
    const res = await fetch("/api/gaps", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        query: result.trace.query,
        refusalLayer: result.refusalLayer,
        traceId: result.traceId,
      }),
    });
    if (res.ok) {
      setGapReported(true);
      onToast("已上报知识缺口工单（open）");
    }
  }

  const renderAnnotatedText = (text: string) => {
    const parts = text.split(/(\[\d+\])/g);
    return parts.map((part, i) => {
      const m = part.match(/^\[(\d+)\]$/);
      if (!m) return <span key={i}>{part}</span>;
      const idx = Number(m[1]);
      const selected = activeCite === idx;
      return (
        <button
          key={i}
          type="button"
          onClick={() => setActiveCite(selected ? null : idx)}
          className={`inline-flex items-center justify-center align-super text-[11px] font-semibold px-1.5 h-[18px] mx-0.5 rounded-full border transition-colors ${
            selected
              ? "bg-[#006665] text-white border-[#006665]"
              : "bg-[#e6f4f3] text-[#006665] border-[#b3e6e5] hover:bg-[#006665] hover:text-white"
          }`}
          title={`展开引用原文 [${idx}]`}
        >
          [{idx}]
        </button>
      );
    });
  };

  return (
    <div className="flex items-start gap-3">
      <div className="w-7 h-7 rounded-lg bg-[#006665] text-white flex items-center justify-center text-[11px] font-bold shrink-0 mt-0.5">
        AI
      </div>

      <div className="flex-1 min-w-0 space-y-2.5">
        <div
          className={`rounded-2xl rounded-tl-sm px-4 py-3.5 border shadow-[0_1px_2px_rgba(0,0,0,0.03)] space-y-3 ${
            isRefused
              ? isLayer3
                ? "bg-red-50/70 border-red-200"
                : "bg-amber-50/70 border-amber-200"
              : "bg-white border-gray-200"
          }`}
        >
          {/* 顶部轻标签 */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {!isRefused && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                已验证 · {result.citations.length} 条引用
              </span>
            )}
            {result.trace.lookupHit && (
              <span className="px-2 py-0.5 rounded-full bg-[#e6f4f3] text-[#006665] border border-[#b3e6e5] mono">
                精确表命中: {result.trace.lookupHit}
              </span>
            )}
            {isRefused && (
              <span
                className={`px-2 py-0.5 rounded-full border font-medium mono ${
                  isLayer3
                    ? "bg-red-100 text-red-700 border-red-200"
                    : "bg-amber-100 text-amber-800 border-amber-200"
                }`}
              >
                {result.refusalLayer}
              </span>
            )}
          </div>

          {/* 回答正文 */}
          <div className="text-[14.5px] leading-[24px] text-gray-800">
            {isRefused ? (
              <div className="space-y-1">
                <div className="font-medium text-gray-900">
                  不知道，当前生效知识库不足以回答该问题。
                </div>
                <p className="text-[13px] text-gray-600">{result.answer}</p>
              </div>
            ) : (
              renderAnnotatedText(result.answer)
            )}
          </div>

          {/* 展开的引用原文卡片 */}
          {activeChunk && (
            <div className="rounded-xl bg-[#f7f7f8] border border-gray-200 p-3.5 text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-gray-900">
                  [{activeChunk.index}] {activeChunk.title} · {activeChunk.heading}
                </span>
                <span className="mono text-[11px] text-gray-500">
                  {activeChunk.version || "dify"} · BM25:{" "}
                  {activeChunk.bm25Normalized.toFixed(2)} · SEM:{" "}
                  {activeChunk.semanticScore.toFixed(2)}
                </span>
              </div>
              <p className="text-[13px] leading-[20px] text-gray-700">
                {activeChunk.snippet}
              </p>
              <div className="flex items-center justify-between pt-1 text-[11px] text-gray-400 mono">
                <span>{activeChunk.chunkId}</span>
                <button
                  type="button"
                  onClick={() => setActiveCite(null)}
                  className="text-[#006665] hover:underline font-sans"
                >
                  收起原文
                </button>
              </div>
            </div>
          )}

          {/* 气泡内快捷操作 */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-gray-100">
            {!isRefused ? (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyScript}
                    className="h-7 px-3 text-xs font-medium rounded-full bg-[#006665] text-white hover:bg-[#0a7f7e] transition-colors"
                  >
                    复制纯净对外话术
                  </button>
                  {result.citations.map((c) => (
                    <button
                      key={c.chunkId}
                      type="button"
                      onClick={() =>
                        setActiveCite(activeCite === c.index ? null : c.index)
                      }
                      className={`h-7 px-2.5 text-[11px] rounded-full border transition-colors ${
                        activeCite === c.index
                          ? "bg-[#e6f4f3] text-[#006665] border-[#006665] font-medium"
                          : "bg-white text-gray-600 border-gray-200 hover:border-[#006665] hover:text-[#006665]"
                      }`}
                    >
                      出处 [{c.index}]
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleVote("upvote")}
                    className={`h-7 px-2 text-xs rounded-full border transition-colors ${
                      voted === "upvote"
                        ? "border-[#006665] bg-[#e6f4f3] text-[#006665]"
                        : "border-transparent text-gray-500 hover:bg-gray-100"
                    }`}
                  >
                    有帮助
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowReason((v) => !v)}
                    className={`h-7 px-2 text-xs rounded-full border transition-colors ${
                      voted === "downvote"
                        ? "border-amber-400 bg-amber-50 text-amber-800"
                        : "border-transparent text-gray-500 hover:bg-gray-100"
                    }`}
                  >
                    需改进
                  </button>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between w-full">
                <span className="text-[11px] text-gray-500">
                  可将此问题纳入补文档闭环
                </span>
                <button
                  type="button"
                  onClick={handleReportGap}
                  disabled={gapReported}
                  className="h-7 px-3 text-xs font-medium rounded-full bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 disabled:opacity-60 transition-colors"
                >
                  {gapReported ? "已上报知识缺口（open）" : "一键上报知识缺口"}
                </button>
              </div>
            )}
          </div>

          {showReason && (
            <div className="flex gap-2 pt-1">
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="可选：填写改进原因"
                className="flex-1 h-7 px-2.5 text-xs border border-gray-200 rounded-md outline-none focus:border-[#006665]"
              />
              <button
                type="button"
                onClick={() => handleVote("downvote", reason)}
                className="h-7 px-3 text-xs rounded-md bg-amber-600 text-white hover:bg-amber-700"
              >
                提交
              </button>
            </div>
          )}
        </div>

        {/* 气泡底部默认折叠的一行 Trace 小字 */}
        <div className="px-1">
          <button
            type="button"
            onClick={() => setShowTrace((v) => !v)}
            className="text-[11px] text-gray-400 hover:text-[#006665] mono transition-colors"
          >
            {result.trace.provider} · {result.trace.latencyMs}ms · llmCalled=
            {String(result.trace.llmCalled)} · 召回 {result.retrievedChunks.length}{" "}
            片段 · {showTrace ? "收起详情 ▲" : "查看 Trace ▼"}
          </button>

          {showTrace && (
            <div className="mt-2 rounded-xl bg-white border border-gray-200 p-3.5 text-[11px] space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-2 rounded bg-[#f7f7f8]">
                  <div className="text-gray-400">模型</div>
                  <div className="mono text-gray-800 break-all">
                    {result.trace.model}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#f7f7f8]">
                  <div className="text-gray-400">耗时 (总/检索/LLM)</div>
                  <div className="mono text-gray-800">
                    {result.trace.latencyMs}/{result.trace.retrievalMs}/
                    {result.trace.llmMs}ms
                  </div>
                </div>
                <div className="p-2 rounded bg-[#f7f7f8]">
                  <div className="text-gray-400">Token (入/出)</div>
                  <div className="mono text-gray-800">
                    {result.trace.promptTokens}/{result.trace.completionTokens}
                  </div>
                </div>
                <div className="p-2 rounded bg-[#f7f7f8]">
                  <div className="text-gray-400">守卫 / 过滤过期</div>
                  <div className="mono text-gray-800">
                    {result.trace.guardTriggered ? "INTERCEPTED" : "PASS"} /{" "}
                    {result.trace.filteredOutChunksCount}
                  </div>
                </div>
              </div>
              {result.trace.guardReason && (
                <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-800">
                  原因：{result.trace.guardReason}
                </div>
              )}
              {result.retrievedChunks.length > 0 && (
                <div className="space-y-1">
                  <div className="text-gray-500 font-medium">
                    召回片段列表（{result.retrievedChunks.length}）
                  </div>
                  {result.retrievedChunks.map((ch) => (
                    <div
                      key={ch.chunkId}
                      className="flex flex-wrap justify-between gap-1 text-gray-600 mono border-t border-gray-100 pt-1"
                    >
                      <span>
                        {ch.title} ({ch.version || "dify"})
                      </span>
                      <span>
                        BM25:{ch.bm25Normalized.toFixed(2)} · SEM:
                        {ch.semanticScore.toFixed(2)} · RRF:
                        {ch.rrfScore.toFixed(4)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

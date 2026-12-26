"use client";

import type { AskResponse } from "@/lib/core/types";
import { useState } from "react";

interface AnswerPanelProps {
  result: AskResponse;
  activeCiteIndex: number;
  onSelectCite: (idx: number) => void;
  onToast: (msg: string) => void;
}

export function AnswerPanel({
  result,
  activeCiteIndex,
  onSelectCite,
  onToast,
}: AnswerPanelProps) {
  const [gapReported, setGapReported] = useState(false);
  const [voted, setVoted] = useState<"upvote" | "downvote" | null>(null);
  const [showDownvoteReason, setShowDownvoteReason] = useState(false);
  const [downvoteReason, setDownvoteReason] = useState("");

  const isLayer3 = result.refusalLayer === "layer3_citation_guard";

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
    onToast("已复制无角标对外话术");
  }

  async function handleVote(type: "upvote" | "downvote", reason?: string) {
    setVoted(type);
    await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        traceId: result.traceId,
        query: result.trace.query,
        type,
        reason: reason?.trim() || undefined,
      }),
    }).catch(() => {});
    if (type === "downvote") setShowDownvoteReason(false);
    onToast(type === "upvote" ? "已记录点赞信号" : "已记录点踩信号");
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
      onToast("已一键上报知识缺口工单（状态：open）");
    }
  }

  const renderAnnotatedText = (text: string) => {
    const parts = text.split(/(\[\d+\])/g);
    return parts.map((part, i) => {
      const m = part.match(/^\[(\d+)\]$/);
      if (!m) return <span key={i}>{part}</span>;
      const idx = Number(m[1]);
      const isActive = activeCiteIndex === idx;
      return (
        <button
          key={i}
          type="button"
          onClick={() => onSelectCite(idx)}
          className={`inline-flex items-center justify-center align-super text-[11px] font-semibold px-1.5 h-[18px] mx-0.5 rounded-full border transition-colors duration-100 ${
            isActive
              ? "bg-accent text-white border-accent"
              : "bg-accent-soft text-accent border-accent-border hover:bg-accent hover:text-white"
          }`}
          title={`查看引用片段 [${idx}]`}
        >
          [{idx}]
        </button>
      );
    });
  };

  if (result.status === "answered") {
    return (
      <div className="border border-line-light border-l-[3px] border-l-accent rounded-[4px] p-5 bg-surface space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line-light">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium px-2 py-0.5 rounded-[2px] bg-ok-bg text-ok border border-ok-border">
              已验证回答 · {result.citations.length} 条引用
            </span>
            {result.trace.lookupHit && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-[2px] bg-accent-soft text-accent border border-accent-border mono">
                精确表命中: {result.trace.lookupHit}
              </span>
            )}
          </div>
          <span className="text-xs text-muted mono">
            {result.trace.latencyMs}ms · llmCalled={String(result.trace.llmCalled)}
          </span>
        </div>

        <div className="text-[14px] leading-[24px] text-ink">
          {renderAnnotatedText(result.answer)}
        </div>

        {result.customerScript && (
          <div className="bg-bg-hover border border-line-light rounded-[4px] p-3.5">
            <div className="text-xs text-muted mb-1 font-medium">
              对外话术预览（已剥离角标）
            </div>
            <p className="text-[13px] leading-[21px] text-ink-body">
              {result.customerScript}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line-light">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleVote("upvote")}
              className={`h-8 px-3 text-xs border rounded-[4px] transition-colors duration-100 ${
                voted === "upvote"
                  ? "border-accent bg-accent-soft text-accent font-medium"
                  : "border-line bg-surface text-ink-body hover:border-accent hover:text-accent"
              }`}
            >
              有帮助
            </button>
            <button
              type="button"
              onClick={() => setShowDownvoteReason((v) => !v)}
              className={`h-8 px-3 text-xs border rounded-[4px] transition-colors duration-100 ${
                voted === "downvote"
                  ? "border-warn bg-warn-bg text-warn-text font-medium"
                  : "border-line bg-surface text-ink-body hover:border-warn hover:text-warn-text"
              }`}
            >
              需改进
            </button>
          </div>
          <button
            type="button"
            onClick={handleCopyScript}
            className="h-8 px-4 text-xs font-medium bg-accent text-white rounded-[4px] hover:bg-accent-hover active:bg-accent-active transition-colors duration-100"
          >
            复制对外话术（去角标）
          </button>
        </div>

        {showDownvoteReason && (
          <div className="flex gap-2 pt-1">
            <input
              value={downvoteReason}
              onChange={(e) => setDownvoteReason(e.target.value)}
              placeholder="可选：填写点踩原因（如答非所问、口径过时）"
              className="flex-1 h-8 px-3 text-xs border border-line rounded-[4px] outline-none focus:border-accent focus:shadow-focus"
            />
            <button
              type="button"
              onClick={() => handleVote("downvote", downvoteReason)}
              className="h-8 px-3 text-xs font-medium rounded-[4px] bg-warn text-white hover:opacity-90"
            >
              提交反馈
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`border rounded-[4px] border-l-[3px] p-5 space-y-3 ${
        isLayer3
          ? "border-err-border border-l-err bg-err-bg"
          : "border-warn-border border-l-warn bg-warn-bg"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-black/5">
        <span
          className={`text-xs font-medium px-2 py-0.5 rounded-[2px] border mono ${
            isLayer3
              ? "bg-surface text-err-text border-err-border"
              : "bg-surface text-warn-text border-warn-border"
          }`}
        >
          {result.refusalLayer}
        </span>
        <span className="text-xs text-muted mono">
          {result.trace.latencyMs}ms · llmCalled={String(result.trace.llmCalled)}
        </span>
      </div>

      <div className="text-[14px] font-medium text-ink">
        不知道，当前生效知识库不足以回答该问题。
      </div>
      <p className="text-[13px] leading-[21px] text-ink-body">{result.answer}</p>

      <div className="pt-1 flex justify-end">
        <button
          type="button"
          onClick={handleReportGap}
          disabled={gapReported}
          className="h-8 px-4 text-xs font-medium rounded-[4px] border border-warn-border bg-surface text-warn-text hover:bg-warn-bg disabled:opacity-65 transition-colors duration-100"
        >
          {gapReported ? "已上报知识缺口（open）" : "一键上报知识缺口"}
        </button>
      </div>
    </div>
  );
}

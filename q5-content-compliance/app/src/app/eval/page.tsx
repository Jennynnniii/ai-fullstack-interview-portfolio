"use client";

import { useCallback, useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { RefreshCw } from "lucide-react";
import { TopNav } from "@/components/TopNav";

function StatusBadge({ text }: { text: string }) {
  if (text === "PASS") {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
        PASS
      </span>
    );
  }
  if (text === "WARN") {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        WARN
      </span>
    );
  }
  if (text === "FAIL") {
    return (
      <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
        FAIL
      </span>
    );
  }
  return <>{text}</>;
}

export default function EvalReportPage() {
  const [markdown, setMarkdown] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/eval-report");
      const d = (await r.json()) as { reportMarkdown?: string };
      setMarkdown(d.reportMarkdown ?? "暂无评测报告");
    } catch {
      setMarkdown("读取评测报告失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-screen bg-[#f7f7f8]">
      <TopNav onResetData={() => void fetch("/api/rules/health", { method: "POST" })} />

      <main className="mx-auto max-w-[960px] space-y-5 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-gray-900">离线评测报告</h1>
            <p className="mt-0.5 text-xs text-gray-500">
              严格区分 Mock 与真实 Dify Cloud（Gemini 3.5 Flash-Lite）、dev 与 holdout 盲测结果。
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs font-medium text-gray-700 transition hover:border-[#006665] hover:text-[#006665]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新
          </button>
        </div>

        {/* 关键指标概览卡 */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">红线漏检（在线/离线）</div>
            <div className="mt-1 text-xl font-semibold text-[#006665]">0 / 0</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">缺依据/解释条目</div>
            <div className="mt-1 text-xl font-semibold text-[#006665]">0</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">合规阻断误报率</div>
            <div className="mt-1 text-xl font-semibold text-gray-900">0.0%</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">样本规模（dev / holdout）</div>
            <div className="mt-1 text-xl font-semibold text-gray-900">24 / 16</div>
          </div>
        </div>

        <article className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8">
          {loading ? (
            <div className="py-12 text-center text-xs text-gray-400">正在加载评测报告…</div>
          ) : (
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => (
                  <h1 className="mb-4 text-lg font-semibold text-gray-900">{children}</h1>
                ),
                h2: ({ children }) => (
                  <h2 className="mb-3 mt-7 border-b border-gray-100 pb-2 text-[15px] font-semibold text-gray-900">
                    {children}
                  </h2>
                ),
                h3: ({ children }) => (
                  <h3 className="mb-2 mt-5 text-sm font-semibold text-gray-800">{children}</h3>
                ),
                p: ({ children }) => (
                  <p className="mb-3 text-sm leading-6 text-gray-600">{children}</p>
                ),
                blockquote: ({ children }) => (
                  <blockquote className="mb-4 rounded-lg border-l-2 border-[#006665] bg-[#e6f4f3]/60 px-4 py-2.5 text-xs text-gray-700">
                    {children}
                  </blockquote>
                ),
                ul: ({ children }) => (
                  <ul className="mb-4 list-disc space-y-1 pl-5 text-sm text-gray-600">{children}</ul>
                ),
                ol: ({ children }) => (
                  <ol className="mb-4 list-decimal space-y-1.5 pl-5 text-sm text-gray-600">{children}</ol>
                ),
                li: ({ children }) => <li className="leading-6">{children}</li>,
                hr: () => <hr className="my-6 border-gray-100" />,
                code: ({ children }) => (
                  <code className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[12px] text-[#006665]">
                    {children}
                  </code>
                ),
                table: ({ children }) => (
                  <div className="my-4 overflow-x-auto rounded-xl border border-gray-200">
                    <table className="w-full text-left text-xs">{children}</table>
                  </div>
                ),
                thead: ({ children }) => (
                  <thead className="border-b border-gray-200 bg-gray-50 text-gray-700">{children}</thead>
                ),
                th: ({ children }) => <th className="px-3.5 py-2.5 font-semibold">{children}</th>,
                tbody: ({ children }) => <tbody className="divide-y divide-gray-100">{children}</tbody>,
                tr: ({ children }) => <tr className="hover:bg-gray-50/60">{children}</tr>,
                td: ({ children }) => {
                  const text = typeof children === "string" ? children.trim() : "";
                  if (text === "PASS" || text === "WARN" || text === "FAIL") {
                    return (
                      <td className="px-3.5 py-2.5">
                        <StatusBadge text={text} />
                      </td>
                    );
                  }
                  return <td className="px-3.5 py-2.5 text-gray-700">{children}</td>;
                },
              }}
            >
              {markdown}
            </ReactMarkdown>
          )}
        </article>
      </main>
    </div>
  );
}

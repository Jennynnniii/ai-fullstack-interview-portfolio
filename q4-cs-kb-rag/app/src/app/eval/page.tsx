"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function renderStatusBadge(text: string) {
  const trimmed = text.trim();
  if (trimmed === "PASS") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        PASS
      </span>
    );
  }
  if (trimmed === "FAIL") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
        FAIL
      </span>
    );
  }
  return null;
}

export default function EvalPage() {
  const [report, setReport] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/eval")
      .then((r) => r.json())
      .then((d) => setReport(d.report ?? null))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="max-w-[1040px] w-full mx-auto px-5 py-8 space-y-6">
      {/* 顶部摘要与修复对比卡片 */}
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">离线评测报告</h1>
          <p className="text-xs text-gray-500 mt-1">
            数据来源：<span className="mono">eval/report.md</span>（严格区分 Mock 管道验证与真实 Dify Cloud + Gemini 评测）
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="text-xs text-gray-500">引用不变量（3 项）</div>
            <div className="text-2xl font-semibold text-[#006665] mt-1 mono">
              0 / 0 / 0
            </div>
            <div className="text-[11px] text-gray-400 mt-1">
              Mock 与真实 Dify 均零违规
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="text-xs text-gray-500">第③层误拦修复对比</div>
            <div className="text-2xl font-semibold text-[#006665] mt-1 mono">
              14/36 → 1/36
            </div>
            <div className="text-[11px] text-emerald-600 mt-1">
              误拦下降 93%，硬约束未放松
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="text-xs text-gray-500">Dify Holdout 可答准确率</div>
            <div className="text-2xl font-semibold text-[#006665] mt-1 mono">
              8 / 8 (100%)
            </div>
            <div className="text-[11px] text-gray-400 mt-1">
              总通过 10/12（2 条负例均成功拒答）
            </div>
          </div>
          <div className="bg-white border border-gray-200 rounded-xl p-4">
            <div className="text-xs text-gray-500">Mock vs Dify P95 延迟</div>
            <div className="text-lg font-semibold text-gray-900 mt-1.5 mono">
              2ms / 4443ms
            </div>
            <div className="text-[11px] text-gray-400 mt-1">
              均低于预算（200ms / 8000ms）
            </div>
          </div>
        </div>
      </div>

      {/* 正式 Markdown 渲染区 */}
      <article className="bg-white border border-gray-200 rounded-xl p-6 sm:p-8 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        {loading && (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-gray-500">
            <span className="b-spin" />
            正在加载评测报告…
          </div>
        )}
        {!loading && !report && (
          <p className="text-sm text-gray-500">
            尚未生成评测报告，请在 <span className="mono">app/</span> 目录运行{" "}
            <span className="mono">npm run eval</span>。
          </p>
        )}
        {!loading && report && (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              h1: ({ children }) => (
                <h1 className="text-xl font-semibold text-gray-900 pb-3 mb-4 border-b border-gray-200">
                  {children}
                </h1>
              ),
              h2: ({ children }) => (
                <h2 className="text-base font-semibold text-gray-900 mt-8 mb-3 flex items-center gap-2">
                  <span className="inline-block w-1 h-4 rounded-full bg-[#006665]" />
                  <span>{children}</span>
                </h2>
              ),
              h3: ({ children }) => (
                <h3 className="text-sm font-semibold text-gray-800 mt-5 mb-2.5">
                  {children}
                </h3>
              ),
              p: ({ children }) => (
                <p className="text-[13.5px] leading-[22px] text-gray-700 mb-3">
                  {children}
                </p>
              ),
              ul: ({ children }) => (
                <ul className="list-disc pl-5 space-y-1.5 text-[13.5px] text-gray-700 mb-4">
                  {children}
                </ul>
              ),
              blockquote: ({ children }) => (
                <blockquote className="border-l-4 border-[#006665] bg-[#e6f4f3]/60 rounded-r-lg px-4 py-3 my-4 text-gray-700">
                  {children}
                </blockquote>
              ),
              hr: () => <hr className="my-6 border-gray-100" />,
              table: ({ children }) => (
                <div className="overflow-x-auto my-4 border border-gray-200 rounded-lg">
                  <table className="w-full border-collapse text-left text-[13px]">
                    {children}
                  </table>
                </div>
              ),
              thead: ({ children }) => (
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700">
                  {children}
                </thead>
              ),
              tbody: ({ children }) => (
                <tbody className="divide-y divide-gray-100 [&>tr:nth-child(even)]:bg-gray-50/50">
                  {children}
                </tbody>
              ),
              th: ({ children }) => (
                <th className="px-3.5 py-2.5 font-semibold text-xs whitespace-nowrap">
                  {children}
                </th>
              ),
              td: ({ children }) => {
                const raw = typeof children === "string" ? children : "";
                const badge = renderStatusBadge(raw);
                return (
                  <td className="px-3.5 py-2.5 text-gray-700 align-top">
                    {badge ?? children}
                  </td>
                );
              },
              code: ({ children }) => (
                <code className="mono text-[12px] px-1.5 py-0.5 rounded bg-gray-100 text-[#006665]">
                  {children}
                </code>
              ),
            }}
          >
            {report}
          </ReactMarkdown>
        )}
      </article>
    </div>
  );
}

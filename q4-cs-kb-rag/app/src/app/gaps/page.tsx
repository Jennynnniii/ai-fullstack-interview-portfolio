"use client";

import { useEffect, useState } from "react";
import type { GapTicket, GapTicketStatus } from "@/lib/core/types";

export default function GapsPage() {
  const [tickets, setTickets] = useState<GapTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadTickets() {
    setLoading(true);
    try {
      const res = await fetch("/api/gaps");
      const data = await res.json();
      if (res.ok) setTickets(data.tickets ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTickets();
  }, []);

  async function updateStatus(id: string, status: GapTicketStatus) {
    setError(null);
    const res = await fetch("/api/gaps", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "状态更新失败");
      return;
    }
    await loadTickets();
  }

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-4">
      <div className="bg-surface border border-line-light rounded-[4px] shadow-card px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-[16px] font-medium text-ink">
            知识缺口工单（GapTicket）
          </h1>
          <p className="text-xs text-muted mt-0.5">
            状态机：<span className="mono">open → triaged → resolved / dismissed</span>
          </p>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-[2px] bg-warn-bg text-warn-text border border-warn-border font-medium">
          共 {tickets.length} 条
        </span>
      </div>

      {error && (
        <div className="p-3 rounded-[4px] bg-err-bg border border-err-border text-xs text-err-text">
          {error}
        </div>
      )}

      <div className="bg-surface border border-line-light rounded-[4px] shadow-card overflow-hidden">
        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-xs text-muted">
            <span className="b-spin" />
            加载中…
          </div>
        ) : tickets.length === 0 ? (
          <div className="p-12 text-center text-sm text-muted">
            暂无知识缺口工单。在问答工作台遇到拒答时，点击「一键上报知识缺口」即可创建。
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-bg-hover border-b border-line-light h-12 text-xs font-medium text-ink-body">
                <th className="px-4">工单编号</th>
                <th className="px-4">缺口提问</th>
                <th className="px-4">拒答层级</th>
                <th className="px-4">状态</th>
                <th className="px-4 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-light text-[13px]">
              {tickets.map((t) => (
                <tr key={t.id} className="h-[54px] hover:bg-bg-hover">
                  <td className="px-4 mono text-xs font-medium text-ink">
                    {t.id}
                  </td>
                  <td className="px-4 text-ink">
                    <div>{t.query}</div>
                    <div className="text-[11px] text-muted mono">
                      {t.createdAt.slice(0, 19).replace("T", " ")}
                    </div>
                  </td>
                  <td className="px-4">
                    <span className="text-xs px-2 py-0.5 rounded-[2px] bg-warn-bg text-warn-text border border-warn-border mono">
                      {t.refusalLayer}
                    </span>
                  </td>
                  <td className="px-4">
                    <span className="text-xs px-2 py-0.5 rounded-[2px] bg-bg-hover border border-line mono text-ink-body">
                      {t.status}
                    </span>
                  </td>
                  <td className="px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      {t.status === "open" && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateStatus(t.id, "triaged")}
                            className="h-7 px-2.5 text-xs border border-accent text-accent rounded-[4px] hover:bg-accent-soft"
                          >
                            认领归类
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStatus(t.id, "dismissed")}
                            className="h-7 px-2.5 text-xs border border-line text-muted rounded-[4px] hover:text-ink"
                          >
                            忽略
                          </button>
                        </>
                      )}
                      {t.status === "triaged" && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateStatus(t.id, "resolved")}
                            className="h-7 px-2.5 text-xs bg-accent text-white rounded-[4px] hover:bg-accent-hover"
                          >
                            标记已补文档
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStatus(t.id, "dismissed")}
                            className="h-7 px-2.5 text-xs border border-line text-muted rounded-[4px] hover:text-ink"
                          >
                            忽略
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

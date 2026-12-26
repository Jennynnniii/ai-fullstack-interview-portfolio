"use client";

import { useEffect, useState } from "react";
import type { ClassifiedDocument } from "@/lib/core/types";

export default function DocsPage() {
  const [docs, setDocs] = useState<ClassifiedDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    docId: "",
    title: "",
    version: "v1.0",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    expiresAt: "",
    tags: "",
    content: "## 1. 文档说明\n\n## 2. 规则说明\n在此填写 Markdown 正文……",
  });
  const [msg, setMsg] = useState<string | null>(null);

  async function loadDocs() {
    setLoading(true);
    try {
      const res = await fetch("/api/docs");
      const data = await res.json();
      if (res.ok) setDocs(data.documents ?? []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDocs();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setSubmitting(true);
    try {
      const payload = {
        docId: form.docId.trim(),
        title: form.title.trim(),
        version: form.version.trim(),
        effectiveFrom: form.effectiveFrom,
        expiresAt: form.expiresAt.trim() || undefined,
        tags: form.tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        content: form.content,
      };
      const res = await fetch("/api/docs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg(`新增失败：${data.error}`);
        return;
      }
      setMsg(`已新增文档：${data.sync?.syncNote ?? "即时入库完成"}`);
      setForm((prev) => ({ ...prev, docId: "", title: "" }));
      await loadDocs();
    } finally {
      setSubmitting(false);
    }
  }

  const activeDocs = docs.filter((d) => d.status === "active");
  const historicalDocs = docs.filter((d) => d.status !== "active");

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-4 items-start">
      <div className="space-y-4">
        <section className="bg-surface border border-line-light rounded-[4px] shadow-card overflow-hidden">
          <div className="px-6 h-14 border-b border-line-light bg-bg-hover flex justify-between items-center">
            <h1 className="text-[16px] font-medium text-ink">
              生效版本（参与检索）
            </h1>
            <span className="text-xs px-2 py-0.5 rounded-[2px] bg-ok-bg text-ok border border-ok-border font-medium">
              {activeDocs.length} 篇
            </span>
          </div>
          {loading ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-muted">
              <span className="b-spin" />
              正在加载文档列表…
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-bg-hover border-b border-line-light h-12 text-xs font-medium text-ink-body">
                    <th className="px-4">文档标题</th>
                    <th className="px-4">docId</th>
                    <th className="px-4">版本状态</th>
                    <th className="px-4 text-right">生效日期</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-light text-[13px]">
                  {activeDocs.map((d) => (
                    <tr
                      key={`${d.docId}@${d.version}`}
                      className="h-[54px] hover:bg-bg-hover transition-colors duration-100"
                    >
                      <td className="px-4 font-medium text-ink">
                        <div>{d.title}</div>
                        {d.syncNote && (
                          <div className="text-[11px] font-normal text-muted">
                            {d.syncNote}
                          </div>
                        )}
                      </td>
                      <td className="px-4 mono text-xs text-ink-body">
                        {d.docId}
                      </td>
                      <td className="px-4">
                        <span className="mono text-xs px-2 py-0.5 rounded-[2px] bg-accent-soft text-accent border border-accent-border">
                          {d.version} · active
                        </span>
                      </td>
                      <td className="px-4 mono text-xs text-muted text-right">
                        {d.effectiveFrom}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-surface border border-line-light rounded-[4px] shadow-card overflow-hidden">
          <div className="px-6 h-14 border-b border-line-light bg-bg-hover flex justify-between items-center">
            <h2 className="text-[14px] font-medium text-ink-body">
              历史 / 过期 / 未生效版本（只读，不参与检索）
            </h2>
            <span className="text-xs px-2 py-0.5 rounded-[2px] bg-bg-hover border border-line text-muted">
              {historicalDocs.length} 篇
            </span>
          </div>
          {historicalDocs.length === 0 ? (
            <div className="p-6 text-xs text-muted text-center">
              暂无历史或过期版本。
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-bg-hover border-b border-line-light h-12 text-xs font-medium text-muted">
                    <th className="px-4">文档标题</th>
                    <th className="px-4">docId</th>
                    <th className="px-4">状态</th>
                    <th className="px-4 text-right">有效期</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-light text-[13px] opacity-75">
                  {historicalDocs.map((d) => (
                    <tr
                      key={`${d.docId}@${d.version}`}
                      className="h-[54px] hover:bg-bg-hover"
                    >
                      <td className="px-4 text-ink-body">{d.title}</td>
                      <td className="px-4 mono text-xs text-muted">{d.docId}</td>
                      <td className="px-4">
                        <span className="mono text-xs px-2 py-0.5 rounded-[2px] bg-bg-hover border border-line text-muted">
                          {d.version} · {d.status}
                        </span>
                      </td>
                      <td className="px-4 mono text-xs text-muted text-right">
                        {d.effectiveFrom}
                        {d.expiresAt ? ` ~ ${d.expiresAt}` : ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="bg-surface border border-line-light rounded-[4px] shadow-card overflow-hidden">
        <div className="px-6 h-14 border-b border-line-light bg-bg-hover flex items-center">
          <h2 className="text-[16px] font-medium text-ink">
            在线新增 Markdown 文档
          </h2>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-body">docId</span>
              <input
                required
                value={form.docId}
                onChange={(e) => setForm({ ...form, docId: e.target.value })}
                placeholder="doc-datacloud-demo"
                className="w-full h-8 px-2.5 border border-line rounded-[4px] text-xs mono outline-none focus:border-accent focus:shadow-focus"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-body">版本号</span>
              <input
                required
                value={form.version}
                onChange={(e) => setForm({ ...form, version: e.target.value })}
                placeholder="v1.0"
                className="w-full h-8 px-2.5 border border-line rounded-[4px] text-xs mono outline-none focus:border-accent focus:shadow-focus"
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-body">文档标题</span>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="如：Kafka Source 配置帮助文档"
              className="w-full h-8 px-2.5 border border-line rounded-[4px] text-xs outline-none focus:border-accent focus:shadow-focus"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-body">生效日期</span>
              <input
                required
                type="date"
                value={form.effectiveFrom}
                onChange={(e) =>
                  setForm({ ...form, effectiveFrom: e.target.value })
                }
                className="w-full h-8 px-2.5 border border-line rounded-[4px] text-xs mono outline-none focus:border-accent focus:shadow-focus"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs text-ink-body">失效日期（可选）</span>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) =>
                  setForm({ ...form, expiresAt: e.target.value })
                }
                className="w-full h-8 px-2.5 border border-line rounded-[4px] text-xs mono outline-none focus:border-accent focus:shadow-focus"
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-body">标签（逗号分隔）</span>
            <input
              value={form.tags}
              onChange={(e) => setForm({ ...form, tags: e.target.value })}
              placeholder="DataCloud, Kafka, Source"
              className="w-full h-8 px-2.5 border border-line rounded-[4px] text-xs outline-none focus:border-accent focus:shadow-focus"
            />
          </label>
          <label className="block space-y-1.5">
            <span className="text-xs text-ink-body">Markdown 正文</span>
            <textarea
              required
              rows={8}
              value={form.content}
              onChange={(e) => setForm({ ...form, content: e.target.value })}
              className="w-full p-2.5 border border-line rounded-[4px] text-xs mono outline-none focus:border-accent focus:shadow-focus"
            />
          </label>
          {msg && (
            <div className="p-3 rounded-[4px] bg-accent-soft border border-accent-border text-accent text-xs">
              {msg}
            </div>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="w-full h-9 text-xs font-medium bg-accent text-white rounded-[4px] hover:bg-accent-hover active:bg-accent-active disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
          >
            {submitting && <span className="b-spin" />}
            即时入库并参与检索
          </button>
        </form>
      </section>
    </div>
  );
}

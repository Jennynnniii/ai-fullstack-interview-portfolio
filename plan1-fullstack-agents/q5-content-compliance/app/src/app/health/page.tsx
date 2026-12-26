"use client";

import { useCallback, useEffect, useState } from "react";
import { TopNav } from "@/components/TopNav";

interface RuleHealthItem {
  ruleId: string;
  name: string;
  severity: string;
  disambiguable: boolean;
  hitCount: number;
  fpCount: number;
  exemptedCount: number;
  fpRate: number;
  needsTuning: boolean;
}

interface HealthSummary {
  checkCount: number;
  bypassCount: number;
  publishCount: number;
  whitelist: string[];
  rules: RuleHealthItem[];
}

export default function HealthDashboardPage() {
  const [data, setData] = useState<HealthSummary | null>(null);
  const [newPhrase, setNewPhrase] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/rules/health");
    if (res.ok) {
      setData((await res.json()) as HealthSummary);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddWhitelist = async () => {
    if (!newPhrase.trim()) return;
    const res = await fetch("/api/whitelist", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phrase: newPhrase.trim() }),
    });
    if (res.ok) {
      setNewPhrase("");
      setMsg("已添加白名单短语");
      void load();
    }
  };

  const handleRemoveWhitelist = async (phrase: string) => {
    const res = await fetch("/api/whitelist", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phrase }),
    });
    if (res.ok) {
      setMsg(`已移除白名单：${phrase}`);
      void load();
    }
  };

  const handleReset = async () => {
    const res = await fetch("/api/rules/health", { method: "POST" });
    if (res.ok) {
      setMsg("已重置本地统计与白名单");
      void load();
    }
  };

  const tuningCount = (data?.rules ?? []).filter((r) => r.needsTuning).length;

  return (
    <div className="min-h-screen bg-[#f7f7f8]">
      <TopNav onResetData={() => void handleReset()} />
      <main className="mx-auto max-w-[960px] space-y-5 px-4 py-8 sm:px-6">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">规则健康度</h1>
          <p className="mt-0.5 text-xs text-gray-500">
            单条规则命中 ≥ 5 且误报率 &gt; 10% 时自动提醒调优；重置操作已收至右上角「调试」菜单。
          </p>
        </div>

        {msg && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs text-emerald-700">
            {msg}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">累计检查</div>
            <div className="mt-1 text-2xl font-semibold text-gray-900">{data?.checkCount ?? 0}</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">累计发布</div>
            <div className="mt-1 text-2xl font-semibold text-[#006665]">{data?.publishCount ?? 0}</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">特批绕过</div>
            <div className="mt-1 text-2xl font-semibold text-amber-700">{data?.bypassCount ?? 0}</div>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <div className="text-[11px] text-gray-500">待调优规则</div>
            <div className="mt-1 text-2xl font-semibold text-gray-900">{tuningCount}</div>
          </div>
        </div>

        <section className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-gray-200 bg-gray-50 text-gray-700">
              <tr>
                <th className="px-4 py-3 font-semibold">规则</th>
                <th className="px-4 py-3 font-semibold">级别</th>
                <th className="px-4 py-3 font-semibold">消歧权限</th>
                <th className="px-4 py-3 text-right font-semibold">命中</th>
                <th className="px-4 py-3 text-right font-semibold">误报</th>
                <th className="px-4 py-3 text-right font-semibold">已豁免</th>
                <th className="px-4 py-3 text-right font-semibold">误报率</th>
                <th className="px-4 py-3 font-semibold">状态</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(data?.rules ?? []).map((r) => (
                <tr key={r.ruleId} className="hover:bg-gray-50/70">
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{r.name}</div>
                    <div className="font-mono text-[10px] text-gray-400">{r.ruleId}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        r.severity === "block"
                          ? "border-red-200 bg-red-50 text-red-700"
                          : "border-amber-200 bg-amber-50 text-amber-800"
                      }`}
                    >
                      {r.severity === "block" ? "阻断" : "提醒"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">
                    {r.disambiguable ? "可消歧" : "硬红线"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.hitCount}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.fpCount}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-[#006665]">{r.exemptedCount}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{(r.fpRate * 100).toFixed(1)}%</td>
                  <td className="px-4 py-3">
                    {r.needsTuning ? (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] text-amber-800">
                        建议调优
                      </span>
                    ) : (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-700">
                        健康
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-gray-900">白名单（{data?.whitelist.length ?? 0}）</h2>
            <div className="flex gap-2">
              <input
                value={newPhrase}
                onChange={(e) => setNewPhrase(e.target.value)}
                placeholder="新增专有名词"
                className="chat-input h-8 w-52 rounded-lg border border-gray-200 px-3 text-xs"
              />
              <button
                type="button"
                onClick={() => void handleAddWhitelist()}
                className="h-8 rounded-lg bg-[#006665] px-3 text-xs font-medium text-white hover:bg-[#0d7a78]"
              >
                添加
              </button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(data?.whitelist ?? []).map((w) => (
              <span
                key={w}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#b3dcd9] bg-[#e6f4f3] px-3 py-1 text-xs text-[#006665]"
              >
                {w}
                <button
                  type="button"
                  onClick={() => void handleRemoveWhitelist(w)}
                  className="hover:text-red-600"
                  aria-label={`移除 ${w}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ShieldAlert, ShieldCheck, Sparkles, GitMerge, Lock, AlertTriangle } from "lucide-react";
import { PrototypeSwitcher } from "@/components/PrototypeSwitcher";

// 三个结构差异化的 UI 原型方案，通过 ?variant=A|B|C 切换

const VARIANTS = [
  { key: "A", label: "Split Workbench（经典双栏）" },
  { key: "B", label: "Gate-First Rail（门禁优先分诊台）" },
  { key: "C", label: "Diff-Centric Stream（代码流内联）" },
];

const MOCK_DATA = {
  title: "feat(billing): 支持订单查询与支付回调签名",
  branch: "feat/order-query → main",
  verdict: "blocked" as "passed" | "blocked" | "waived",
  aiStatus: "degraded" as "ok" | "degraded",
  findings: [
    {
      id: "f1",
      rule: "SEC-SQLI",
      severity: "blocking",
      file: "src/db/orders.ts",
      line: 14,
      reason: "检测到 SQL 模板字符串拼接用户输入，存在 SQL 注入风险。",
    },
    {
      id: "f2",
      rule: "SEC-SECRET",
      severity: "blocking",
      file: "src/config/payment.ts",
      line: 6,
      reason: "检测到高置信度硬编码 API 密钥前缀。",
    },
  ],
  comments: [
    {
      id: "c1",
      file: "src/db/orders.ts",
      line: 18,
      title: "补充空结果边界处理",
      body: "查询未命中时直接解构可能抛出异常，建议增加空值保护。",
    },
  ],
  diff: [
    { num: 12, text: "export async function findOrder(userInput: string) {", type: "ctx" },
    { num: 14, text: "+  const sql = `SELECT * FROM orders WHERE id = '${userInput}'`;", type: "add", hit: "SEC-SQLI" },
    { num: 15, text: "+  return db.query(sql);", type: "add" },
    { num: 18, text: "+  return rows[0].total;", type: "add", comment: "补充空结果边界处理" },
  ],
};

function GateBadges() {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#ffcecb] bg-[#ffebe9] px-2.5 py-1 text-[#cf222e]">
        <ShieldAlert className="h-3.5 w-3.5" />
        Security Gate · 阻断（2 项高危）
      </span>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fae17d] bg-[#fff8c5] px-2.5 py-1 text-[#9a6700]">
        <AlertTriangle className="h-3.5 w-3.5" />
        AI Review · 降级放行（Advisory）
      </span>
    </div>
  );
}

function VariantA() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-6 pb-20">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-4 border-b border-[#d8dee4] pb-4">
        <div>
          <h1 className="text-lg font-semibold text-[#1f2328]">{MOCK_DATA.title}</h1>
          <p className="mt-1 font-mono text-xs text-[#59636e]">{MOCK_DATA.branch}</p>
        </div>
        <div className="flex items-center gap-3">
          <GateBadges />
          <button
            disabled
            className="inline-flex items-center gap-1.5 rounded-md border border-[#d8dee4] bg-[#eff2f5] px-3 py-1.5 text-xs font-medium text-[#59636e] opacity-80"
          >
            <Lock className="h-3.5 w-3.5" />
            合并已锁定
          </button>
        </div>
      </header>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <section className="rounded-lg border border-[#d8dee4] bg-white p-4">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
              <Sparkles className="h-4 w-4 text-[#9a6700]" /> PR 描述草案
            </h2>
            <p className="text-sm text-[#59636e]">新增订单查询与支付回调签名逻辑，涉及 2 个源码文件。</p>
          </section>
          <section className="overflow-hidden rounded-lg border border-[#d8dee4] bg-white">
            <div className="border-b border-[#e5e9ee] bg-[#f6f8fa] px-4 py-2 font-mono text-xs text-[#59636e]">
              src/db/orders.ts
            </div>
            <div className="divide-y divide-[#eff2f5] font-mono text-xs">
              {MOCK_DATA.diff.map((line) => (
                <div key={line.num} className={`flex gap-3 px-4 py-1.5 ${line.hit ? "bg-[#ffebe9] text-[#cf222e]" : line.type === "add" ? "bg-[#dafbe1]/50" : ""}`}>
                  <span className="w-6 shrink-0 text-[#59636e]">{line.num}</span>
                  <span className="break-all">{line.text}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <div className="space-y-4 lg:col-span-5">
          <section className="rounded-lg border border-[#ffcecb] bg-white p-4">
            <h2 className="mb-3 text-sm font-semibold text-[#cf222e]">Security Gate 阻断项（2）</h2>
            <ul className="space-y-2.5 text-xs">
              {MOCK_DATA.findings.map((f) => (
                <li key={f.id} className="rounded border border-[#ffcecb] bg-[#ffebe9]/50 p-3">
                  <div className="font-mono font-semibold text-[#cf222e]">{f.rule} · {f.file}:{f.line}</div>
                  <p className="mt-1 text-[#1f2328]">{f.reason}</p>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-lg border border-[#d8dee4] bg-white p-4">
            <h2 className="mb-2 text-sm font-semibold text-[#9a6700]">AI 建议（Advisory · 1）</h2>
            <p className="text-xs text-[#59636e]">{MOCK_DATA.comments[0].body}</p>
          </section>
        </div>
      </div>
    </div>
  );
}

function VariantB() {
  const [tab, setTab] = useState<"security" | "ai" | "diff">("security");
  return (
    <div className="flex min-h-screen pb-16">
      <aside className="hidden w-64 shrink-0 border-r border-[#d8dee4] bg-white p-4 md:block">
        <div className="mb-3 text-xs font-semibold text-[#59636e]">场景分诊台</div>
        {["正常功能 PR", "质量问题多（无安全）", "SQL 注入与硬编码密钥", "测试文件占位符降噪", "AI 故障降级放行"].map((s, i) => (
          <div
            key={s}
            className={`mb-1.5 flex items-center justify-between rounded-md px-2.5 py-2 text-xs ${i === 2 ? "bg-[#ffebe9] font-medium text-[#cf222e]" : "text-[#1f2328] hover:bg-[#f6f8fa]"}`}
          >
            <span>{s}</span>
            {i === 2 ? <ShieldAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5 text-[#1a7f37]" />}
          </div>
        ))}
      </aside>
      <main className="flex-1 p-6">
        <div className="mb-5 rounded-lg border border-[#ffcecb] bg-[#ffebe9] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-base font-semibold text-[#cf222e]">合并已阻断：Security Gate 检出 2 项未豁免高危</h1>
              <p className="mt-1 text-xs text-[#1f2328]">AI Review 已降级放行（Advisory，不影响合并状态）</p>
            </div>
            <button className="rounded-md border border-[#d4cbfa] bg-[#f1eeff] px-3 py-1.5 text-xs font-medium text-[#4b39b5]">
              申请 Break-Glass 豁免
            </button>
          </div>
        </div>
        <div className="mb-4 flex gap-2 border-b border-[#d8dee4]">
          {(["security", "ai", "diff"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`border-b-2 px-3 py-2 text-xs font-medium ${tab === k ? "border-[#1f2328] text-[#1f2328]" : "border-transparent text-[#59636e]"}`}
            >
              {k === "security" ? "安全门禁 (2)" : k === "ai" ? "AI 建议 (1)" : "改动 Diff"}
            </button>
          ))}
        </div>
        <div className="rounded-lg border border-[#d8dee4] bg-white p-4 text-xs text-[#1f2328]">
          {tab === "security" && MOCK_DATA.findings.map((f) => <p key={f.id} className="mb-2">{f.rule} ({f.file}:{f.line}): {f.reason}</p>)}
          {tab === "ai" && <p>{MOCK_DATA.comments[0].title}：{MOCK_DATA.comments[0].body}</p>}
          {tab === "diff" && <pre className="font-mono">{MOCK_DATA.diff.map((l) => `${l.num} ${l.text}`).join("\n")}</pre>}
        </div>
      </main>
    </div>
  );
}

function VariantC() {
  return (
    <div className="mx-auto max-w-4xl px-6 py-6 pb-28">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-base font-semibold">{MOCK_DATA.title}</h1>
        <GateBadges />
      </div>
      <div className="overflow-hidden rounded-lg border border-[#d8dee4] bg-white font-mono text-xs">
        {MOCK_DATA.diff.map((line) => (
          <div key={line.num}>
            <div className={`flex gap-4 border-b border-[#eff2f5] px-4 py-2 ${line.hit ? "bg-[#ffebe9]/60" : ""}`}>
              <span className="w-6 text-[#59636e]">{line.num}</span>
              <span>{line.text}</span>
            </div>
            {line.hit && (
              <div className="border-b border-[#ffcecb] bg-[#ffebe9] px-10 py-2.5 font-sans text-xs text-[#cf222e]">
                <strong>{line.hit} · 阻断：</strong>检测到 SQL 拼接，必须修复或提交 Break-Glass 豁免。
              </div>
            )}
            {line.comment && (
              <div className="border-b border-[#fae17d] bg-[#fff8c5]/70 px-10 py-2.5 font-sans text-xs text-[#9a6700]">
                <strong>AI 建议（Advisory）：</strong>{line.comment} — 不会阻断合并。
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="fixed inset-x-0 bottom-14 mx-auto flex max-w-4xl items-center justify-between rounded-lg border border-[#d8dee4] bg-white px-4 py-2.5 shadow-sm">
        <span className="text-xs text-[#59636e]">底部悬浮操作栏 · 当前状态：Blocked</span>
        <button disabled className="inline-flex items-center gap-1 rounded bg-[#eff2f5] px-3 py-1 text-xs text-[#59636e]">
          <GitMerge className="h-3.5 w-3.5" /> 合并已锁定
        </button>
      </div>
    </div>
  );
}

function PrototypeInner() {
  const searchParams = useSearchParams();
  const variant = searchParams.get("variant") ?? "A";
  return (
    <>
      {variant === "A" && <VariantA />}
      {variant === "B" && <VariantB />}
      {variant === "C" && <VariantC />}
      <PrototypeSwitcher variants={VARIANTS} />
    </>
  );
}

export default function PrototypePage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-[#59636e]">加载原型中…</div>}>
      <PrototypeInner />
    </Suspense>
  );
}

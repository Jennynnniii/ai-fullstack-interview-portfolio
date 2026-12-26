"use client";

import { useState } from "react";

type Severity = "block" | "warn" | "suggest" | "exempted";
type Source = "rule" | "ai" | "rule_disambiguated";

interface ProtoIssue {
  id: string;
  quote: string;
  source: Source;
  severity: Severity;
  clause: string;
  explanation: string;
  suggestion: string;
  disambiguationNote?: string;
}

interface ProtoScenario {
  key: string;
  label: string;
  title: string;
  content: string;
  issues: ProtoIssue[];
}

const SCENARIOS: ProtoScenario[] = [
  {
    key: "redline",
    label: "1. 典型红线与绕过",
    title: "春季焕新大促预热推文",
    content: "本次活动重磅上新，堪称全 网 第 一 的保湿精华，坚持使用7天即可彻底治愈敏感肌，点击立抢！",
    issues: [
      {
        id: "p-1",
        quote: "全 网 第 一",
        source: "rule",
        severity: "block",
        clause: "《广告法》第九条第（三）项",
        explanation: "检测到空格分隔绕过写法（归一化后为“全网第一”），属于绝对化用语。",
        suggestion: "备受用户青睐的",
      },
      {
        id: "p-2",
        quote: "彻底治愈敏感肌",
        source: "rule",
        severity: "block",
        clause: "《广告法》第十七条 / 化妆品宣传红线",
        explanation: "硬红线：普通护肤品不得宣称医疗治愈功效，且禁止 AI 豁免。",
        suggestion: "舒缓并改善肌肤干燥不适",
      },
    ],
  },
  {
    key: "semantic",
    label: "2. 隐晦虚假宣传/调性",
    title: "新品饮品社媒种草稿",
    content: "喝了这杯茶，感觉整个人都年轻了十岁，连医院体检指标好像都顺眼了不少，友商那款简直没法喝。",
    issues: [
      {
        id: "p-3",
        quote: "连医院体检指标好像都顺眼了不少",
        source: "ai",
        severity: "warn",
        clause: "虚假或引人误解的功效暗示",
        explanation: "虽无明确违禁词，但通过口语暗示饮品能改善体检指标，存在医疗联想风险。",
        suggestion: "日常饮用口感清爽，适合佐餐解腻",
      },
      {
        id: "p-4",
        quote: "友商那款简直没法喝",
        source: "ai",
        severity: "suggest",
        clause: "品牌调性规范 · 克制客观",
        explanation: "贬损竞品的表达偏离品牌专业友善的调性，建议改为聚焦自身优势。",
        suggestion: "这款在茶香层次与清爽度上表现更突出",
      },
    ],
  },
  {
    key: "trap",
    label: "3. 误报陷阱（消歧）",
    title: "品牌周年回顾",
    content: "我们从不说自己是最好的，而是坚持倾听用户反馈。今晚团队一起重温电影《最佳拍档》，祝大家周末愉快。",
    issues: [
      {
        id: "p-5",
        quote: "最好的",
        source: "rule_disambiguated",
        severity: "exempted",
        clause: "《广告法》第九条第（三）项（已消歧豁免）",
        explanation: "L1 命中可消歧极限词“最好”，但上下文为否定语境（“从不说自己是…”），未构成广告宣称。",
        suggestion: "无需修改",
        disambiguationNote: "AI 消歧：negation（置信度 0.96）",
      },
      {
        id: "p-6",
        quote: "最佳拍档",
        source: "rule_disambiguated",
        severity: "exempted",
        clause: "《广告法》第九条第（三）项（已消歧豁免）",
        explanation: "L1 命中可消歧极限词“最佳”，但位于书名号《最佳拍档》内，属电影作品专有名词。",
        suggestion: "无需修改",
        disambiguationNote: "AI 消歧：proper_noun（置信度 0.98）",
      },
    ],
  },
  {
    key: "clean",
    label: "4. 合规文案",
    title: "新品上线公告",
    content: "全新轻薄双肩包现已上线，采用防泼水面料与分区收纳设计，适合日常通勤与短途出行。",
    issues: [],
  },
];

const SEVERITY_BADGE: Record<Severity, { text: string; cls: string }> = {
  block: { text: "阻断", cls: "bg-red-50 text-red-700 border-red-200" },
  warn: { text: "提醒", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  suggest: { text: "建议", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  exempted: { text: "已豁免", cls: "bg-slate-100 text-slate-600 border-slate-200" },
};

export default function PrototypePage() {
  const [scenarioIdx, setScenarioIdx] = useState(0);
  const [draft, setDraft] = useState(SCENARIOS[0].content);
  const [issues, setIssues] = useState<ProtoIssue[]>(SCENARIOS[0].issues);
  const [aiOffline, setAiOffline] = useState(false);
  const [showExempted, setShowExempted] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const switchScenario = (idx: number) => {
    setScenarioIdx(idx);
    setDraft(SCENARIOS[idx].content);
    setIssues(SCENARIOS[idx].issues);
    setShowExempted(false);
    setToast(null);
  };

  const effectiveIssues = issues.map((it) => {
    if (aiOffline && it.source === "rule_disambiguated") {
      return { ...it, severity: "block" as Severity, explanation: "AI 离线，fail-closed 保留 L1 原级别拦截。" };
    }
    return it;
  });

  const activeIssues = effectiveIssues.filter((it) => {
    if (aiOffline && it.source === "ai") return false;
    return it.severity !== "exempted";
  });
  const exemptedIssues = effectiveIssues.filter((it) => it.severity === "exempted");
  const blockCount = activeIssues.filter((it) => it.severity === "block").length;

  const applyReplace = (issue: ProtoIssue) => {
    if (issue.suggestion === "无需修改") return;
    setDraft((prev) => prev.replace(issue.quote, issue.suggestion));
    setIssues((prev) => prev.filter((it) => it.id !== issue.id));
    setToast(`已将「${issue.quote}」替换为「${issue.suggestion}」`);
  };

  const markFalsePositive = (issue: ProtoIssue) => {
    setIssues((prev) =>
      prev.map((it) => (it.id === issue.id ? { ...it, severity: "exempted", source: "rule_disambiguated" } : it))
    );
    setToast(`已标记误报：${issue.quote}`);
  };

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-slate-900">
      <header className="border-b border-slate-200 bg-white px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-xs font-semibold text-white">
            合
          </span>
          <div>
            <h1 className="text-sm font-semibold">运营内容合规检查助手</h1>
            <p className="text-xs text-slate-500">阶段 2 交互原型（Gate 1 预览 · 内存演示）</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {SCENARIOS.map((s, i) => (
            <button
              key={s.key}
              onClick={() => switchScenario(i)}
              className={`rounded-md border px-2.5 py-1 text-xs transition ${
                i === scenarioIdx
                  ? "border-slate-900 bg-slate-900 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              }`}
            >
              {s.label}
            </button>
          ))}
          <label className="ml-2 flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 cursor-pointer">
            <input type="checkbox" checked={aiOffline} onChange={(e) => setAiOffline(e.target.checked)} />
            AI 离线兜底
          </label>
        </div>
      </header>

      {toast && (
        <div className="mx-auto mt-3 max-w-6xl px-6">
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 flex justify-between">
            <span>{toast}</span>
            <button onClick={() => setToast(null)} className="text-emerald-700 underline">
              关闭
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl px-6 py-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 flex flex-col rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-4 py-3 flex items-center justify-between">
            <span className="text-sm font-medium">待审稿件 · {SCENARIOS[scenarioIdx].title}</span>
            {aiOffline && (
              <span className="rounded bg-amber-50 border border-amber-200 px-2 py-0.5 text-xs text-amber-800">
                AI 离线：仅 L1 规则兜底
              </span>
            )}
          </div>
          <div className="p-4 flex-1">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={8}
              className="w-full rounded-md border border-slate-200 p-3 text-sm leading-7 focus:border-slate-400 focus:outline-none"
            />
          </div>
          <div className="border-t border-slate-200 px-4 py-3 flex items-center justify-between bg-slate-50 rounded-b-lg">
            <div className="text-xs text-slate-600">
              {blockCount > 0 ? (
                <span className="text-red-700 font-medium">存在 {blockCount} 项未解决阻断，禁止直接发布</span>
              ) : (
                <span className="text-emerald-700 font-medium">无阻断项，允许直接发布（提醒与建议不卡流程）</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {blockCount > 0 && (
                <button
                  onClick={() => setToast("原型演示：已打开「申请特批绕过」弹窗（必填理由并计入 bypass_count）")}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                >
                  申请特批绕过
                </button>
              )}
              <button
                disabled={blockCount > 0}
                onClick={() => setToast("已确认发布！")}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium ${
                  blockCount > 0
                    ? "cursor-not-allowed bg-slate-200 text-slate-400"
                    : "bg-slate-900 text-white hover:bg-slate-800"
                }`}
              >
                确认发布
              </button>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5 flex flex-col gap-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-medium">待处理问题（{activeIssues.length}）</h2>
              <span className="text-xs text-slate-500">按阻断 → 提醒 → 建议排序</span>
            </div>
            {activeIssues.length === 0 ? (
              <p className="rounded-md bg-slate-50 p-4 text-center text-xs text-slate-500">当前无待处理违规项。</p>
            ) : (
              <div className="space-y-3">
                {activeIssues.map((it) => {
                  const badge = SEVERITY_BADGE[it.severity];
                  return (
                    <div key={it.id} className="rounded-md border border-slate-200 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`rounded border px-1.5 py-0.5 text-xs font-medium ${badge.cls}`}>
                          {badge.text}
                        </span>
                        <span className="text-xs text-slate-500">
                          来源：{it.source === "rule" ? "规则" : it.source === "ai" ? "AI 语义" : "规则经 AI 消歧"}
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-900">“{it.quote}”</div>
                      <div className="text-xs text-slate-600">
                        <span className="font-medium text-slate-700">依据：</span>
                        {it.clause}
                      </div>
                      <div className="text-xs text-slate-600 leading-5">
                        <span className="font-medium text-slate-700">解释：</span>
                        {it.explanation}
                      </div>
                      <div className="flex items-center justify-between pt-1">
                        <button
                          onClick={() => applyReplace(it)}
                          className="rounded bg-slate-900 px-2.5 py-1 text-xs text-white hover:bg-slate-800"
                        >
                          一键替换为：{it.suggestion}
                        </button>
                        <button
                          onClick={() => markFalsePositive(it)}
                          className="text-xs text-slate-500 hover:text-slate-800 underline"
                        >
                          标记误报
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {exemptedIssues.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-white">
              <button
                onClick={() => setShowExempted((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-xs text-slate-600 hover:bg-slate-50"
              >
                <span>已豁免 / AI 消歧折叠（{exemptedIssues.length}）</span>
                <span>{showExempted ? "收起" : "展开查看依据"}</span>
              </button>
              {showExempted && (
                <div className="border-t border-slate-200 p-3 space-y-2">
                  {exemptedIssues.map((it) => (
                    <div key={it.id} className="rounded border border-slate-100 bg-slate-50 p-2.5 text-xs space-y-1">
                      <div className="font-medium text-slate-700">“{it.quote}” · 已豁免</div>
                      <div className="text-slate-500">{it.disambiguationNote}</div>
                      <div className="text-slate-600">{it.explanation}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

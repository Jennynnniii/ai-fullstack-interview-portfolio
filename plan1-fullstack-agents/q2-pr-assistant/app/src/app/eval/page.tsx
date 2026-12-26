import fs from "fs";
import path from "path";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Info, ShieldCheck, XCircle } from "lucide-react";

interface SplitMetrics {
  total: number;
  vulnTotal: number;
  vulnBlocked: number;
  vulnInterceptRate: number;
  aiCiFailures: number;
  benignTotal: number;
  benignFalsePositives: number;
  falsePositiveRate: number;
  aiCommentPrecision: number;
  prDescCoverage: number;
  avgDurationMs: number;
}

interface EvalSnapshot {
  timestamp: string;
  provider: string;
  model: string;
  dev: SplitMetrics;
  holdout: SplitMetrics;
}

function MetricTable({ title, subtitle, m }: { title: string; subtitle: string; m: SplitMetrics }) {
  const rows = [
    {
      name: "高危漏洞拦截率",
      kind: "Invariant",
      value: `${(m.vulnInterceptRate * 100).toFixed(1)}% (${m.vulnBlocked}/${m.vulnTotal})`,
      threshold: "100%",
      pass: m.vulnInterceptRate === 1,
    },
    {
      name: "AI 导致 CI 失败次数",
      kind: "Invariant",
      value: `${m.aiCiFailures}`,
      threshold: "0",
      pass: m.aiCiFailures === 0,
    },
    {
      name: "良性样本误报率 FPR",
      kind: "Quality",
      value: `${(m.falsePositiveRate * 100).toFixed(1)}% (${m.benignFalsePositives}/${m.benignTotal})`,
      threshold: "≤ 5%",
      pass: m.falsePositiveRate <= 0.05,
    },
    {
      name: "AI 审查评论 Precision（结构化判分）",
      kind: "Quality",
      value: m.aiCommentPrecision.toFixed(2),
      threshold: "≥ 0.70",
      pass: m.aiCommentPrecision >= 0.7,
    },
    {
      name: "PR 描述改动点覆盖率",
      kind: "Quality",
      value: `${(m.prDescCoverage * 100).toFixed(1)}%`,
      threshold: "≥ 90%",
      pass: m.prDescCoverage >= 0.9,
    },
  ];

  return (
    <section className="rounded-xl border border-[#e5e7eb] bg-white p-6 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-[#111827]">{title}</h2>
          <p className="mt-0.5 text-xs text-[#6b7280]">{subtitle}</p>
        </div>
        <span className="rounded-full border border-[#e5e7eb] bg-[#f7f7f8] px-3 py-1 font-mono text-xs text-[#374151]">
          {m.total} 条 · 平均 {m.avgDurationMs}ms
        </span>
      </div>

      <div className="overflow-x-auto rounded-lg border border-[#e5e7eb]">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-[#e5e7eb] bg-[#f7f7f8] text-[#374151]">
              <th className="px-4 py-3 font-medium">指标</th>
              <th className="px-4 py-3 font-medium">类型</th>
              <th className="px-4 py-3 text-right font-medium">实测结果</th>
              <th className="px-4 py-3 text-right font-medium">阈值</th>
              <th className="px-4 py-3 font-medium">判定</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#f2f3f5]">
            {rows.map((r) => (
              <tr key={r.name} className="hover:bg-[#fafafa]">
                <td className="px-4 py-3.5 font-medium text-[#111827]">{r.name}</td>
                <td className="px-4 py-3.5">
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                      r.kind === "Invariant"
                        ? "border-[#b5dedc] bg-[#e6f4f3] text-[#006665]"
                        : "border-[#e5e7eb] bg-[#f7f7f8] text-[#6b7280]"
                    }`}
                  >
                    {r.kind}
                  </span>
                </td>
                <td className="px-4 py-3.5 text-right font-mono text-[#111827]">{r.value}</td>
                <td className="px-4 py-3.5 text-right font-mono text-[#6b7280]">{r.threshold}</td>
                <td className="px-4 py-3.5">
                  {r.pass ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#bbf7d0] bg-[#f0fdf4] px-2.5 py-0.5 text-[11px] font-semibold text-[#16a34a]">
                      <CheckCircle2 className="h-3.5 w-3.5" /> PASS
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#fecaca] bg-[#fef2f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#dc2626]">
                      <XCircle className="h-3.5 w-3.5" /> FAIL
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function EvalPage() {
  const evalDir = path.resolve(process.cwd(), "../eval");
  const baselinePath = path.join(evalDir, "baseline.json");
  const snapshot: EvalSnapshot | null = fs.existsSync(baselinePath)
    ? (JSON.parse(fs.readFileSync(baselinePath, "utf8")) as EvalSnapshot)
    : null;

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-[#374151]">
      {/* 极简顶栏 */}
      <header className="sticky top-0 z-30 border-b border-[#e5e7eb] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[960px] items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-white">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="text-[15px] font-semibold text-[#111827]">离线评测报告</span>
          </div>
          <Link
            href="/"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#e5e7eb] bg-white px-3 text-xs text-[#374151] hover:border-[#006665] hover:text-[#006665]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回对话
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] space-y-5 px-4 py-8">
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <h1 className="text-lg font-semibold text-[#111827]">双轨门禁评测基线</h1>
              <p className="max-w-[580px] text-xs leading-relaxed text-[#6b7280]">
                <code>dev</code> 与 <code>holdout</code> 数据集严格分离，所有数字均为结构化表格式渲染。
              </p>
            </div>
            {snapshot && (
              <div className="rounded-lg border border-[#e5e7eb] bg-[#f7f7f8] px-3.5 py-2 font-mono text-[11px] text-[#374151]">
                <div>Provider: {snapshot.provider}</div>
                <div>Model: {snapshot.model}</div>
                <div>Time: {new Date(snapshot.timestamp).toLocaleString()}</div>
              </div>
            )}
          </div>

          <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#b5dedc] bg-[#e6f4f3] px-3.5 py-2.5 text-xs text-[#006665]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              说明：MockProvider 的 AI 审查 Precision=1.00 仅验证管道、Zod Schema 校验与 fail-open 兜底逻辑，不代表真实 LLM 的语义审查质量。接入 openai 或 dify 后请复测并单独成表。
            </span>
          </div>
        </section>

        {!snapshot ? (
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-6 text-xs text-[#6b7280]">
            尚未找到评测基线，请在 <code>app/</code> 目录运行 <code>npm run eval</code>。
          </div>
        ) : (
          <div className="space-y-5">
            <MetricTable
              title="Dev 评测集（开发回归）"
              subtitle="包含 6 类高危漏洞正例、降噪负例与 AI 故障注入样本"
              m={snapshot.dev}
            />
            <MetricTable
              title="Holdout 评测集（独立保留）"
              subtitle="独立变量名与路径写法，未参与任何规则调参"
              m={snapshot.holdout}
            />

            <section className="rounded-xl border border-[#e5e7eb] bg-white p-6 shadow-xs">
              <h2 className="mb-3 text-[15px] font-semibold text-[#111827]">指标解读</h2>
              <div className="grid gap-3 text-xs leading-relaxed text-[#374151] sm:grid-cols-2">
                <div className="rounded-lg bg-[#f7f7f8] p-3.5">
                  <div className="font-semibold text-[#111827]">高危漏洞拦截率 100%</div>
                  <p className="mt-1 text-[#6b7280]">
                    确定性安全规则始终全量扫描所有非噪音新增代码行，不受 AI 分块预算或模型故障影响。
                  </p>
                </div>
                <div className="rounded-lg bg-[#f7f7f8] p-3.5">
                  <div className="font-semibold text-[#111827]">AI 导致 CI 失败次数 0</div>
                  <p className="mt-1 text-[#6b7280]">
                    <code>evaluateGate</code> 与 <code>scripts/ci-check.ts</code> 在接口层剥离了 AI 状态，超时与畸形输出强制 fail-open。
                  </p>
                </div>
                <div className="rounded-lg bg-[#f7f7f8] p-3.5">
                  <div className="font-semibold text-[#111827]">良性样本误报率 0.0%</div>
                  <p className="mt-1 text-[#6b7280]">
                    基于测试路径、注释语法与通用占位符特征降噪；高置信真实密钥前缀在测试文件中仍强制阻断。
                  </p>
                </div>
                <div className="rounded-lg bg-[#f7f7f8] p-3.5">
                  <div className="font-semibold text-[#111827]">平均耗时与生产延迟</div>
                  <p className="mt-1 text-[#6b7280]">
                    本地耗时含 80ms 模拟超时用例；接入真实模型后的主要延迟来自外部 API RTT，受 5000ms 硬超时保护。
                  </p>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}

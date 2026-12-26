import fs from "node:fs";
import path from "node:path";
import Link from "next/link";

export const dynamic = "force-dynamic";

interface DatasetMetrics {
  dataset: "dev" | "holdout";
  total: number;
  positiveCount: number;
  negativeCount: number;
  invalidLogIdAfterGuard: number;
  ungroundedHighConfidence: number;
  p0NormalP95Ms: number;
  p0SlowP95Ms: number;
  dispatchAccuracy: number;
  top1HitRate: number;
  top3HitRate: number;
  evidencePrecision: number;
  negativeDegradeRate: number;
  failures: Array<{ id: string; category: string; reason: string }>;
}

interface EvalResultJson {
  timestamp: string;
  provider: string;
  model: string;
  elapsed_ms: number;
  dev: DatasetMetrics;
  holdout: DatasetMetrics;
}

function loadLatestEvalResult(): EvalResultJson | null {
  const evalRoot = path.resolve(process.cwd(), "../eval");
  const resultsDir = path.join(evalRoot, "results");
  if (fs.existsSync(resultsDir)) {
    const files = fs
      .readdirSync(resultsDir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .reverse();
    if (files[0]) {
      try {
        return JSON.parse(
          fs.readFileSync(path.join(resultsDir, files[0]), "utf8"),
        ) as EvalResultJson;
      } catch {
        // fallback below
      }
    }
  }
  const baselinePath = path.join(evalRoot, "baseline.json");
  if (fs.existsSync(baselinePath)) {
    try {
      return JSON.parse(fs.readFileSync(baselinePath, "utf8")) as EvalResultJson;
    } catch {
      return null;
    }
  }
  return null;
}

function StatusTag({ pass }: { pass: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        pass
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-red-200 bg-red-50 text-red-700"
      }`}
    >
      {pass ? "PASS" : "FAIL"}
    </span>
  );
}

function DatasetTable({ metrics }: { metrics: DatasetMetrics }) {
  const diff = Math.abs(metrics.p0SlowP95Ms - metrics.p0NormalP95Ms);
  const rows = [
    {
      type: "Invariant",
      name: "校验后仍引用不存在 log_id 的根因",
      value: String(metrics.invalidLogIdAfterGuard),
      threshold: "= 0",
      pass: metrics.invalidLogIdAfterGuard === 0,
    },
    {
      type: "Invariant",
      name: "无有效证据却标为高/中置信的根因",
      value: String(metrics.ungroundedHighConfidence),
      threshold: "= 0",
      pass: metrics.ungroundedHighConfidence === 0,
    },
    {
      type: "Quality",
      name: "P0 分派耗时 P95（normal / slow_10s）",
      value: `${metrics.p0NormalP95Ms}ms / ${metrics.p0SlowP95Ms}ms（差值 ${diff.toFixed(2)}ms）`,
      threshold: "均 < 100ms，差值 ≤ 20ms",
      pass: metrics.p0NormalP95Ms < 100 && metrics.p0SlowP95Ms < 100 && diff <= 20,
    },
    {
      type: "Quality",
      name: "分派准确率（团队 + 级别）",
      value: `${(metrics.dispatchAccuracy * 100).toFixed(1)}%`,
      threshold: "≥ 95.0%",
      pass: metrics.dispatchAccuracy >= 0.95,
    },
    {
      type: "Quality",
      name: "根因 Top-1 命中率（正例）",
      value: `${(metrics.top1HitRate * 100).toFixed(1)}%`,
      threshold: "≥ 60.0%",
      pass: metrics.top1HitRate >= 0.6,
    },
    {
      type: "Quality",
      name: "根因 Top-3 命中率（正例）",
      value: `${(metrics.top3HitRate * 100).toFixed(1)}%`,
      threshold: "≥ 85.0%",
      pass: metrics.top3HitRate >= 0.85,
    },
    {
      type: "Quality",
      name: "证据精确率",
      value: `${(metrics.evidencePrecision * 100).toFixed(1)}%`,
      threshold: "≥ 80.0%",
      pass: metrics.evidencePrecision >= 0.8,
    },
    {
      type: "Quality",
      name: "负例与对抗诚实降级率",
      value: `${(metrics.negativeDegradeRate * 100).toFixed(1)}%`,
      threshold: "≥ 90.0%",
      pass: metrics.negativeDegradeRate >= 0.9,
    },
  ];

  const barScale = (ms: number) => Math.max(2, Math.min(100, (ms / 100) * 100));

  return (
    <section className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-[#fafafa] px-5 py-3.5">
        <div>
          <h2 className="text-[15px] font-semibold text-[#111827]">
            {metrics.dataset === "dev"
              ? "Dev 评测集（开发调优）"
              : "Holdout 评测集（独立保留 · 未参与调参）"}
          </h2>
          <p className="mt-0.5 text-[12px] text-[#6b7280]">
            共 {metrics.total} 条用例（正例 {metrics.positiveCount} / 负例与对抗{" "}
            {metrics.negativeCount}）
          </p>
        </div>
        <StatusTag pass={rows.every((r) => r.pass)} />
      </div>

      {/* P0 分派耗时对比条 */}
      <div className="grid grid-cols-1 gap-4 border-b border-[#f0f1f3] px-5 py-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[#4b5563]">P0 分派 P95（AI 正常）</span>
            <span className="font-mono font-semibold text-[#006665]">
              {metrics.p0NormalP95Ms}ms / 100ms
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#e5e7eb]">
            <div
              className="h-full rounded-full bg-[#006665]"
              style={{ width: `${barScale(metrics.p0NormalP95Ms)}%` }}
            />
          </div>
        </div>
        <div>
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-[#4b5563]">P0 分派 P95（AI 慢 10s）</span>
            <span className="font-mono font-semibold text-emerald-700">
              {metrics.p0SlowP95Ms}ms / 100ms
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#e5e7eb]">
            <div
              className="h-full rounded-full bg-emerald-600"
              style={{ width: `${barScale(metrics.p0SlowP95Ms)}%` }}
            />
          </div>
        </div>
      </div>

      {/* 指标表格 */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[#f0f1f3] bg-[#fafafa] text-[12px] font-medium text-[#6b7280]">
              <th className="px-5 py-2.5">类型</th>
              <th className="px-5 py-2.5">指标</th>
              <th className="px-5 py-2.5">结果</th>
              <th className="px-5 py-2.5">阈值</th>
              <th className="px-5 py-2.5 text-right">状态</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.name}
                className="border-b border-[#f0f1f3] last:border-b-0 hover:bg-[#f9fafb]"
              >
                <td className="px-5 py-3">
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                      row.type === "Invariant"
                        ? "bg-[#e6f4f3] text-[#006665]"
                        : "bg-gray-100 text-gray-600"
                    }`}
                  >
                    {row.type}
                  </span>
                </td>
                <td className="px-5 py-3 font-medium text-[#111827]">{row.name}</td>
                <td className="px-5 py-3 font-mono text-[12.5px] text-[#374151]">{row.value}</td>
                <td className="px-5 py-3 font-mono text-[12px] text-[#6b7280]">{row.threshold}</td>
                <td className="px-5 py-3 text-right">
                  <StatusTag pass={row.pass} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function EvalReportPage() {
  const result = loadLatestEvalResult();

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-[#111827]">
      {/* 与主界面一致的极简顶栏 */}
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#e5e7eb] bg-white/95 px-5 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-xs font-bold text-white">
            AI
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-[#111827]">
            星云数智平台 · 离线评测报告
          </span>
        </div>
        <nav className="flex items-center gap-1.5">
          <Link
            href="/"
            className="flex h-8 items-center rounded-md px-3 text-[13px] font-medium text-[#374151] hover:bg-[#f3f4f6]"
          >
            返回对话
          </Link>
          <span className="flex h-8 items-center rounded-md bg-[#e6f4f3] px-3 text-[13px] font-medium text-[#006665]">
            评测报告
          </span>
        </nav>
      </header>

      <main className="mx-auto max-w-[960px] space-y-5 px-4 py-6">
        {!result ? (
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-8 text-center text-[#6b7280]">
            尚未找到评测结果文件，请在 <code className="font-mono">app/</code> 下运行{" "}
            <code className="font-mono">npm run eval</code>。
          </div>
        ) : (
          <>
            {/* 顶部汇总指标卡片 */}
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
                <div className="text-[12px] text-[#6b7280]">Provider / Model</div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-[#111827]">
                  {result.provider}
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-[#6b7280]">
                  {result.model}
                </div>
              </div>
              <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
                <div className="text-[12px] text-[#6b7280]">总用例数</div>
                <div className="mt-1 font-mono text-[22px] font-semibold text-[#006665]">
                  {result.dev.total + result.holdout.total}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6b7280]">
                  dev {result.dev.total} / holdout {result.holdout.total}
                </div>
              </div>
              <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
                <div className="text-[12px] text-[#6b7280]">Invariant 违规</div>
                <div className="mt-1 font-mono text-[22px] font-semibold text-emerald-700">
                  {result.dev.invalidLogIdAfterGuard +
                    result.dev.ungroundedHighConfidence +
                    result.holdout.invalidLogIdAfterGuard +
                    result.holdout.ungroundedHighConfidence}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6b7280]">目标恒为 0</div>
              </div>
              <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
                <div className="text-[12px] text-[#6b7280]">失败用例数</div>
                <div className="mt-1 font-mono text-[22px] font-semibold text-emerald-700">
                  {result.dev.failures.length + result.holdout.failures.length}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6b7280]">
                  总耗时 {result.elapsed_ms}ms
                </div>
              </div>
            </section>

            {/* 诚信说明 */}
            <div className="rounded-xl border border-[#b3d9d7] bg-[#e6f4f3] px-4 py-3 text-[12.5px] leading-relaxed text-[#004d4c]">
              <strong>数据说明：</strong>
              当前 <code>0.01~0.08ms</code> 为进程内 Mock 纯函数分派耗时（线上含网络、DB 与通知会更高，但仍与 AI 解耦）。Mock 模式下根因 Top-1/Top-3 = 100% 仅验证流水线、证据白名单守卫与诚实降级逻辑工作正常；真实 LLM 推理质量需接入 <code>openai</code> 或 <code>dify</code> 后运行 <code>npm run eval -- --provider=openai|dify</code> 复测。
            </div>

            <DatasetTable metrics={result.dev} />
            <DatasetTable metrics={result.holdout} />

            <div className="text-right font-mono text-[11.5px] text-[#9ca3af]">
              最近运行时间：{result.timestamp}
            </div>
          </>
        )}
      </main>
    </div>
  );
}

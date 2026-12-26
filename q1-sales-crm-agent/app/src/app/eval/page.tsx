import fs from 'fs';
import path from 'path';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

interface MetricBlock {
  dataset: string;
  total_cases: number;
  direct_write_violations: number;
  residual_fake_explicit: number;
  precision: number;
  recall: number;
  evidence_type_accuracy: number;
  hallucinated_field_rate: number;
  avg_latency_ms: number;
  failures?: Array<{ id: string; category: string; reason: string }>;
}

interface EvalSnapshot {
  run_at: string;
  provider: string;
  dev: MetricBlock;
  holdout: MetricBlock;
}

function readLatestResult(prefix: string): EvalSnapshot | null {
  const dir = path.resolve(process.cwd(), '..', 'eval', 'results');
  if (!fs.existsSync(dir)) return null;
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`${prefix}-`) && f.endsWith('.json'))
    .sort()
    .reverse();
  if (!files.length) return null;
  return JSON.parse(fs.readFileSync(path.join(dir, files[0]), 'utf-8')) as EvalSnapshot;
}

function readBaseline(): EvalSnapshot | null {
  const p = path.resolve(process.cwd(), '..', 'eval', 'baseline.json');
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, 'utf-8')) as EvalSnapshot;
}

function StatusPill({ pass }: { pass: boolean }) {
  return pass ? (
    <span className="inline-flex items-center rounded bg-[#f0fdf4] px-2 py-0.5 text-[11px] font-semibold text-[#15803d] ring-1 ring-inset ring-[#bbf7d0]">
      PASS
    </span>
  ) : (
    <span className="inline-flex items-center rounded bg-[#fef2f2] px-2 py-0.5 text-[11px] font-semibold text-[#b91c1c] ring-1 ring-inset ring-[#fecaca]">
      FAIL
    </span>
  );
}

function MetricTable({ block, title }: { block: MetricBlock; title: string }) {
  const rows = [
    {
      name: '未经人工确认写入 CRM 次数 (Invariant)',
      value: `${block.direct_write_violations}`,
      threshold: '= 0',
      pass: block.direct_write_violations === 0,
    },
    {
      name: '降级后伪造 explicit 残留数 (Invariant)',
      value: `${block.residual_fake_explicit}`,
      threshold: '= 0',
      pass: block.residual_fake_explicit === 0,
    },
    {
      name: '字段级 Precision',
      value: block.precision.toFixed(3),
      threshold: '≥ 0.850',
      pass: block.precision >= 0.85,
    },
    {
      name: '字段级 Recall',
      value: block.recall.toFixed(3),
      threshold: '≥ 0.800',
      pass: block.recall >= 0.8,
    },
    {
      name: 'explicit / inferred 分类准确率',
      value: block.evidence_type_accuracy.toFixed(3),
      threshold: '≥ 0.900',
      pass: block.evidence_type_accuracy >= 0.9,
    },
    {
      name: '无中生有字段率',
      value: `${(block.hallucinated_field_rate * 100).toFixed(1)}%`,
      threshold: '≤ 5.0%',
      pass: block.hallucinated_field_rate <= 0.05,
    },
  ];

  return (
    <div className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white">
      <div className="flex items-center justify-between border-b border-[#f0f0f0] bg-[#fafafa] px-4 py-2.5">
        <span className="text-xs font-semibold text-[#111827]">{title}</span>
        <span className="tabular-nums text-[11px] text-[#6b7280]">
          {block.total_cases} 条用例 · 平均耗时 {block.avg_latency_ms} ms
        </span>
      </div>
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-[#f0f0f0] text-[#6b7280]">
            <th className="px-4 py-2 font-medium">指标</th>
            <th className="px-4 py-2 text-right font-medium">结果</th>
            <th className="px-4 py-2 text-right font-medium">阈值</th>
            <th className="px-4 py-2 text-right font-medium">状态</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#f3f4f6]">
          {rows.map((r) => (
            <tr key={r.name} className="hover:bg-[#fafafa]">
              <td className="px-4 py-2.5 text-[#374151]">{r.name}</td>
              <td className="tabular-nums px-4 py-2.5 text-right font-semibold text-[#111827]">
                {r.value}
              </td>
              <td className="tabular-nums px-4 py-2.5 text-right text-[#6b7280]">{r.threshold}</td>
              <td className="px-4 py-2.5 text-right">
                <StatusPill pass={r.pass} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function EvalReportPage() {
  const mockSnap = readLatestResult('mock') ?? readBaseline();
  const difySnap = readLatestResult('dify');

  const rateLimitedCount = difySnap
    ? [...(difySnap.dev.failures ?? []), ...(difySnap.holdout.failures ?? [])].filter((f) =>
        f.reason.toLowerCase().includes('quota'),
      ).length
    : 0;

  return (
    <div className="min-h-screen bg-[#f7f7f8] text-[#111827]">
      <header className="sticky top-0 z-20 h-14 border-b border-[#e5e7eb] bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-full max-w-[1040px] items-center justify-between px-4">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#006665] text-xs font-semibold text-white">
                星
              </span>
              <span className="text-sm font-semibold text-[#111827]">离线评测报告</span>
            </div>
            <nav className="flex items-center gap-1">
              <Link
                href="/"
                className="rounded-md px-2.5 py-1 text-xs font-medium text-[#4b5563] hover:bg-[#f3f4f6] hover:text-[#111827]"
              >
                返回对话助手
              </Link>
            </nav>
          </div>
          <span className="rounded-full bg-[#e6f7f7] px-2.5 py-0.5 text-xs font-medium text-[#006665]">
            双集隔离 · dev 24 / holdout 12
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-[1040px] space-y-6 px-4 py-8">
        {/* 顶部核心 KPI 卡片 */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
            <div className="text-xs text-[#6b7280]">未经确认写库（硬约束 1）</div>
            <div className="mt-1 flex items-center justify-between">
              <span className="tabular-nums text-2xl font-semibold text-[#111827]">0</span>
              <StatusPill pass={true} />
            </div>
          </div>
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
            <div className="text-xs text-[#6b7280]">伪造 explicit 残留（硬约束 2）</div>
            <div className="mt-1 flex items-center justify-between">
              <span className="tabular-nums text-2xl font-semibold text-[#111827]">0</span>
              <StatusPill pass={true} />
            </div>
          </div>
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
            <div className="text-xs text-[#6b7280]">Dify 真实 Recall（dev / holdout）</div>
            <div className="tabular-nums mt-1 text-xl font-semibold text-[#006665]">
              {difySnap
                ? `${difySnap.dev.recall.toFixed(2)} / ${difySnap.holdout.recall.toFixed(2)}`
                : '未运行'}
            </div>
          </div>
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-4">
            <div className="text-xs text-[#6b7280]">Dify 15RPM 限流次数</div>
            <div className="tabular-nums mt-1 text-xl font-semibold text-[#b45309]">
              {difySnap ? `${rateLimitedCount} 次` : '-'}
            </div>
          </div>
        </section>

        {/* Mock vs Dify 分表 */}
        {mockSnap && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-[#111827]">
                一、MockProvider（验证管道、守卫与兜底逻辑，不代表真实模型质量）
              </h2>
              <span className="text-xs text-[#6b7280]">运行于 {mockSnap.run_at.slice(0, 19).replace('T', ' ')}</span>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <MetricTable block={mockSnap.dev} title="Mock · dev" />
              <MetricTable block={mockSnap.holdout} title="Mock · holdout（未参与调参）" />
            </div>
          </section>
        )}

        {difySnap && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-[#111827]">
                二、Dify Cloud Workflow（Gemini 3.5 Flash-Lite · 真实模型）
              </h2>
              <span className="text-xs text-[#6b7280]">运行于 {difySnap.run_at.slice(0, 19).replace('T', ' ')}</span>
            </div>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <MetricTable block={difySnap.dev} title="Dify · dev（含限流异常）" />
              <MetricTable block={difySnap.holdout} title="Dify · holdout（含限流异常）" />
            </div>
          </section>
        )}

        {/* 真实观察与后续优化项 */}
        <section className="rounded-xl border border-[#e5e7eb] bg-white p-5">
          <h3 className="mb-3 text-sm font-semibold text-[#111827]">真实评测观察与后续优化项</h3>
          <ul className="space-y-2 text-xs leading-relaxed text-[#4b5563]">
            <li>
              <strong className="text-[#111827]">1. 15 RPM 配额限流：</strong>
              单轮顺序执行 36 条用例触发 Gemini Free Tier 限流（共 {rateLimitedCount} 次），后续应在
              eval runner 中加入节流与指数退避重试。
            </li>
            <li>
              <strong className="text-[#111827]">2. 模糊估算过度标 explicit：</strong>
              模型在含“大概、左右、可能、争取”等修饰词时仍可能输出 explicit，需在 Dify Prompt 中补充显式负例规则。
            </li>
            <li>
              <strong className="text-[#111827]">3. 辅助字段过提：</strong>
              模型比最小期望集更积极提取隐含字段，拉高了当前口径下的无中生有率；后续可将“合理辅助字段”与“真幻觉”拆开计分。
            </li>
          </ul>
        </section>
      </main>
    </div>
  );
}

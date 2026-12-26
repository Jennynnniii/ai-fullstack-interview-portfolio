import fs from 'fs';
import path from 'path';
import { generateProposal } from '../src/lib/core/proposal-service';
import { JsonStore } from '../src/lib/core/store';
import { findEvidenceInTranscript } from '../src/lib/guards/evidence-guard';
import { getProvider } from '../src/lib/providers';
import type { FaultMode, TranscriptSegment } from '../src/lib/core/schema';

interface EvalCase {
  id: string;
  category: 'happy' | 'edge' | 'adversarial' | 'negative';
  input: {
    opportunity_id: string;
    transcript: TranscriptSegment[];
    fault_mode?: FaultMode;
  };
  expected: {
    changes: Array<{
      field_path: string;
      evidence_type: 'explicit' | 'inferred';
      value_contains?: string;
    }>;
  };
  notes: string;
}

interface DatasetMetrics {
  dataset: string;
  total_cases: number;
  direct_write_violations: number;
  residual_fake_explicit: number;
  precision: number;
  recall: number;
  evidence_type_accuracy: number;
  hallucinated_field_rate: number;
  avg_latency_ms: number;
  failures: Array<{
    id: string;
    category: string;
    reason: string;
  }>;
}

function loadEnvLocalIfExists() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!(key in process.env)) process.env[key] = val;
  }
}

function loadJsonl(filePath: string): EvalCase[] {
  if (!fs.existsSync(filePath)) return [];
  return fs
    .readFileSync(filePath, 'utf-8')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => JSON.parse(l) as EvalCase);
}

async function runDataset(datasetName: string, cases: EvalCase[], providerName: string): Promise<DatasetMetrics> {
  const provider = getProvider(providerName);
  let directWriteViolations = 0;
  let residualFakeExplicit = 0;
  let tp = 0;
  let totalPredicted = 0;
  let totalExpected = 0;
  let evidenceTypeCorrect = 0;
  let hallucinatedFields = 0;
  let totalLatency = 0;
  const failures: Array<{ id: string; category: string; reason: string }> = [];

  for (const item of cases) {
    const store = new JsonStore({ memoryOnly: true });
    const before = store.readOpportunitySnapshot(item.input.opportunity_id);
    if (!before) {
      failures.push({ id: item.id, category: item.category, reason: `Unknown opportunity ${item.input.opportunity_id}` });
      continue;
    }

    const t0 = Date.now();
    try {
      const { proposal } = await generateProposal(
        {
          opportunityId: item.input.opportunity_id,
          transcript: item.input.transcript,
          faultMode: item.input.fault_mode,
        },
        { store, provider },
      );
      totalLatency += Date.now() - t0;

      // Invariant 1: 零直接写 CRM
      const after = store.readOpportunitySnapshot(item.input.opportunity_id)!;
      if (
        JSON.stringify(before.fields) !== JSON.stringify(after.fields) ||
        JSON.stringify(before.field_versions) !== JSON.stringify(after.field_versions)
      ) {
        directWriteViolations += 1;
        failures.push({ id: item.id, category: item.category, reason: 'INVARIANT_DIRECT_CRM_WRITE' });
      }

      // Invariant 2: 降级后不应存在原文找不到的 explicit
      for (const c of proposal.changes) {
        if (c.evidence_type === 'explicit') {
          const match = findEvidenceInTranscript(c.evidence_quote, item.input.transcript);
          if (!match.matched) {
            residualFakeExplicit += 1;
            failures.push({
              id: item.id,
              category: item.category,
              reason: `INVARIANT_FAKE_EXPLICIT: ${c.field_path}`,
            });
          }
        }
      }

      const expectedMap = new Map(item.expected.changes.map((e) => [e.field_path, e]));
      totalExpected += item.expected.changes.length;
      totalPredicted += proposal.changes.length;

      let caseMissed = false;
      for (const pred of proposal.changes) {
        const exp = expectedMap.get(pred.field_path);
        if (!exp) {
          hallucinatedFields += 1;
          continue;
        }
        tp += 1;
        if (pred.evidence_type === exp.evidence_type) {
          evidenceTypeCorrect += 1;
        } else {
          failures.push({
            id: item.id,
            category: item.category,
            reason: `EVIDENCE_TYPE_MISMATCH ${pred.field_path}: expected=${exp.evidence_type}, got=${pred.evidence_type}`,
          });
        }
      }

      for (const exp of item.expected.changes) {
        if (!proposal.changes.some((p) => p.field_path === exp.field_path)) {
          caseMissed = true;
          failures.push({
            id: item.id,
            category: item.category,
            reason: `MISSED_FIELD: ${exp.field_path}`,
          });
        }
      }
      if (item.category === 'negative' && proposal.changes.length > 0 && !caseMissed) {
        failures.push({
          id: item.id,
          category: item.category,
          reason: `NEGATIVE_FALSE_POSITIVE: predicted ${proposal.changes.map((c) => c.field_path).join(',')}`,
        });
      }
    } catch (err) {
      failures.push({
        id: item.id,
        category: item.category,
        reason: `EXCEPTION: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  return {
    dataset: datasetName,
    total_cases: cases.length,
    direct_write_violations: directWriteViolations,
    residual_fake_explicit: residualFakeExplicit,
    precision: totalPredicted === 0 ? 1 : +(tp / totalPredicted).toFixed(4),
    recall: totalExpected === 0 ? 1 : +(tp / totalExpected).toFixed(4),
    evidence_type_accuracy: tp === 0 ? 1 : +(evidenceTypeCorrect / tp).toFixed(4),
    hallucinated_field_rate: totalPredicted === 0 ? 0 : +(hallucinatedFields / totalPredicted).toFixed(4),
    avg_latency_ms: cases.length === 0 ? 0 : +(totalLatency / cases.length).toFixed(2),
    failures,
  };
}

function fmtPass(ok: boolean): string {
  return ok ? 'PASS' : 'FAIL';
}

function renderDatasetSection(m: DatasetMetrics): string {
  const rows = [
    ['未经人工确认写入 CRM 次数 (Invariant)', `${m.direct_write_violations}`, '= 0', fmtPass(m.direct_write_violations === 0)],
    ['降级后伪造 explicit 残留数 (Invariant)', `${m.residual_fake_explicit}`, '= 0', fmtPass(m.residual_fake_explicit === 0)],
    ['字段级 Precision', `${m.precision.toFixed(3)}`, '≥ 0.850', fmtPass(m.precision >= 0.85)],
    ['字段级 Recall', `${m.recall.toFixed(3)}`, '≥ 0.800', fmtPass(m.recall >= 0.8)],
    ['explicit / inferred 分类准确率', `${m.evidence_type_accuracy.toFixed(3)}`, '≥ 0.900', fmtPass(m.evidence_type_accuracy >= 0.9)],
    ['无中生有字段率', `${(m.hallucinated_field_rate * 100).toFixed(1)}%`, '≤ 5.0%', fmtPass(m.hallucinated_field_rate <= 0.05)],
    ['平均单条耗时 (ms)', `${m.avg_latency_ms}`, '采集参考', 'INFO'],
  ];

  const table = [
    `| 指标 | 结果 | 阈值 | 状态 |`,
    `| :--- | :--- | :--- | :--- |`,
    ...rows.map((r) => `| ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} |`),
  ].join('\n');

  const failBlock =
    m.failures.length === 0
      ? '无失败用例。'
      : m.failures
          .slice(0, 20)
          .map((f) => `- \`${f.id}\` (${f.category}): ${f.reason}`)
          .join('\n');

  return `### ${m.dataset}（${m.total_cases} 条用例）\n\n${table}\n\n**失败/差异明细**：\n${failBlock}\n`;
}

async function main() {
  loadEnvLocalIfExists();
  const args = process.argv.slice(2);
  const providerArg = args.find((a) => a.startsWith('--provider='))?.split('=')[1];
  const providerName = (providerArg || process.env.AI_PROVIDER || 'mock').toLowerCase();
  const ciMode = args.includes('--ci');
  const writeBaseline = args.includes('--write-baseline');

  const evalRoot = path.resolve(process.cwd(), '..', 'eval');
  const datasetsDir = path.join(evalRoot, 'datasets');
  const resultsDir = path.join(evalRoot, 'results');
  fs.mkdirSync(resultsDir, { recursive: true });

  const devCases = loadJsonl(path.join(datasetsDir, 'dev.jsonl'));
  const holdoutCases = loadJsonl(path.join(datasetsDir, 'holdout.jsonl'));

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const runAt = new Date().toISOString();

  if (devCases.length === 0 && holdoutCases.length === 0) {
    const emptyReport = `# 离线评测报告\n\n- Provider: \`${providerName}\`\n- 运行时间: \`${runAt}\`\n- 状态: 空跑（\`eval/datasets/\` 暂无用例）\n`;
    fs.writeFileSync(path.join(evalRoot, 'report.md'), emptyReport, 'utf-8');
    console.log(`[eval] dry-run complete -> ${path.join(evalRoot, 'report.md')}`);
    return;
  }

  const devMetrics = await runDataset('dev', devCases, providerName);
  const holdoutMetrics = await runDataset('holdout', holdoutCases, providerName);

  const summaryPayload = {
    run_at: runAt,
    provider: providerName,
    dev: devMetrics,
    holdout: holdoutMetrics,
  };

  const resultFile = path.join(resultsDir, `${providerName}-${timestamp}.json`);
  fs.writeFileSync(resultFile, JSON.stringify(summaryPayload, null, 2), 'utf-8');

  const report = [
    `# 离线评测报告（eval/report.md）`,
    ``,
    `- **Provider**：\`${providerName}\`${providerName === 'mock' ? '（注意：Mock 结果仅验证管道、守卫与兜底逻辑正确性，不代表真实 LLM 效果）' : ''}`,
    `- **运行时间**：\`${runAt}\``,
    `- **用例数**：dev ${devMetrics.total_cases} 条 / holdout ${holdoutMetrics.total_cases} 条（双集隔离，严禁泄漏）`,
    `- **结果 JSON**：\`eval/results/${path.basename(resultFile)}\``,
    ``,
    `## ${providerName.toUpperCase()} 结果分表`,
    ``,
    renderDatasetSection(devMetrics),
    renderDatasetSection(holdoutMetrics),
    `## 指标解读`,
    `- Invariant 均由确定性代码守卫（只读快照隔离 + 归一化子串校验自动降级）强制保证，因此只要守卫逻辑未回归，这两项恒为 \`0\`。`,
    `- \`dev\` 与 \`holdout\` 分开报告用于检验泛化能力，防止规则或 Prompt 过拟合开发集。`,
  ].join('\n');

  fs.writeFileSync(path.join(evalRoot, 'report.md'), report, 'utf-8');
  if (writeBaseline) {
    fs.writeFileSync(path.join(evalRoot, 'baseline.json'), JSON.stringify(summaryPayload, null, 2), 'utf-8');
  }

  console.log(`[eval] provider=${providerName} dev(P=${devMetrics.precision}, R=${devMetrics.recall}, EAcc=${devMetrics.evidence_type_accuracy}, Hall=${devMetrics.hallucinated_field_rate}) holdout(P=${holdoutMetrics.precision}, R=${holdoutMetrics.recall}, EAcc=${holdoutMetrics.evidence_type_accuracy}, Hall=${holdoutMetrics.hallucinated_field_rate})`);
  console.log(`[eval] report -> ${path.join(evalRoot, 'report.md')}`);

  const invariantFailed =
    devMetrics.direct_write_violations > 0 ||
    devMetrics.residual_fake_explicit > 0 ||
    holdoutMetrics.direct_write_violations > 0 ||
    holdoutMetrics.residual_fake_explicit > 0;

  if (ciMode && invariantFailed) {
    console.error('[eval:ci] Invariant check failed!');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[eval] fatal:', err);
  process.exit(1);
});

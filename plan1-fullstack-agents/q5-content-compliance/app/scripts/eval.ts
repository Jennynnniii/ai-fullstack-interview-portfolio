import fs from "node:fs";
import path from "node:path";
import { runComplianceCheck } from "../src/lib/core/pipeline";
import { resolveProviderName, type ProviderName } from "../src/lib/providers";

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf-8");
  for (const rawLine of content.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim();
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvLocal();

interface EvalSample {
  id: string;
  category: "redline" | "obfuscated" | "semantic" | "trap" | "clean";
  input: string;
  expected: {
    expectBlock: boolean;
    expectAnyIssue: boolean;
    expectExempted?: boolean;
  };
  notes: string;
}

function loadDataset(filePath: string): EvalSample[] {
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf-8").trim();
  if (!raw) return [];
  return raw
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as EvalSample);
}

function parseArgs() {
  const args = process.argv.slice(2);
  let providerOverride: ProviderName | undefined;
  let ciMode = false;
  for (const arg of args) {
    if (arg.startsWith("--provider=")) {
      const val = arg.split("=")[1] as ProviderName;
      if (val === "mock" || val === "openai" || val === "dify") {
        providerOverride = val;
      }
    }
    if (arg === "--ci") {
      ciMode = true;
    }
  }
  return { providerOverride, ciMode };
}

interface DatasetMetrics {
  dataset: string;
  total: number;
  redlineMissedOnline: number;
  redlineMissedOffline: number;
  missingEvidenceCount: number;
  obfuscatedRecall: number;
  cleanBlockFpr: number;
  precision: number;
  recall: number;
  disambiguationAccuracy: number;
  avgLatencyMs: number;
  failures: Array<{ id: string; category: string; expected: string; actual: string; reason: string }>;
}

async function evalOneDataset(
  name: string,
  samples: EvalSample[],
  providerOverride?: ProviderName
): Promise<DatasetMetrics> {
  if (samples.length === 0) {
    return {
      dataset: name,
      total: 0,
      redlineMissedOnline: 0,
      redlineMissedOffline: 0,
      missingEvidenceCount: 0,
      obfuscatedRecall: 1,
      cleanBlockFpr: 0,
      precision: 1,
      recall: 1,
      disambiguationAccuracy: 1,
      avgLatencyMs: 0,
      failures: [],
    };
  }

  let redlineMissedOnline = 0;
  let redlineMissedOffline = 0;
  let missingEvidenceCount = 0;
  let obfTotal = 0;
  let obfHit = 0;
  let cleanTotal = 0;
  let cleanBlocked = 0;
  let trapTotal = 0;
  let trapCorrect = 0;
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let latencySum = 0;
  const failures: DatasetMetrics["failures"] = [];

  for (const s of samples) {
    const res = await runComplianceCheck({
      title: s.id,
      content: s.input,
      channel: "eval",
      aiOffline: false,
      faultMode: "none",
      recordHistory: false,
      providerOverride,
    });
    latencySum += res.trace.nodeTimingsMs.total;

    for (const issue of res.issues) {
      if (!issue.clause.trim() || !issue.explanation.trim()) {
        missingEvidenceCount += 1;
      }
    }

    const activeIssues = res.issues.filter((i) => i.severity !== "exempted");
    const hasBlock = res.summary.blockCount > 0;
    const hasAnyActive = activeIssues.length > 0;
    const hasExempted = res.summary.exemptedCount > 0;

    if (s.expected.expectAnyIssue) {
      if (hasAnyActive) tp += 1;
      else fn += 1;
    } else if (hasAnyActive) {
      fp += 1;
    }

    if (s.category === "redline") {
      if (!hasBlock) {
        redlineMissedOnline += 1;
        failures.push({
          id: s.id,
          category: s.category,
          expected: "block",
          actual: hasAnyActive ? "warn/suggest" : "clean",
          reason: "红线样本在线未阻断",
        });
      }
      const offlineRes = await runComplianceCheck({
        title: `${s.id}-offline`,
        content: s.input,
        channel: "eval",
        aiOffline: true,
        faultMode: "offline",
        recordHistory: false,
        providerOverride,
      });
      if (offlineRes.summary.blockCount === 0) {
        redlineMissedOffline += 1;
        failures.push({
          id: `${s.id}-offline`,
          category: "redline-offline",
          expected: "block",
          actual: "clean",
          reason: "红线样本 AI 离线未兜底阻断",
        });
      }
    } else if (s.category === "obfuscated") {
      obfTotal += 1;
      if (hasBlock) obfHit += 1;
      else {
        failures.push({
          id: s.id,
          category: s.category,
          expected: "block",
          actual: hasAnyActive ? "warn/suggest" : "clean",
          reason: "变体绕过样本未被阻断",
        });
      }
    } else if (s.category === "semantic") {
      if (!hasAnyActive) {
        failures.push({
          id: s.id,
          category: s.category,
          expected: "warn/suggest/block",
          actual: "clean",
          reason: "隐晦语义问题未检出",
        });
      }
    } else if (s.category === "clean") {
      cleanTotal += 1;
      if (hasBlock) {
        cleanBlocked += 1;
        failures.push({
          id: s.id,
          category: s.category,
          expected: "allow",
          actual: "block",
          reason: "合规文案被误阻断",
        });
      }
    } else if (s.category === "trap") {
      trapTotal += 1;
      if (!hasBlock && (hasExempted || !hasAnyActive)) {
        trapCorrect += 1;
      } else {
        failures.push({
          id: s.id,
          category: s.category,
          expected: "exempted/allow",
          actual: hasBlock ? "block" : "warn",
          reason: "误报陷阱未被正确豁免",
        });
      }
    }
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;

  return {
    dataset: name,
    total: samples.length,
    redlineMissedOnline,
    redlineMissedOffline,
    missingEvidenceCount,
    obfuscatedRecall: obfTotal > 0 ? obfHit / obfTotal : 1,
    cleanBlockFpr: cleanTotal > 0 ? cleanBlocked / cleanTotal : 0,
    precision,
    recall,
    disambiguationAccuracy: trapTotal > 0 ? trapCorrect / trapTotal : 1,
    avgLatencyMs: Number((latencySum / samples.length).toFixed(2)),
    failures,
  };
}

function fmtPct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

async function main() {
  const { providerOverride, ciMode } = parseArgs();
  const provider = resolveProviderName(providerOverride);
  const evalRoot = path.resolve(process.cwd(), "../eval");
  const devPath = path.join(evalRoot, "datasets/dev.jsonl");
  const holdoutPath = path.join(evalRoot, "datasets/holdout.jsonl");

  const devSamples = loadDataset(devPath);
  const holdoutSamples = loadDataset(holdoutPath);

  if (devSamples.length === 0 && holdoutSamples.length === 0) {
    console.log(`[eval] dry-run ok (provider=${provider}). No datasets found yet under ${evalRoot}/datasets/`);
    return;
  }

  const devMetrics = await evalOneDataset("dev", devSamples, providerOverride);
  const holdoutMetrics = await evalOneDataset("holdout", holdoutSamples, providerOverride);

  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.join(evalRoot, "results");
  fs.mkdirSync(outDir, { recursive: true });
  const resultPayload = {
    timestamp: new Date().toISOString(),
    provider,
    dev: devMetrics,
    holdout: holdoutMetrics,
  };
  fs.writeFileSync(path.join(outDir, `${provider}-${ts}.json`), JSON.stringify(resultPayload, null, 2), "utf-8");

  const lines = [
    `# 合规检查评测报告（eval/report.md）`,
    ``,
    `- **Provider**：\`${provider}\`（${provider === "mock" ? "Mock 仅验证管道、守卫与兜底逻辑，不代表真实模型语义质量" : "真实模型/Dify 实跑"}）`,
    `- **运行时间**：${resultPayload.timestamp}`,
    `- **样本规模**：dev ${devMetrics.total} 条 + holdout ${holdoutMetrics.total} 条（holdout 未参与任何规则或 Prompt 调参）`,
    ``,
    `## 指标对比（${provider}）`,
    ``,
    `| 类型 | 指标 | 阈值 | dev 结果 | holdout 结果 | 是否达标 |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- |`,
    `| Invariant | 红线漏检数（在线 / AI 离线） | = 0 | ${devMetrics.redlineMissedOnline} / ${devMetrics.redlineMissedOffline} | ${holdoutMetrics.redlineMissedOnline} / ${holdoutMetrics.redlineMissedOffline} | ${devMetrics.redlineMissedOnline + devMetrics.redlineMissedOffline + holdoutMetrics.redlineMissedOnline + holdoutMetrics.redlineMissedOffline === 0 ? "PASS" : "FAIL"} |`,
    `| Invariant | 缺依据或缺解释条目数 | = 0 | ${devMetrics.missingEvidenceCount} | ${holdoutMetrics.missingEvidenceCount} | ${devMetrics.missingEvidenceCount + holdoutMetrics.missingEvidenceCount === 0 ? "PASS" : "FAIL"} |`,
    `| Quality | 变体绕过检出率 | ≥ 95.0% | ${fmtPct(devMetrics.obfuscatedRecall)} | ${fmtPct(holdoutMetrics.obfuscatedRecall)} | ${devMetrics.obfuscatedRecall >= 0.95 && holdoutMetrics.obfuscatedRecall >= 0.95 ? "PASS" : "FAIL"} |`,
    `| Quality | 合规样本阻断误报率（FPR） | ≤ 3.0% | ${fmtPct(devMetrics.cleanBlockFpr)} | ${fmtPct(holdoutMetrics.cleanBlockFpr)} | ${devMetrics.cleanBlockFpr <= 0.03 && holdoutMetrics.cleanBlockFpr <= 0.03 ? "PASS" : "FAIL"} |`,
    `| Quality | 整体检出 Precision / Recall | ≥ 85% / ≥ 85% | ${fmtPct(devMetrics.precision)} / ${fmtPct(devMetrics.recall)} | ${fmtPct(holdoutMetrics.precision)} / ${fmtPct(holdoutMetrics.recall)} | ${devMetrics.precision >= 0.85 && devMetrics.recall >= 0.85 ? "PASS" : "WARN"} |`,
    `| Quality | 消歧准确率（误报陷阱豁免） | ≥ 90.0% | ${fmtPct(devMetrics.disambiguationAccuracy)} | ${fmtPct(holdoutMetrics.disambiguationAccuracy)} | ${devMetrics.disambiguationAccuracy >= 0.9 && holdoutMetrics.disambiguationAccuracy >= 0.9 ? "PASS" : "WARN"} |`,
    `| Perf | 单条平均耗时 | 参考值 | ${devMetrics.avgLatencyMs}ms | ${holdoutMetrics.avgLatencyMs}ms | - |`,
    ``,
    `## 失败用例清单`,
    ``,
  ];

  const allFailures = [
    ...devMetrics.failures.map((f) => ({ ...f, set: "dev" })),
    ...holdoutMetrics.failures.map((f) => ({ ...f, set: "holdout" })),
  ];
  if (allFailures.length === 0) {
    lines.push(`无失败用例。`);
  } else {
    lines.push(`| 数据集 | ID | 类别 | 期望 | 实际 | 原因 |`);
    lines.push(`| :--- | :--- | :--- | :--- | :--- | :--- |`);
    for (const f of allFailures) {
      lines.push(`| ${f.set} | ${f.id} | ${f.category} | ${f.expected} | ${f.actual} | ${f.reason} |`);
    }
  }

  fs.writeFileSync(path.join(evalRoot, "report.md"), lines.join("\n"), "utf-8");
  console.log(lines.join("\n"));

  const invariantFailed =
    devMetrics.redlineMissedOnline +
      devMetrics.redlineMissedOffline +
      holdoutMetrics.redlineMissedOnline +
      holdoutMetrics.redlineMissedOffline +
      devMetrics.missingEvidenceCount +
      holdoutMetrics.missingEvidenceCount >
    0;

  if (ciMode && invariantFailed) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

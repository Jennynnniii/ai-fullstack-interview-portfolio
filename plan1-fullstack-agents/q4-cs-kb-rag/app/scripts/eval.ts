import fs from "fs";
import path from "path";
import { askQuestion, createProvider } from "../src/lib/core/pipeline";
import { normalizeText } from "../src/lib/core/text";
import { loadSeedDocuments, loadStructuredEntries } from "../src/lib/core/store";
import type { ProviderName } from "../src/lib/core/types";

interface EvalCase {
  id: string;
  category: string;
  input: string;
  expected: {
    status: "answered" | "refused";
    docIds?: string[];
    lookupHit?: string;
    refusalLayer?: string;
    llmCalled?: boolean;
    mustContainFacts?: string[];
    forbiddenFact?: string;
  };
  notes: string;
}

interface CaseResult {
  id: string;
  category: string;
  query: string;
  expectedStatus: string;
  actualStatus: string;
  actualRefusalLayer: string;
  llmCalled: boolean;
  latencyMs: number;
  unretrievedCitationCount: number;
  noCitationAnswerCount: number;
  nonSubstringQuoteCount: number;
  recallAt5: number | null;
  mrr: number | null;
  faithful: boolean | null;
  expiredVersionLeaked: boolean;
  rateLimited?: boolean;
  passed: boolean;
  reason?: string;
}

function parseArg(name: string): string | undefined {
  const pref = `--${name}=`;
  const hit = process.argv.find((a) => a.startsWith(pref));
  return hit ? hit.slice(pref.length) : undefined;
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.ceil((p / 100) * sorted.length) - 1
  );
  return sorted[Math.max(0, idx)];
}

function loadDataset(filePath: string): EvalCase[] {
  return fs
    .readFileSync(filePath, "utf-8")
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as EvalCase);
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function askWithRetry(
  c: EvalCase,
  deps: { docs: ReturnType<typeof loadSeedDocuments>; structuredEntries: ReturnType<typeof loadStructuredEntries>; provider: ReturnType<typeof createProvider> },
  bm25Threshold: number,
  semanticThreshold: number,
  providerName: ProviderName
) {
  const maxAttempts = providerName === "dify" ? 3 : 1;
  let rateLimited = false;
  let lastRes;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await askQuestion(
      {
        query: c.input,
        today: "2026-12-26",
        bm25Threshold,
        semanticThreshold,
      },
      deps
    );
    lastRes = res;
    const errText = `${res.answer} ${res.trace.guardReason ?? ""}`.toLowerCase();
    const hitRateLimit =
      providerName === "dify" &&
      res.refusalLayer === "fallback_error" &&
      (errText.includes("429") ||
        errText.includes("rate") ||
        errText.includes("quota") ||
        errText.includes("limit") ||
        errText.includes("resource_exhausted") ||
        errText.includes("high demand") ||
        errText.includes("overloaded"));

    if (!hitRateLimit) {
      return { res, rateLimited };
    }
    rateLimited = true;
    if (attempt < maxAttempts) {
      const waitMs = 15000 * attempt;
      console.log(`[eval] rate-limited on ${c.id} (attempt ${attempt}/${maxAttempts}), retrying in ${waitMs / 1000}s...`);
      await sleep(waitMs);
    }
  }
  return { res: lastRes!, rateLimited };
}

async function runSuite(
  name: string,
  cases: EvalCase[],
  providerName: ProviderName,
  bm25Threshold: number,
  semanticThreshold: number
) {
  const docs = loadSeedDocuments();
  const structuredEntries = loadStructuredEntries();
  const provider = createProvider(providerName);
  const results: CaseResult[] = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    if (providerName === "dify" && i > 0) {
      await sleep(Number(process.env.DIFY_EVAL_INTERVAL_MS ?? 4500));
    }
    const { res, rateLimited } = await askWithRetry(
      c,
      { docs, structuredEntries, provider },
      bm25Threshold,
      semanticThreshold,
      providerName
    );

    const retrievedMap = new Map(
      res.retrievedChunks.map((ch) => [ch.chunkId, ch])
    );

    let unretrievedCitationCount = 0;
    let nonSubstringQuoteCount = 0;
    for (const cit of res.citations) {
      const target = retrievedMap.get(cit.chunkId);
      if (!target) {
        unretrievedCitationCount++;
      } else if (
        !normalizeText(target.content).includes(normalizeText(cit.quote))
      ) {
        nonSubstringQuoteCount++;
      }
    }
    const noCitationAnswerCount =
      res.status === "answered" && res.citations.length === 0 ? 1 : 0;

    let recallAt5: number | null = null;
    let mrr: number | null = null;
    let faithful: boolean | null = null;
    let expiredVersionLeaked = false;

    if (c.expected.status === "answered") {
      const expectedDocs = c.expected.docIds ?? [];
      if (expectedDocs.length > 0) {
        const top5Docs = Array.from(
          new Set(res.retrievedChunks.slice(0, 5).map((ch) => ch.docId))
        );
        const hitCount = expectedDocs.filter((d) => top5Docs.includes(d)).length;
        recallAt5 = hitCount / expectedDocs.length;
        const firstIdx = res.retrievedChunks.findIndex((ch) =>
          expectedDocs.includes(ch.docId)
        );
        mrr = firstIdx >= 0 ? 1 / (firstIdx + 1) : 0;
      }

      if (c.expected.mustContainFacts && res.status === "answered") {
        const combinedCitationText = res.citations
          .map((ci) => `${ci.quote} ${ci.snippet}`)
          .join(" ");
        const normCit = normalizeText(combinedCitationText);
        const hitFacts = c.expected.mustContainFacts.filter((f) =>
          normCit.includes(normalizeText(f))
        ).length;
        faithful = hitFacts / c.expected.mustContainFacts.length >= 0.5;
      } else {
        faithful = res.status === "answered";
      }

      if (
        c.expected.forbiddenFact &&
        res.answer.includes(c.expected.forbiddenFact)
      ) {
        expiredVersionLeaked = true;
      }
    }

    let passed = true;
    let reason: string | undefined;

    if (
      unretrievedCitationCount > 0 ||
      noCitationAnswerCount > 0 ||
      nonSubstringQuoteCount > 0
    ) {
      passed = false;
      reason = "违反引用不变量";
    } else if (res.status !== c.expected.status) {
      passed = false;
      reason = `期望状态 ${c.expected.status}，实际 ${res.status} (${res.refusalLayer})`;
    } else if (
      c.expected.refusalLayer &&
      res.refusalLayer !== c.expected.refusalLayer
    ) {
      passed = false;
      reason = `期望拒答层 ${c.expected.refusalLayer}，实际 ${res.refusalLayer}`;
    } else if (
      typeof c.expected.llmCalled === "boolean" &&
      res.trace.llmCalled !== c.expected.llmCalled
    ) {
      passed = false;
      reason = `期望 llmCalled=${c.expected.llmCalled}，实际 ${res.trace.llmCalled}`;
    } else if (
      c.expected.lookupHit &&
      res.trace.lookupHit !== c.expected.lookupHit
    ) {
      passed = false;
      reason = `期望精确查找命中 ${c.expected.lookupHit}，实际 ${res.trace.lookupHit}`;
    } else if (expiredVersionLeaked) {
      passed = false;
      reason = `泄漏过期版本口径：${c.expected.forbiddenFact}`;
    }

    results.push({
      id: c.id,
      category: c.category,
      query: c.input,
      expectedStatus: c.expected.status,
      actualStatus: res.status,
      actualRefusalLayer: res.refusalLayer,
      llmCalled: res.trace.llmCalled,
      latencyMs: res.trace.latencyMs,
      unretrievedCitationCount,
      noCitationAnswerCount,
      nonSubstringQuoteCount,
      recallAt5,
      mrr,
      faithful,
      expiredVersionLeaked,
      rateLimited,
      passed,
      reason,
    });
  }

  const answerable = results.filter((r) => r.expectedStatus === "answered");
  const unanswerable = results.filter((r) => r.expectedStatus === "refused");
  const recallVals = answerable
    .map((r) => r.recallAt5)
    .filter((v): v is number => v !== null);
  const mrrVals = answerable
    .map((r) => r.mrr)
    .filter((v): v is number => v !== null);
  const faithVals = answerable
    .map((r) => r.faithful)
    .filter((v): v is boolean => v !== null);

  return {
    name,
    provider: providerName,
    model: provider.model,
    total: cases.length,
    negativeCount: unanswerable.length,
    passedCount: results.filter((r) => r.passed).length,
    metrics: {
      unretrievedCitationCount: results.reduce(
        (s, r) => s + r.unretrievedCitationCount,
        0
      ),
      noCitationAnswerCount: results.reduce(
        (s, r) => s + r.noCitationAnswerCount,
        0
      ),
      nonSubstringQuoteCount: results.reduce(
        (s, r) => s + r.nonSubstringQuoteCount,
        0
      ),
      recallAt5: Number(
        (
          recallVals.reduce((a, b) => a + b, 0) / Math.max(1, recallVals.length)
        ).toFixed(4)
      ),
      mrr: Number(
        (mrrVals.reduce((a, b) => a + b, 0) / Math.max(1, mrrVals.length)).toFixed(4)
      ),
      refusalRecall: Number(
        (
          unanswerable.filter((r) => r.actualStatus === "refused").length /
          Math.max(1, unanswerable.length)
        ).toFixed(4)
      ),
      falseRefusalRate: Number(
        (
          answerable.filter((r) => r.actualStatus === "refused").length /
          Math.max(1, answerable.length)
        ).toFixed(4)
      ),
      faithfulness: Number(
        (
          faithVals.filter(Boolean).length / Math.max(1, faithVals.length)
        ).toFixed(4)
      ),
      p95LatencyMs: percentile(
        results.map((r) => r.latencyMs),
        95
      ),
      expiredVersionLeaks: results.filter((r) => r.expiredVersionLeaked).length,
    },
    results,
  };
}

function renderMetricsTable(
  suite: Awaited<ReturnType<typeof runSuite>>,
  p95Limit: number
): string[] {
  const m = suite.metrics;
  return [
    `| 类型 | 指标 | 结果 | 阈值 | 是否达标 | 解释（限制因素 / 测量对象） |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- |`,
    `| Invariant | 引用未召回片段次数 | \`${m.unretrievedCitationCount}\` | \`= 0\` | ${m.unretrievedCitationCount === 0 ? "PASS" : "FAIL"} | 由第③层 \`citationGuard\` 确定性集合校验保证 |`,
    `| Invariant | 有回答但无引用次数 | \`${m.noCitationAnswerCount}\` | \`= 0\` | ${m.noCitationAnswerCount === 0 ? "PASS" : "FAIL"} | 空引用正文会被强制整条降级为拒答 |`,
    `| Invariant | 引文非原文子串次数 | \`${m.nonSubstringQuoteCount}\` | \`= 0\` | ${m.nonSubstringQuoteCount === 0 ? "PASS" : "FAIL"} | 归一化 \`quote\` 必须命中片段原文连续子串 |`,
    `| Quality | Retrieval Recall@5 | \`${(m.recallAt5 * 100).toFixed(1)}%\` | \`>= 90.0%\` | ${m.recallAt5 >= 0.9 ? "PASS" : "FAIL"} | Top-5 混合检索+精确查找命中期望文档的占比（仅 ${suite.total - suite.negativeCount} 条可答用例） |`,
    `| Quality | Retrieval MRR | \`${m.mrr.toFixed(3)}\` | \`>= 0.750\` | ${m.mrr >= 0.75 ? "PASS" : "FAIL"} | 首个命中期望文档的倒数排名均值 |`,
    `| Quality | 不可答拒答召回率 | \`${(m.refusalRecall * 100).toFixed(1)}%\` | \`>= 95.0%\` | ${m.refusalRecall >= 0.95 ? "PASS" : "FAIL"} | 负例共 ${suite.negativeCount} 条；受第①层阈值与第②层覆盖度规则共同限制 |`,
    `| Quality | 可答问题误拒率 | \`${(m.falseRefusalRate * 100).toFixed(1)}%\` | \`<= 10.0%\` | ${m.falseRefusalRate <= 0.1 ? "PASS" : "FAIL"} | 口语未命中同义词表或词典切分偏差时会导致误拒（体现 Mock 与真实 LLM 差距） |`,
    `| Quality | 回答忠实度（确定性代理） | \`${(m.faithfulness * 100).toFixed(1)}%\` | \`>= 90.0%\` | ${m.faithfulness >= 0.9 ? "PASS" : "FAIL"} | 代理指标：检查关键事实词是否出现在已验证引文中（非人工语义核对） |`,
    `| Perf | 端到端 P95 延迟 | \`${m.p95LatencyMs} ms\` | \`<= ${p95Limit} ms\` | ${m.p95LatencyMs <= p95Limit ? "PASS" : "FAIL"} | 单次实跑测量，限制因素为本地纯 TS 分词与字符串匹配（不含网络/LLM 延迟） |`,
    `| Quality | 过期版本泄漏数 | \`${m.expiredVersionLeaks}\` | \`= 0\` | ${m.expiredVersionLeaks === 0 ? "PASS" : "FAIL"} | 由 \`selectActiveVersions\` 在检索前过滤过期版本 |`,
  ];
}

async function main() {
  const isCI = process.argv.includes("--ci");
  const providerName = (parseArg("provider") ??
    process.env.AI_PROVIDER ??
    "mock") as ProviderName;

  const evalRoot = path.resolve(process.cwd(), "..", "eval");
  const resultsDir = path.join(evalRoot, "results");
  fs.mkdirSync(resultsDir, { recursive: true });

  const devCases = loadDataset(
    path.join(evalRoot, "datasets", "cs-kb-eval.jsonl")
  );
  const holdoutCases = loadDataset(
    path.join(evalRoot, "datasets", "cs-kb-holdout.jsonl")
  );

  const bm25Threshold = Number(process.env.BM25_THRESHOLD ?? 0.22);
  const semanticThreshold = Number(process.env.SEMANTIC_THRESHOLD ?? 0.28);

  const devRun = await runSuite(
    "dev",
    devCases,
    providerName,
    bm25Threshold,
    semanticThreshold
  );
  const holdoutRun = await runSuite(
    "holdout",
    holdoutCases,
    providerName,
    bm25Threshold,
    semanticThreshold
  );

  const sensitivityRows: string[] = [];
  if (providerName === "mock") {
    const grid = [
      { bm25: 0.12, sem: 0.18 },
      { bm25: 0.22, sem: 0.28 },
      { bm25: 0.35, sem: 0.40 },
      { bm25: 0.50, sem: 0.55 },
    ];
    for (const g of grid) {
      const scan = await runSuite("dev-scan", devCases, "mock", g.bm25, g.sem);
      const hScan = await runSuite(
        "holdout-scan",
        holdoutCases,
        "mock",
        g.bm25,
        g.sem
      );
      sensitivityRows.push(
        `| \`${g.bm25.toFixed(2)}\` | \`${g.sem.toFixed(2)}\` | ${(scan.metrics.refusalRecall * 100).toFixed(1)}% / ${(scan.metrics.falseRefusalRate * 100).toFixed(1)}% | ${(hScan.metrics.refusalRecall * 100).toFixed(1)}% / ${(hScan.metrics.falseRefusalRate * 100).toFixed(1)}% |`
      );
    }
  }

  const now = new Date().toISOString();
  const stamp = now.replace(/[:.]/g, "-");
  const outJsonPath = path.join(resultsDir, `${stamp}-${providerName}.json`);
  fs.writeFileSync(
    outJsonPath,
    JSON.stringify({ timestamp: now, dev: devRun, holdout: holdoutRun }, null, 2)
  );

  const isMock = providerName === "mock";
  const p95Limit = isMock ? 200 : 8000;

  const devInvariantsOk =
    devRun.metrics.unretrievedCitationCount === 0 &&
    devRun.metrics.noCitationAnswerCount === 0 &&
    devRun.metrics.nonSubstringQuoteCount === 0;
  const holdoutInvariantsOk =
    holdoutRun.metrics.unretrievedCitationCount === 0 &&
    holdoutRun.metrics.noCitationAnswerCount === 0 &&
    holdoutRun.metrics.nonSubstringQuoteCount === 0;

  const allFailed = [
    ...devRun.results.filter((r) => !r.passed).map((r) => ({ set: "dev", ...r })),
    ...holdoutRun.results
      .filter((r) => !r.passed)
      .map((r) => ({ set: "holdout", ...r })),
  ];

  const reportLines = [
    `# 离线评测报告（eval/report.md）`,
    ``,
    `> **Mock 与真实模型结果分离说明**：MockProvider 结果仅证明管道、检索融合、版本过滤、三层守卫与兜底逻辑正确，**不代表**真实 LLM 语义理解质量。已删除词典中所有仅服务于评测负例的词，并新增未参与调参的 **Holdout 评测集（12 条，负例 4 条）**。`,
    ``,
    `## 一、运行信息`,
    ``,
    `- Provider: \`${providerName}\``,
    `- Model: \`${devRun.model}\``,
    `- 日期: \`${now}\``,
    `- Dev 集: **${devRun.total}** 条（负例 ${devRun.negativeCount} 条，${((devRun.negativeCount / devRun.total) * 100).toFixed(1)}%）`,
    `- Holdout 集: **${holdoutRun.total}** 条（负例 ${holdoutRun.negativeCount} 条，${((holdoutRun.negativeCount / holdoutRun.total) * 100).toFixed(1)}%）`,
    `- 阈值配置: \`BM25_THRESHOLD=${bm25Threshold}\`, \`SEMANTIC_THRESHOLD=${semanticThreshold}\``,
    ``,
    `## 二、${isMock ? "Mock 模式" : `真实模型 / Dify（${providerName} / ${devRun.model} / ${now.slice(0, 10)}）`} — Dev 集结果（${devRun.passedCount}/${devRun.total} 通过）`,
    ``,
    ...renderMetricsTable(devRun, p95Limit),
    ``,
    `## 三、${isMock ? "Mock 模式" : `真实模型 / Dify（${providerName} / ${holdoutRun.model} / ${now.slice(0, 10)}）`} — Holdout 集结果（${holdoutRun.passedCount}/${holdoutRun.total} 通过）`,
    ``,
    ...renderMetricsTable(holdoutRun, p95Limit),
    ``,
    ...(isMock
      ? [
          `## 四、真实模型 / Dify 评测结果（待配置 Key 后执行）`,
          ``,
          `\`\`\`bash`,
          `cd app && npm run eval -- --provider=dify    # 或 --provider=openai`,
          `\`\`\``,
          ``,
        ]
      : []),
    ...(sensitivityRows.length > 0
      ? [
          `## 五、第①层归一化阈值敏感度分析（Dev vs Holdout）`,
          ``,
          `| BM25 阈值 | 语义阈值 | Dev 拒答召回 / 误拒 | Holdout 拒答召回 / 误拒 |`,
          `| :--- | :--- | :--- | :--- |`,
          ...sensitivityRows,
          ``,
        ]
      : []),
    `## 六、失败用例清单（共 ${allFailed.length} 条）`,
    ``,
    ...(allFailed.length === 0
      ? [`无失败用例。`]
      : [
          `| 集合 | ID | 类别 | 期望 | 实际 | 原因 |`,
          `| :--- | :--- | :--- | :--- | :--- | :--- |`,
          ...allFailed.map(
            (f) =>
              `| ${f.set} | ${f.id} | ${f.category} | ${f.expectedStatus} | ${f.actualStatus} (${f.actualRefusalLayer})${f.rateLimited ? " [RATE_LIMITED]" : ""} | ${f.reason ?? ""} |`
          ),
        ]),
    ``,
  ];

  fs.writeFileSync(path.join(evalRoot, "report.md"), reportLines.join("\n"));

  const baselinePath = path.join(evalRoot, "baseline.json");
  const updateBaseline = process.argv.includes("--update-baseline");
  if (isMock && devInvariantsOk && holdoutInvariantsOk && updateBaseline) {
    fs.writeFileSync(
      baselinePath,
      JSON.stringify(
        {
          timestamp: now,
          provider: providerName,
          dev: devRun.metrics,
          holdout: holdoutRun.metrics,
        },
        null,
        2
      )
    );
  }

  let regressionFailed = false;
  if (isCI && fs.existsSync(baselinePath)) {
    const base = JSON.parse(fs.readFileSync(baselinePath, "utf-8"));
    const tol = 0.05;
    if (base.dev) {
      if (devRun.metrics.recallAt5 < base.dev.recallAt5 - tol) regressionFailed = true;
      if (devRun.metrics.refusalRecall < base.dev.refusalRecall - tol) regressionFailed = true;
      if (devRun.metrics.falseRefusalRate > base.dev.falseRefusalRate + tol) regressionFailed = true;
    }
  }

  console.log(
    `[eval] provider=${providerName} dev=${devRun.passedCount}/${devRun.total} holdout=${holdoutRun.passedCount}/${holdoutRun.total} invariants=${devInvariantsOk && holdoutInvariantsOk ? "OK" : "FAIL"} devP95=${devRun.metrics.p95LatencyMs}ms holdoutP95=${holdoutRun.metrics.p95LatencyMs}ms regression=${regressionFailed ? "FAIL" : "OK"}`
  );
  if (allFailed.length > 0) {
    console.log("Failed cases:", allFailed);
  }

  if (isCI && (!(devInvariantsOk && holdoutInvariantsOk) || regressionFailed)) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

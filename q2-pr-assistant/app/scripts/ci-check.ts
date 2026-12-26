import fs from "fs";
import path from "path";
import { runReviewPipeline } from "../src/lib/core/pipeline";
import type { FaultMode, ProviderName } from "../src/lib/types";

function getArg(flag: string): string | undefined {
  const exact = process.argv.find((a) => a.startsWith(`${flag}=`));
  return exact ? exact.slice(flag.length + 1) : undefined;
}

async function main() {
  const diffFile = getArg("--diff");
  const title = getArg("--title") ?? "CI Automated PR Check";
  const providerArg = getArg("--provider") as ProviderName | undefined;
  const faultArg = (getArg("--fault") ?? "none") as FaultMode;
  const advisoryOnly = process.argv.includes("--advisory-only");

  let diff = "";
  if (diffFile) {
    diff = fs.readFileSync(path.resolve(process.cwd(), diffFile), "utf8");
  } else if (!process.stdin.isTTY) {
    diff = fs.readFileSync(0, "utf8");
  } else {
    console.error("用法: npx tsx scripts/ci-check.ts --diff=<path> [--title=...] [--provider=mock|openai|dify] [--fault=none|timeout|error|malformed]");
    process.exit(2);
  }

  const result = await runReviewPipeline({
    prId: "ci-check",
    title,
    diff,
    providerName: providerArg,
    faultMode: faultArg,
    timeoutMs: faultArg === "timeout" ? 150 : 5000,
  });

  const summary = {
    verdict: result.gate.verdict,
    securityBlocking: result.gate.blockingCount,
    securitySuppressed: result.gate.suppressedCount,
    aiStatus: result.aiReview.status,
    aiComments: result.aiReview.comments.length,
    ciExitCode: advisoryOnly ? 0 : result.gate.ciExitCode,
    traceId: result.trace.traceId,
    durationMs: result.trace.totalDurationMs,
  };

  console.log(JSON.stringify(summary, null, 2));

  // 核心不变量：advisory-only 或 AI 故障绝不返回非 0；仅 Security Gate 阻断返回 1
  if (!advisoryOnly && result.gate.ciExitCode !== 0) {
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  console.error("ci-check unexpected error:", err);
  process.exit(1);
});

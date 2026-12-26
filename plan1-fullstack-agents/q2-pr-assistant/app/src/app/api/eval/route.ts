import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";

export async function GET() {
  const evalDir = path.resolve(process.cwd(), "../eval");
  const reportPath = path.join(evalDir, "report.md");
  const baselinePath = path.join(evalDir, "baseline.json");
  const resultsDir = path.join(evalDir, "results");

  const reportMarkdown = fs.existsSync(reportPath)
    ? fs.readFileSync(reportPath, "utf8")
    : null;
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
    : null;

  let latestResult: unknown = null;
  if (fs.existsSync(resultsDir)) {
    const files = fs
      .readdirSync(resultsDir)
      .filter((f) => f.endsWith(".json"))
      .sort()
      .reverse();
    if (files.length > 0) {
      latestResult = JSON.parse(fs.readFileSync(path.join(resultsDir, files[0]), "utf8"));
    }
  }

  return NextResponse.json({
    reportMarkdown,
    baseline,
    latestResult,
  });
}

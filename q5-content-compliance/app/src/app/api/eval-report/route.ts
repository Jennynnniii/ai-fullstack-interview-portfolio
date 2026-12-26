import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export async function GET() {
  const reportPath = path.resolve(process.cwd(), "../eval/report.md");
  const baselinePath = path.resolve(process.cwd(), "../eval/baseline.json");

  const reportMarkdown = fs.existsSync(reportPath)
    ? fs.readFileSync(reportPath, "utf-8")
    : "尚未生成评测报告，请在 `app/` 目录运行 `npm run eval`。";

  let baseline: unknown = null;
  if (fs.existsSync(baselinePath)) {
    try {
      baseline = JSON.parse(fs.readFileSync(baselinePath, "utf-8"));
    } catch {
      baseline = null;
    }
  }

  return NextResponse.json({ reportMarkdown, baseline });
}

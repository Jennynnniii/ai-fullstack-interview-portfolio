import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const evalDir = path.resolve(process.cwd(), "../eval");
  const reportPath = path.join(evalDir, "report.md");
  const baselinePath = path.join(evalDir, "baseline.json");

  const report = fs.existsSync(reportPath)
    ? fs.readFileSync(reportPath, "utf8")
    : "# 评测报告尚未生成\n\n请在 `app/` 目录下运行 `npm run eval`。";

  let baseline: unknown = null;
  if (fs.existsSync(baselinePath)) {
    try {
      baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8")) as unknown;
    } catch {
      baseline = null;
    }
  }

  return NextResponse.json({ report, baseline });
}

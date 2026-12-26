import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  const evalDir = path.resolve(process.cwd(), "..", "eval");
  const reportPath = path.join(evalDir, "report.md");
  const baselinePath = path.join(evalDir, "baseline.json");

  const report = fs.existsSync(reportPath)
    ? fs.readFileSync(reportPath, "utf-8")
    : null;
  const baseline = fs.existsSync(baselinePath)
    ? JSON.parse(fs.readFileSync(baselinePath, "utf-8"))
    : null;

  return NextResponse.json({ report, baseline });
}

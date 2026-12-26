import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';

export async function GET() {
  const reportPath = path.resolve(process.cwd(), '..', 'eval', 'report.md');
  if (!fs.existsSync(reportPath)) {
    return NextResponse.json({
      exists: false,
      markdown: '尚未生成评测报告，请在 `app/` 目录运行 `npm run eval`。',
    });
  }
  const markdown = fs.readFileSync(reportPath, 'utf-8');
  return NextResponse.json({ exists: true, markdown });
}

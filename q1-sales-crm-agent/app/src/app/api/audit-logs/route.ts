import { NextResponse } from 'next/server';
import { appStore } from '@/lib/core/store';

export async function GET() {
  const db = appStore.read();
  // 统计线上审批信号（采纳率/编辑率/拒绝率）
  let accepted = 0;
  let edited = 0;
  let rejected = 0;
  let skipped = 0;
  for (const p of db.proposals) {
    for (const c of p.changes) {
      if (c.review_decision === 'accept') accepted += 1;
      else if (c.review_decision === 'edit') edited += 1;
      else if (c.review_decision === 'reject') rejected += 1;
      else if (c.review_decision === 'skipped') skipped += 1;
    }
  }
  const reviewedTotal = accepted + edited + rejected;

  return NextResponse.json({
    audit_logs: db.audit_logs.slice(0, 100),
    signals: {
      accepted,
      edited,
      rejected,
      skipped,
      accept_rate: reviewedTotal ? +(accepted / reviewedTotal).toFixed(3) : null,
      edit_rate: reviewedTotal ? +(edited / reviewedTotal).toFixed(3) : null,
      reject_rate: reviewedTotal ? +(rejected / reviewedTotal).toFixed(3) : null,
    },
  });
}

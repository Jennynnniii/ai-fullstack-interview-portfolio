import { NextResponse } from 'next/server';
import { appStore } from '@/lib/core/store';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const opp = appStore.readOpportunitySnapshot(id);
  if (!opp) {
    return NextResponse.json({ error: '商机不存在' }, { status: 404 });
  }
  return NextResponse.json({ opportunity: opp });
}

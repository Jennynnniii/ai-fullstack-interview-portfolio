import { NextResponse } from 'next/server';
import { appStore } from '@/lib/core/store';

export async function POST() {
  const db = appStore.reset();
  return NextResponse.json({ ok: true, opportunities: db.opportunities });
}

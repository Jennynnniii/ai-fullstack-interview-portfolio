import { NextResponse } from 'next/server';
import { appStore } from '@/lib/core/store';

export async function GET() {
  const db = appStore.read();
  return NextResponse.json({ traces: db.traces.slice(0, 50) });
}

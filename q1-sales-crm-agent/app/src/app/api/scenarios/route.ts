import { NextResponse } from 'next/server';
import { PRESET_SCENARIOS } from '@/lib/core/seed';
import { appStore } from '@/lib/core/store';

export async function GET() {
  const db = appStore.read();
  return NextResponse.json({
    scenarios: PRESET_SCENARIOS,
    provider: process.env.AI_PROVIDER || 'mock',
    opportunities: db.opportunities,
  });
}

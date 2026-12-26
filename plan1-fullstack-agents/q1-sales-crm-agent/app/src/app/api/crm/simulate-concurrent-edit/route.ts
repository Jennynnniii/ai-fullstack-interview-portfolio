import { NextResponse } from 'next/server';
import { z } from 'zod';
import { simulateConcurrentEdit } from '@/lib/core/proposal-service';
import { appStore } from '@/lib/core/store';

const SimEditSchema = z.object({
  opportunityId: z.string().min(1),
  fieldKey: z.string().min(1),
  newValue: z.string().min(1),
  actor: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = SimEditSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '请求参数非法', issues: parsed.error.issues }, { status: 400 });
    }
    const opportunity = simulateConcurrentEdit(parsed.data, { store: appStore });
    return NextResponse.json({ ok: true, opportunity });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 404 });
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { FaultModeSchema, TranscriptSegmentSchema } from '@/lib/core/schema';
import { generateProposal } from '@/lib/core/proposal-service';
import { appStore } from '@/lib/core/store';
import { getProvider } from '@/lib/providers';

const GenerateRequestSchema = z.object({
  opportunityId: z.string().min(1),
  transcript: z.array(TranscriptSegmentSchema).min(1),
  scenarioId: z.string().optional(),
  faultMode: FaultModeSchema.optional(),
  providerOverride: z.enum(['mock', 'openai', 'dify']).optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = GenerateRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: '请求参数非法', issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const provider = getProvider(parsed.data.providerOverride);
    const result = await generateProposal(
      {
        opportunityId: parsed.data.opportunityId,
        transcript: parsed.data.transcript,
        scenarioId: parsed.data.scenarioId,
        faultMode: parsed.data.faultMode,
      },
      { store: appStore, provider },
    );

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.startsWith('OPPORTUNITY_NOT_FOUND') ? 404 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}

import { NextResponse } from 'next/server';
import { z } from 'zod';
import { commitProposal } from '@/lib/core/proposal-service';
import { appStore } from '@/lib/core/store';

const CommitRequestSchema = z.object({
  triggeredBy: z.string().min(1),
  resolutions: z.record(z.string(), z.enum(['keep_live', 'force_overwrite'])).optional(),
  rejectAll: z.boolean().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = CommitRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '请求参数非法', issues: parsed.error.issues }, { status: 400 });
    }

    const result = commitProposal(
      {
        proposalId: id,
        triggeredBy: parsed.data.triggeredBy,
        resolutions: parsed.data.resolutions,
        rejectAll: parsed.data.rejectAll,
      },
      { store: appStore },
    );

    if (!result.ok) {
      return NextResponse.json(result, { status: 409 });
    }

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.startsWith('FORBIDDEN_DIRECT_WRITE')) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.startsWith('PROPOSAL_NOT_FOUND') || message.startsWith('OPPORTUNITY_NOT_FOUND')) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

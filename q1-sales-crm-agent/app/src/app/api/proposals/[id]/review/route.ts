import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ReviewDecisionSchema } from '@/lib/core/schema';
import { reviewProposal } from '@/lib/core/proposal-service';
import { appStore } from '@/lib/core/store';

const ReviewRequestSchema = z.object({
  acceptAllExplicit: z.boolean().optional(),
  updates: z
    .array(
      z.object({
        change_id: z.string().min(1),
        decision: ReviewDecisionSchema,
        edited_value: z.string().optional(),
      }),
    )
    .optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = ReviewRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: '请求参数非法', issues: parsed.error.issues }, { status: 400 });
    }

    const proposal = reviewProposal(
      {
        proposalId: id,
        acceptAllExplicit: parsed.data.acceptAllExplicit,
        updates: parsed.data.updates,
      },
      { store: appStore },
    );

    return NextResponse.json({ proposal });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const status = message.startsWith('PROPOSAL_NOT_FOUND') ? 404 : 409;
    return NextResponse.json({ error: message }, { status });
  }
}

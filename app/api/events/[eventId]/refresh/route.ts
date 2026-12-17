import { NextResponse } from 'next/server';
import { parseUuidParam } from '@/app/api/request-validation';
import { requireAdmin } from '@/lib/auth';
import { refreshEvent } from '@/lib/services/event-drafts';
import { handleRouteError } from '@/lib/utils/handle-error';

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<NextResponse> {
  try {
    await requireAdmin();
    const { eventId } = await context.params;
    const data = await refreshEvent(parseUuidParam(eventId, 'event id'));
    return NextResponse.json({ success: true, data }, {
      status: data.kind === 'draft' ? 201 : 200,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

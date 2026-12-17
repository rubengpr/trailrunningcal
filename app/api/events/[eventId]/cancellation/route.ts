import { NextResponse } from 'next/server';
import { parseUuidParam } from '@/app/api/request-validation';
import { requireAdmin } from '@/lib/auth';
import { cancelEvent } from '@/lib/services/event-drafts';
import { handleRouteError } from '@/lib/utils/handle-error';

export async function POST(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<NextResponse> {
  try {
    await requireAdmin();
    const { eventId } = await context.params;
    await cancelEvent(parseUuidParam(eventId, 'event id'));
    return NextResponse.json({ success: true, data: { status: 'cancelled' } });
  } catch (error) {
    return handleRouteError(error);
  }
}

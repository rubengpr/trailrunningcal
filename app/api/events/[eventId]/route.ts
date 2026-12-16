import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { parseJsonBody, parseUuidParam } from '@/app/api/request-validation';
import { handleRouteError } from '@/lib/utils/handle-error';
import { parseEventPatchInput } from '@/app/api/events/validation';
import { removeAdminEvent, saveAdminEventWithRaces } from '@/lib/services/events';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    await requireAdmin();

    const { eventId } = await context.params;
    const parsedEventId = parseUuidParam(eventId, 'event id');
    const input = parseEventPatchInput(await parseJsonBody(request));
    const insertRaces = input.mode === 'insert-races';
    const key = insertRaces ? request.headers.get('idempotency-key') : null;
    const requestId = key === null ? undefined : parseUuidParam(key, 'idempotency key');
    const data = await saveAdminEventWithRaces(parsedEventId, input, {
      insertRaces,
      requestId,
    });

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  try {
    await requireAdmin();

    const { eventId } = await context.params;
    const parsedEventId = parseUuidParam(eventId, 'event id');
    await removeAdminEvent(parsedEventId);

    return NextResponse.json({ success: true, data: null });
  } catch (error) {
    return handleRouteError(error);
  }
}

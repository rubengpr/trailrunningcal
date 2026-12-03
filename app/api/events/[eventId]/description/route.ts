import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { updateEventDescription } from '@/lib/services/event-description';
import { handleRouteError } from '@/lib/utils/handle-error';
import { ValidationError } from '@/lib/errors';
import { assertRequestBody, parseJsonBody, parseUuidParam } from '@/app/api/request-validation';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ eventId: string }> },
): Promise<NextResponse> {
  try {
    await requireAdmin();

    const { eventId: rawEventId } = await context.params;
    const eventId = parseUuidParam(rawEventId, 'event id');
    const body = await parseJsonBody(request);
    assertRequestBody(body);
    const { description } = body;
    if (description !== null && typeof description !== 'string') {
      throw new ValidationError('Invalid description', 400);
    }

    const data = await updateEventDescription(eventId, description);

    return NextResponse.json({ success: true, data });
  } catch (error) {
    return handleRouteError(error);
  }
}

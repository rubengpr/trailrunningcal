import { FAVORITE_EVENT_BATCH_SIZE } from '@/lib/constants';
import {
  assertRequestBody,
  parseUuidParam,
  ValidationError,
} from '@/app/api/request-validation';

export function parseFavoriteEventIds(body: unknown): string[] {
  assertRequestBody(body);

  if (!Array.isArray(body.eventIds)) {
    throw new ValidationError('Invalid event ids', 400);
  }

  if (body.eventIds.length > FAVORITE_EVENT_BATCH_SIZE) {
    throw new ValidationError('Too many event ids', 400);
  }

  return Array.from(
    new Set(
      body.eventIds.map((eventId) => {
        if (typeof eventId !== 'string') {
          throw new ValidationError('Invalid event id', 400);
        }

        return parseUuidParam(eventId.trim(), 'event id');
      }),
    ),
  );
}

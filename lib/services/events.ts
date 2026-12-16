import { ValidationError } from '@/lib/errors';
import { getEventByIdForAdmin, getEventByIdForOrganizer, toEventDetail } from '@/lib/db/events';
import { deleteEventForAdmin } from '@/lib/db/events';
import {
  revalidateEventMutation,
  revalidatePublicListingPages,
} from '@/lib/cache/revalidation';
import type { TrailEventDetail } from '@/types/event.types';
import { isValidProvince } from '@/lib/geography/provinces';
import {
  insertEvent,
  saveAdminEvent,
  updateOrganizerEvent,
} from '@/lib/db/event-writes';
import type {
  EventRaceWriteInput,
  EventWriteInput,
} from '@/types/event-write.types';

function validateRaces(races: EventRaceWriteInput[]): void {
  if (races.some((race) => !isValidProvince(race.province))) {
    throw new ValidationError('Invalid province', 400);
  }
}

export async function createEventWithRaces(
  input: EventWriteInput,
): Promise<{ id: string }> {
  validateRaces(input.races);
  const id = await insertEvent(input);
  revalidatePublicListingPages('admin-event-create');
  return { id };
}

export async function saveAdminEventWithRaces(
  eventId: string,
  input: EventWriteInput,
  options: { insertRaces: boolean; requestId?: string },
): Promise<TrailEventDetail> {
  validateRaces(input.races);
  const { before, after } = await saveAdminEvent(eventId, input, options);
  const previousDetail = toEventDetail(before);
  const updatedDetail = toEventDetail(after);
  revalidateEventMutation(previousDetail, updatedDetail, 'admin-event-update');
  return updatedDetail;
}

export async function updateOrganizerEventWithRaces(
  eventId: string,
  organizerId: string,
  input: EventWriteInput,
): Promise<TrailEventDetail> {
  validateRaces(input.races);
  const detail = await getEventByIdForOrganizer(
    await updateOrganizerEvent(eventId, organizerId, input),
    organizerId,
  );

  if (!detail) {
    throw new ValidationError('Event not found', 404);
  }

  return detail;
}

export async function removeAdminEvent(eventId: string): Promise<void> {
  const detail = await getEventByIdForAdmin(eventId);
  if (!detail) {
    throw new ValidationError('Event not found', 404);
  }

  await deleteEventForAdmin(eventId);
  revalidateEventMutation(detail, null, 'admin-event-delete');
}

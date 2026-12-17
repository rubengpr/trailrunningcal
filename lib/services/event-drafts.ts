import { OPENROUTER_SCRAPE_MODEL_IDS } from '@/lib/integrations/openrouter/scrape-models';
import type { OpenRouterScrapeModelId } from '@/lib/integrations/openrouter/scrape-models';
import { extractFromMarkdown } from '@/lib/integrations/openrouter/service';
import { processCrawlSiteExtract } from '@/lib/services/event-import';
import { getEventByIdForAdmin, getLatestEventRaceDate, toEventDetail } from '@/lib/db/events';
import {
  acceptEventDraft as acceptDraftInDb,
  completeEventRefresh,
  createEventDraft,
  getPendingDraftById,
  getPendingDraftByEventId,
  rejectEventDraft as rejectDraftInDb,
  updateEventDraftData,
} from '@/lib/db/event-drafts';
import { ValidationError } from '@/lib/errors';
import type { TrailEventDetail } from '@/types/event.types';
import type {
  EventDraft,
  EventDraftData,
  EventRefreshResult,
} from '@/types/event-draft.types';
import { isValidProvince } from '@/lib/geography/provinces';
import { isValidIsoDate } from '@/lib/utils/date';

export const DEFAULT_EVENT_DRAFT_MODEL =
  OPENROUTER_SCRAPE_MODEL_IDS[0];

async function assertNoPendingDraft(eventId: string): Promise<void> {
  const existingDraft = await getPendingDraftByEventId(eventId);

  if (existingDraft) {
    throw new ValidationError('Event already has a pending draft', 409);
  }
}

function validateExtractedDraftData(input: {
  event: EventDraftData['event'] | null;
  races: EventDraftData['races'];
  errorMessage: string | null;
}): EventDraftData {
  if (input.errorMessage) {
    throw new ValidationError(input.errorMessage, 422);
  }

  if (!input.event || input.races.length === 0) {
    throw new ValidationError('No new edition data found', 422);
  }

  return {
    event: input.event,
    races: input.races,
  };
}

async function getRefreshableEvent(eventId: string): Promise<{
  detail: TrailEventDetail;
  websiteUrl: string;
}> {
  await assertNoPendingDraft(eventId);

  const eventDetail = await getEventByIdForAdmin(eventId);

  if (!eventDetail) {
    throw new ValidationError('Event not found', 404);
  }

  if (!eventDetail.event.websiteUrl) {
    throw new ValidationError('Event website URL is required', 400);
  }

  return { detail: eventDetail, websiteUrl: eventDetail.event.websiteUrl };
}

export async function generateEventDraft(eventId: string): Promise<EventDraft> {
  const { websiteUrl } = await getRefreshableEvent(eventId);
  const result = await processCrawlSiteExtract({
    url: websiteUrl,
    model: DEFAULT_EVENT_DRAFT_MODEL,
    skipDuplicateCheck: true,
  });

  return createEventDraft({
    eventId,
    data: validateExtractedDraftData(result),
  });
}

export async function refreshEvent(eventId: string): Promise<EventRefreshResult> {
  const { detail, websiteUrl } = await getRefreshableEvent(eventId);
  const latestRaceDate = await getLatestEventRaceDate(eventId);
  const today = new Date().toISOString().slice(0, 10);
  const { startDate, endDate } = detail.dateRange;
  // The admin detail selects the next published edition, or the latest past one.
  const currentYear = Number(today.slice(0, 4));
  const year = endDate && endDate >= today && startDate
    ? Number(startDate.slice(0, 4))
    : Math.max(currentYear, endDate ? Number(endDate.slice(0, 4)) + 1 : currentYear);

  const result = await processCrawlSiteExtract({
    url: websiteUrl,
    model: DEFAULT_EVENT_DRAFT_MODEL,
    skipDuplicateCheck: true,
    refreshContext: { eventName: detail.event.name, year, latestRaceDate },
  });

  if (!result.cancelled && (!result.event || !result.races.length || result.errorMessage)) {
    throw new ValidationError('No new edition data found', 422);
  }

  return completeEventRefresh({
    eventId,
    expectedUpdatedAt: detail.event.updatedAt,
    draft: result.cancelled ? null : validateExtractedDraftData(result),
  });
}

export async function cancelEvent(eventId: string): Promise<void> {
  const detail = await getEventByIdForAdmin(eventId);
  if (!detail) {
    throw new ValidationError('Event not found', 404);
  }

  await completeEventRefresh({
    eventId,
    expectedUpdatedAt: detail.event.updatedAt,
    draft: null,
  });
}

export async function proposeEventDraft(
  eventId: string,
  data: EventDraftData,
): Promise<EventDraft> {
  await assertNoPendingDraft(eventId);

  const eventDetail = await getEventByIdForAdmin(eventId);

  if (!eventDetail) {
    throw new ValidationError('Event not found', 404);
  }

  if (data.races.length === 0) {
    throw new ValidationError('At least one race is required', 422);
  }

  const today = new Date().toISOString().slice(0, 10);

  if (data.races.some((race) => !race.date || !isValidIsoDate(race.date) || race.date < today)) {
    throw new ValidationError('Race dates must be today or later', 422);
  }

  if (data.races.some((race) => !isValidProvince(race.province))) {
    throw new ValidationError('Invalid province', 422);
  }

  return createEventDraft({ eventId, data });
}

export async function generateEventDraftFromMarkdown(input: {
  eventId: string;
  markdown: string;
  model?: OpenRouterScrapeModelId;
}): Promise<EventDraft> {
  await assertNoPendingDraft(input.eventId);
  const data = await extractEventDraftDataFromMarkdown(input);

  return createEventDraft({ eventId: input.eventId, data });
}

export async function extractEventDraftDataFromMarkdown(input: {
  markdown: string;
  model?: OpenRouterScrapeModelId;
}): Promise<EventDraftData> {
  const result = await extractFromMarkdown(
    input.markdown,
    input.model ?? DEFAULT_EVENT_DRAFT_MODEL,
  );
  return validateExtractedDraftData(result);
}

export async function updateEventDraft(
  draftId: string,
  data: EventDraftData,
): Promise<EventDraft> {
  return updateEventDraftData({ draftId, data });
}

export async function rejectEventDraft(
  draftId: string,
): Promise<EventDraft> {
  return rejectDraftInDb(draftId);
}

export async function acceptEventDraft(
  draftId: string,
): Promise<{
  previousDetail: TrailEventDetail;
  updatedDetail: TrailEventDetail;
}> {
  const draft = await getPendingDraftById(draftId);

  if (!draft) {
    throw new ValidationError('Draft not found', 404);
  }

  if (draft.data.races.some((race) => !isValidProvince(race.province))) {
    throw new ValidationError('Invalid province', 400);
  }

  if (draft.data.races.some((race) => race.date && !isValidIsoDate(race.date))) {
    throw new ValidationError('Invalid race date', 422);
  }

  const { before, after } = await acceptDraftInDb(draftId, draft.updatedAt);
  return {
    previousDetail: toEventDetail(before),
    updatedDetail: toEventDetail(after),
  };
}

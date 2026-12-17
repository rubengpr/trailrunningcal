import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EventImportResult } from '@/types/events-import-api.types';
import type { TrailEventDetail } from '@/types/event.types';
import type {
  EventDraft,
  EventDraftData,
} from '@/types/event-draft.types';
import type {
  TrailEventAgentEvent,
  TrailEventAgentRace,
} from '@/types/trail-event-agent.types';

const mocks = vi.hoisted(() => ({
  processCrawlSiteExtract: vi.fn(),
  extractFromMarkdown: vi.fn(),
  getEventByIdForAdmin: vi.fn(),
  getLatestEventRaceDate: vi.fn(),
  toEventDetail: vi.fn(),
  getPendingDraftByEventId: vi.fn(),
  getPendingDraftById: vi.fn(),
  createEventDraft: vi.fn(),
  completeEventRefresh: vi.fn(),
  updateEventDraftData: vi.fn(),
  rejectEventDraft: vi.fn(),
  acceptEventDraft: vi.fn(),
}));

vi.mock('@/lib/services/event-import', () => ({
  processCrawlSiteExtract: mocks.processCrawlSiteExtract,
}));

vi.mock('@/lib/integrations/openrouter/service', () => ({
  extractFromMarkdown: mocks.extractFromMarkdown,
}));

vi.mock('@/lib/db/events', () => ({
  getEventByIdForAdmin: mocks.getEventByIdForAdmin,
  getLatestEventRaceDate: mocks.getLatestEventRaceDate,
  toEventDetail: mocks.toEventDetail,
}));

vi.mock('@/lib/db/event-drafts', () => ({
  getPendingDraftByEventId: mocks.getPendingDraftByEventId,
  getPendingDraftById: mocks.getPendingDraftById,
  createEventDraft: mocks.createEventDraft,
  completeEventRefresh: mocks.completeEventRefresh,
  updateEventDraftData: mocks.updateEventDraftData,
  rejectEventDraft: mocks.rejectEventDraft,
  acceptEventDraft: mocks.acceptEventDraft,
}));

import {
  acceptEventDraft,
  cancelEvent,
  generateEventDraft,
  generateEventDraftFromMarkdown,
  refreshEvent,
  proposeEventDraft,
  rejectEventDraft,
  updateEventDraft,
} from './event-drafts';

const EVENT_ID = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const DRAFT_ID = '8e40792f-1a1a-4d30-8d15-ec70a12a04d5';

function extractedEvent(
  overrides: Partial<TrailEventAgentEvent> = {},
): TrailEventAgentEvent {
  return {
    name: 'Trail Event',
    description: 'Event description',
    websiteUrl: 'https://example.com/event',
    ...overrides,
  };
}

function extractedRace(
  overrides: Partial<TrailEventAgentRace> = {},
): TrailEventAgentRace {
  return {
    name: 'Trail Event - 21K',
    date: '2027-05-01',
    city: 'Barcelona',
    province: 'Barcelona',
    distanceKm: 21,
    elevationGainM: 900,
    tiers: [],
    ...overrides,
  };
}

function eventDetail(websiteUrl = 'https://example.com/event'): TrailEventDetail {
  return {
    event: {
      id: EVENT_ID,
      name: 'Trail Event',
      slug: 'trail-event',
      websiteUrl,
      facebookUrl: null,
      instagramUrl: null,
      youtubeUrl: null,
      tiktokUrl: null,
      organizerId: null,
      description: null,
      heroImageFilename: null,
      updatedAt: null,
    },
    races: [],
    allRaceCount: 0,
    dateRange: {
      startDate: null,
      endDate: null,
    },
    location: {
      city: null,
      province: null,
      groups: [],
      isMultipleLocations: false,
    },
  };
}

function importResult(
  data: Partial<EventImportResult> = {},
): EventImportResult {
  const event = extractedEvent();
  const races = [extractedRace()];

  return {
    workflow: 'crawlSiteExtract',
    url: 'https://example.com/event',
    event,
    races,
    errorMessage: null,
    markdown: 'markdown',
    rawModelOutput: JSON.stringify({ event, races, errorMessage: null }),
    usage: null,
    pageStats: null,
    scrapeUsage: null,
    fallbackUsed: null,
    steps: [],
    ...data,
  };
}

function draft(data: EventDraftData): EventDraft {
  return {
    id: DRAFT_ID,
    eventId: EVENT_ID,
    status: 'pending',
    data,
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:00:00.000Z',
  };
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('cancelEvent', () => {
  it('marks an event via the shared status mutation without requiring a website', async () => {
    const detail = eventDetail();
    detail.event.websiteUrl = null;
    mocks.getEventByIdForAdmin.mockResolvedValue(detail);

    await cancelEvent(EVENT_ID);

    expect(mocks.completeEventRefresh).toHaveBeenCalledWith({
      eventId: EVENT_ID,
      expectedUpdatedAt: detail.event.updatedAt,
      draft: null,
    });
    expect(mocks.processCrawlSiteExtract).not.toHaveBeenCalled();
  });
});

describe('refreshEvent', () => {
  const snapshot = eventDetail();
  snapshot.event.updatedAt = '2026-12-17T17:00:00Z';
  snapshot.dateRange = { startDate: '2099-05-01', endDate: '2099-05-02' };

  function setUpRefresh(): void {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(snapshot);
    mocks.getLatestEventRaceDate.mockResolvedValue(null);
  }

  it('records an explicit cancellation using the event snapshot', async () => {
    setUpRefresh();
    mocks.processCrawlSiteExtract.mockResolvedValue(importResult({ cancelled: true, races: [] }));
    mocks.completeEventRefresh.mockResolvedValue({ kind: 'cancelled' });

    await expect(refreshEvent(EVENT_ID)).resolves.toEqual({ kind: 'cancelled' });
    expect(mocks.processCrawlSiteExtract).toHaveBeenCalledWith(expect.objectContaining({
      refreshContext: { eventName: 'Trail Event', year: 2099, latestRaceDate: null },
    }));
    expect(mocks.completeEventRefresh).toHaveBeenCalledWith({
      eventId: EVENT_ID,
      expectedUpdatedAt: snapshot.event.updatedAt,
      draft: null,
    });
  });

  it('returns a normal draft for a new edition', async () => {
    setUpRefresh();
    const data = { event: extractedEvent(), races: [extractedRace()] };
    mocks.processCrawlSiteExtract.mockResolvedValue(importResult(data));
    const result = { kind: 'draft', draft: draft(data) };
    mocks.completeEventRefresh.mockResolvedValue(result);

    await expect(refreshEvent(EVENT_ID)).resolves.toEqual(result);
    expect(mocks.completeEventRefresh).toHaveBeenCalledWith({
      eventId: EVENT_ID,
      expectedUpdatedAt: snapshot.event.updatedAt,
      draft: data,
    });
  });

  it('creates a draft for an already held edition newer than the stored one', async () => {
    setUpRefresh();
    const latestRaceDate = '2025-11-09';
    mocks.getEventByIdForAdmin.mockResolvedValue({
      ...snapshot,
      dateRange: { startDate: latestRaceDate, endDate: latestRaceDate },
    });
    mocks.getLatestEventRaceDate.mockResolvedValue(latestRaceDate);
    const data = { event: extractedEvent(), races: [extractedRace({ date: '2026-11-08' })] };
    mocks.processCrawlSiteExtract.mockResolvedValue(importResult(data));
    const result = { kind: 'draft', draft: draft(data) };
    mocks.completeEventRefresh.mockResolvedValue(result);

    await expect(refreshEvent(EVENT_ID)).resolves.toEqual(result);
    expect(mocks.getLatestEventRaceDate).toHaveBeenCalledWith(EVENT_ID);
    expect(mocks.processCrawlSiteExtract).toHaveBeenCalledWith(expect.objectContaining({
      refreshContext: expect.objectContaining({ latestRaceDate }),
    }));
    expect(mocks.completeEventRefresh).toHaveBeenCalledWith(expect.objectContaining({ draft: data }));
  });

  it.each(['An old edition was cancelled', 'No new edition was announced'])(
    'does not persist an inconclusive result (%s)',
    async (errorMessage) => {
      setUpRefresh();
      mocks.processCrawlSiteExtract.mockResolvedValue(importResult({
        cancelled: false,
        races: [],
        errorMessage,
      }));

      await expect(refreshEvent(EVENT_ID)).rejects.toMatchObject({ status: 422 });
      expect(mocks.completeEventRefresh).not.toHaveBeenCalled();
    },
  );

  it('leaves the event alone on a provider failure', async () => {
    setUpRefresh();
    mocks.processCrawlSiteExtract.mockRejectedValue(new Error('Provider failed'));

    await expect(refreshEvent(EVENT_ID)).rejects.toThrow('Provider failed');
    expect(mocks.completeEventRefresh).not.toHaveBeenCalled();
  });
});

describe('generateEventDraft', () => {
  it('persists successful extraction as a pending draft', async () => {
    const result = importResult({
      races: [
        extractedRace({
          tiers: [{ priceEur: 25, endsAt: null }],
        }),
      ],
    });
    const createdDraft = draft({
      event: result.event!,
      races: result.races,
    });
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(eventDetail());
    mocks.processCrawlSiteExtract.mockResolvedValue(result);
    mocks.createEventDraft.mockResolvedValue(createdDraft);

    await expect(generateEventDraft(EVENT_ID)).resolves.toEqual(
      createdDraft,
    );

    expect(mocks.processCrawlSiteExtract).toHaveBeenCalledWith(
      expect.objectContaining({
        url: 'https://example.com/event',
        skipDuplicateCheck: true,
      }),
    );
    expect(mocks.createEventDraft).toHaveBeenCalledWith({
      eventId: EVENT_ID,
      data: {
        event: result.event,
        races: result.races,
      },
    });
  });

  it('does not run extraction when a pending draft exists', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(
      draft({ event: extractedEvent(), races: [extractedRace()] }),
    );

    await expect(generateEventDraft(EVENT_ID)).rejects.toMatchObject({
      status: 409,
    });

    expect(mocks.processCrawlSiteExtract).not.toHaveBeenCalled();
    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });

  it('does not persist extraction error messages', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(eventDetail());
    mocks.processCrawlSiteExtract.mockResolvedValue(
      importResult({
        event: null,
        races: [],
        errorMessage: 'La edición está cancelada.',
      }),
    );

    await expect(generateEventDraft(EVENT_ID)).rejects.toMatchObject({
      status: 422,
    });

    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });

  it('does not persist empty extraction results', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(eventDetail());
    mocks.processCrawlSiteExtract.mockResolvedValue(
      importResult({
        event: null,
        races: [],
      }),
    );

    await expect(generateEventDraft(EVENT_ID)).rejects.toMatchObject({
      status: 422,
    });

    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });

  it('rejects an unknown event before extraction', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(null);

    await expect(generateEventDraft(EVENT_ID)).rejects.toMatchObject({
      status: 404,
    });

    expect(mocks.processCrawlSiteExtract).not.toHaveBeenCalled();
  });

  it('requires an event website before extraction', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(eventDetail(''));

    await expect(generateEventDraft(EVENT_ID)).rejects.toMatchObject({
      status: 400,
    });

    expect(mocks.processCrawlSiteExtract).not.toHaveBeenCalled();
  });
});

describe('generateEventDraftFromMarkdown', () => {
  it('persists successful markdown extraction as a pending draft', async () => {
    const event = extractedEvent();
    const races = [extractedRace()];
    const createdDraft = draft({ event, races });
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.extractFromMarkdown.mockResolvedValue({
      event,
      races,
      errorMessage: null,
      rawModelOutput: JSON.stringify({ event, races, errorMessage: null }),
      usage: null,
    });
    mocks.createEventDraft.mockResolvedValue(createdDraft);

    await expect(
      generateEventDraftFromMarkdown({
        eventId: EVENT_ID,
        markdown: 'Markdown content. '.repeat(100),
      }),
    ).resolves.toEqual(createdDraft);

    expect(mocks.processCrawlSiteExtract).not.toHaveBeenCalled();
    expect(mocks.extractFromMarkdown).toHaveBeenCalledWith(
      'Markdown content. '.repeat(100),
      expect.any(String),
    );
    expect(mocks.createEventDraft).toHaveBeenCalledWith({
      eventId: EVENT_ID,
      data: { event, races },
    });
  });

  it('does not extract markdown when a pending draft exists', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(
      draft({ event: extractedEvent(), races: [extractedRace()] }),
    );

    await expect(
      generateEventDraftFromMarkdown({
        eventId: EVENT_ID,
        markdown: 'Markdown content. '.repeat(100),
      }),
    ).rejects.toMatchObject({ status: 409 });

    expect(mocks.extractFromMarkdown).not.toHaveBeenCalled();
    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });

  it('does not persist markdown extraction error messages', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.extractFromMarkdown.mockResolvedValue({
      event: null,
      races: [],
      errorMessage: 'No hay nueva edición publicada.',
      rawModelOutput: JSON.stringify({
        event: null,
        races: [],
        errorMessage: 'No hay nueva edición publicada.',
      }),
      usage: null,
    });

    await expect(
      generateEventDraftFromMarkdown({
        eventId: EVENT_ID,
        markdown: 'Markdown content. '.repeat(100),
      }),
    ).rejects.toMatchObject({ status: 422 });

    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });

  it('does not persist empty markdown extraction results', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.extractFromMarkdown.mockResolvedValue({
      event: null,
      races: [],
      errorMessage: null,
      rawModelOutput: JSON.stringify({
        event: null,
        races: [],
        errorMessage: null,
      }),
      usage: null,
    });

    await expect(
      generateEventDraftFromMarkdown({
        eventId: EVENT_ID,
        markdown: 'Markdown content. '.repeat(100),
      }),
    ).rejects.toMatchObject({ status: 422 });

    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });
});

describe('proposeEventDraft', () => {
  const proposal = (date: string | null, province = 'Barcelona'): EventDraftData => ({
    event: { name: 'Trail Event', description: null, websiteUrl: 'https://example.com/event' },
    races: [
      { name: 'Trail Event - 21K', date, city: 'Barcelona', province, distanceKm: 21, elevationGainM: 900, tiers: [] },
    ],
  });

  it('persists a valid proposal as a pending draft', async () => {
    const data = proposal('2999-01-10');
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(eventDetail());
    mocks.createEventDraft.mockResolvedValue(draft(data));

    await expect(proposeEventDraft(EVENT_ID, data)).resolves.toEqual(draft(data));
    expect(mocks.createEventDraft).toHaveBeenCalledWith({ eventId: EVENT_ID, data });
  });

  it('rejects when the event already has a pending draft', async () => {
    mocks.getPendingDraftByEventId.mockResolvedValue(draft(proposal('2999-01-10')));

    await expect(proposeEventDraft(EVENT_ID, proposal('2999-01-10'))).rejects.toMatchObject({ status: 409 });
    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });

  it.each([
    ['a past date', proposal('2020-01-01')],
    ['a missing date', proposal(null)],
    ['an invalid province', proposal('2999-01-10', 'Atlantis')],
  ])('rejects %s', async (_label, data) => {
    mocks.getPendingDraftByEventId.mockResolvedValue(null);
    mocks.getEventByIdForAdmin.mockResolvedValue(eventDetail());

    await expect(proposeEventDraft(EVENT_ID, data)).rejects.toMatchObject({ status: 422 });
    expect(mocks.createEventDraft).not.toHaveBeenCalled();
  });
});

describe('updateEventDraft', () => {
  it('updates and returns the pending draft', async () => {
    const data = { event: extractedEvent(), races: [extractedRace()] };
    const updatedDraft = draft(data);
    mocks.updateEventDraftData.mockResolvedValue(updatedDraft);

    await expect(updateEventDraft(DRAFT_ID, data)).resolves.toEqual(
      updatedDraft,
    );
    expect(mocks.updateEventDraftData).toHaveBeenCalledWith({
      draftId: DRAFT_ID,
      data,
    });
  });
});

describe('rejectEventDraft', () => {
  it('rejects and returns the draft', async () => {
    const rejectedDraft = {
      ...draft({ event: extractedEvent(), races: [extractedRace()] }),
      status: 'rejected' as const,
    };
    mocks.rejectEventDraft.mockResolvedValue(rejectedDraft);

    await expect(rejectEventDraft(DRAFT_ID)).resolves.toEqual(rejectedDraft);
    expect(mocks.rejectEventDraft).toHaveBeenCalledWith(DRAFT_ID);
  });
});

describe('acceptEventDraft', () => {
  it('accepts a pending draft and returns before and after details', async () => {
    const pendingDraft = draft({
      event: extractedEvent(),
      races: [extractedRace()],
    });
    const previousDetail = eventDetail();
    const updatedDetail: TrailEventDetail = {
      ...eventDetail(),
      races: [
        {
          id: '4d2d9537-f76b-4b20-8ce8-cf88dd190bd2',
          name: 'Trail Event - 21K',
          date: '2027-05-01',
          city: 'Barcelona',
          province: 'Barcelona',
          distanceKm: 21,
          elevationGainM: 900,
          resultsUrl: null,
          tiers: [],
        },
      ],
      allRaceCount: 1,
    };
    mocks.getPendingDraftById.mockResolvedValue(pendingDraft);
    mocks.toEventDetail
      .mockReturnValueOnce(previousDetail)
      .mockReturnValueOnce(updatedDetail);
    mocks.acceptEventDraft.mockResolvedValue({ before: 'before', after: 'after' });

    await expect(acceptEventDraft(DRAFT_ID)).resolves.toEqual({
      previousDetail,
      updatedDetail,
    });
    expect(mocks.acceptEventDraft).toHaveBeenCalledWith(DRAFT_ID, pendingDraft.updatedAt);
    expect(mocks.getEventByIdForAdmin).not.toHaveBeenCalled();
  });

  it('rejects a missing pending draft before changing the database', async () => {
    mocks.getPendingDraftById.mockResolvedValue(null);

    await expect(acceptEventDraft(DRAFT_ID)).rejects.toMatchObject({
      status: 404,
    });

    expect(mocks.acceptEventDraft).not.toHaveBeenCalled();
    expect(mocks.getEventByIdForAdmin).not.toHaveBeenCalled();
  });

  it('rejects an invalid province stored in a pending draft', async () => {
    mocks.getPendingDraftById.mockResolvedValue(draft({
      event: extractedEvent(),
      races: [extractedRace({ province: 'Gerona' })],
    }));

    await expect(acceptEventDraft(DRAFT_ID)).rejects.toMatchObject({
      message: 'Invalid province',
      status: 400,
    });

    expect(mocks.acceptEventDraft).not.toHaveBeenCalled();
    expect(mocks.getEventByIdForAdmin).not.toHaveBeenCalled();
  });

  it.each(['not-a-date', '2027-02-29'])('rejects a stored invalid date %s before acceptance', async (date) => {
    mocks.getPendingDraftById.mockResolvedValue(draft({
      event: extractedEvent(),
      races: [extractedRace({ date })],
    }));

    await expect(acceptEventDraft(DRAFT_ID)).rejects.toMatchObject({
      message: 'Invalid race date',
      status: 422,
    });
    expect(mocks.acceptEventDraft).not.toHaveBeenCalled();
  });

});

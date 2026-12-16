import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  createAdminClient: vi.fn(),
  createClient: vi.fn(),
  getEventByIdForAdmin: vi.fn(),
  getEventByIdForOrganizer: vi.fn(),
  toEventDetail: vi.fn(),
  deleteEventForAdmin: vi.fn(),
  revalidateEventMutation: vi.fn(),
  revalidatePublicListingPages: vi.fn(),
}));

vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: mocks.createAdminClient,
  createClient: mocks.createClient,
}));
vi.mock('@/lib/db/events', () => ({
  getEventByIdForAdmin: mocks.getEventByIdForAdmin,
  getEventByIdForOrganizer: mocks.getEventByIdForOrganizer,
  toEventDetail: mocks.toEventDetail,
  deleteEventForAdmin: mocks.deleteEventForAdmin,
}));
vi.mock('@/lib/cache/revalidation', () => ({
  revalidateEventMutation: mocks.revalidateEventMutation,
  revalidatePublicListingPages: mocks.revalidatePublicListingPages,
}));

import {
  createEventWithRaces,
  removeAdminEvent,
  saveAdminEventWithRaces,
  updateOrganizerEventWithRaces,
} from './events';

const EVENT_ID = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const ORGANIZER_ID = 'organizer-1';
const input = {
  event: {
    name: 'Trail Event',
    description: null,
    websiteUrl: 'https://example.com',
  },
  races: [{
    name: '21K',
    date: '2027-05-30',
    city: 'Barcelona',
    province: 'Barcelona',
    distanceKm: 21,
    elevationGainM: 900,
    tiers: [
      {
        priceEur: 35,
        endsAt: '2026-12-31',
      },
      { priceEur: 40, endsAt: '2027-03-31' },
    ],
  }],
};

const expectedRacePayload = {
  name: '21K',
  date: '2027-05-30',
  city: 'Barcelona',
  province: 'Barcelona',
  distance_km: 21,
  elevation_gain_m: 900,
  tiers: [
    {
      price_eur: 35,
      ends_at: '2026-12-31',
    },
    { price_eur: 40, ends_at: '2027-03-31' },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  const client = { rpc: mocks.rpc };
  mocks.createAdminClient.mockReturnValue(client);
  mocks.createClient.mockResolvedValue(client);
  mocks.rpc.mockResolvedValue({ data: EVENT_ID, error: null });
});

describe('event services race tiers', () => {
  it('includes tiers when creating an event with races', async () => {
    await expect(createEventWithRaces(input)).resolves.toEqual({ id: EVENT_ID });

    expect(mocks.rpc).toHaveBeenCalledWith('create_event_with_results', {
      p_event: {
        name: 'Trail Event',
        description: null,
        website_url: 'https://example.com',
      },
      p_races: [expectedRacePayload],
    });
  });

  it('invalidates public listings only after the event is persisted', async () => {
    mocks.rpc.mockImplementation(async () => {
      expect(mocks.revalidatePublicListingPages).not.toHaveBeenCalled();
      return { data: EVENT_ID, error: null };
    });

    await createEventWithRaces(input);

    expect(mocks.revalidatePublicListingPages).toHaveBeenCalledExactlyOnceWith(
      'admin-event-create',
    );
  });

  it('does not invalidate listings when creating the event fails', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'Database unavailable' } });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(createEventWithRaces(input)).rejects.toThrow('Failed to create event');

    expect(mocks.revalidatePublicListingPages).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('persists results for a new edition and invalidates using the transaction result', async () => {
    const inputWithResults = {
      ...input,
      races: [{
        ...input.races[0],
        resultsUrl: 'https://results.example.com/21k',
      }],
    };
    const previous = { event: { id: EVENT_ID }, races: [] };
    const updated = { event: { id: EVENT_ID }, races: [{ id: 'new-race' }] };
    mocks.rpc.mockResolvedValue({ data: { before: 'before', after: 'after' }, error: null });
    mocks.toEventDetail.mockReturnValueOnce(previous).mockReturnValueOnce(updated);
    const requestId = 'c0d8c8d6-764e-4cb0-891b-8964c10a5741';

    await expect(saveAdminEventWithRaces(EVENT_ID, inputWithResults, {
      insertRaces: true,
      requestId,
    })).resolves.toBe(updated);

    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith(
      'save_admin_event',
      expect.objectContaining({
        p_event_id: EVENT_ID,
        p_insert_races: true,
        p_request_id: requestId,
        p_races: [{
          ...expectedRacePayload,
          results_url: 'https://results.example.com/21k',
        }],
      }),
    );
    expect(mocks.getEventByIdForAdmin).not.toHaveBeenCalled();
    expect(mocks.revalidateEventMutation).toHaveBeenCalledWith(
      previous, updated, 'admin-event-update',
    );
  });

  it('includes tiers and results when an admin updates an event', async () => {
    const detail = { event: { id: EVENT_ID }, races: [] };
    mocks.rpc.mockResolvedValue({ data: { before: 'before', after: 'after' }, error: null });
    mocks.toEventDetail.mockReturnValue(detail);

    await expect(
      saveAdminEventWithRaces(EVENT_ID, {
        ...input,
        races: [{
          ...input.races[0],
          id: 'race-1',
          resultsUrl: 'https://results.example.com/21k',
        }],
      }, { insertRaces: false }),
    ).resolves.toBe(detail);

    expect(mocks.rpc).toHaveBeenCalledWith('save_admin_event', {
      p_event_id: EVENT_ID,
      p_insert_races: false,
      p_event: {
        name: 'Trail Event',
        description: null,
        website_url: 'https://example.com',
      },
      p_races: [{
        ...expectedRacePayload,
        id: 'race-1',
        results_url: 'https://results.example.com/21k',
      }],
    });
  });

  it('includes results when an organizer updates an owned event', async () => {
    const detail = { event: { id: EVENT_ID }, races: [] };
    mocks.getEventByIdForOrganizer.mockResolvedValue(detail);

    await expect(
      updateOrganizerEventWithRaces(EVENT_ID, ORGANIZER_ID, {
        ...input,
        races: [{
          ...input.races[0],
          id: 'race-1',
          resultsUrl: 'https://results.example.com/21k',
        }],
      }),
    ).resolves.toBe(detail);

    expect(mocks.rpc).toHaveBeenCalledWith(
      'update_organizer_event_with_results',
      {
        p_event_id: EVENT_ID,
        p_organizer_id: ORGANIZER_ID,
        p_event: {
          name: 'Trail Event',
          description: null,
          website_url: 'https://example.com',
        },
        p_races: [{
          ...expectedRacePayload,
          id: 'race-1',
          results_url: 'https://results.example.com/21k',
        }],
      },
    );
  });

  it('omits results so older clients preserve the stored value', async () => {
    mocks.rpc.mockResolvedValue({ data: { before: 'before', after: 'after' }, error: null });
    await saveAdminEventWithRaces(EVENT_ID, input, { insertRaces: false });

    expect(mocks.rpc).toHaveBeenCalledWith('save_admin_event',
      expect.objectContaining({ p_races: [expectedRacePayload] }),
    );
    expect(expectedRacePayload).not.toHaveProperty('results_url');
  });

  it('rejects a non-canonical province before any database write', async () => {
    await expect(createEventWithRaces({
      ...input,
      races: [{ ...input.races[0], province: 'Gerona' }],
    })).rejects.toMatchObject({
      message: 'Invalid province',
      status: 400,
    });

    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('revalidates a deleted event through the mutation planner', async () => {
    const detail = { event: { id: EVENT_ID }, races: [] };
    mocks.getEventByIdForAdmin.mockResolvedValue(detail);

    await removeAdminEvent(EVENT_ID);

    expect(mocks.deleteEventForAdmin).toHaveBeenCalledWith(EVENT_ID);
    expect(mocks.revalidateEventMutation).toHaveBeenCalledWith(
      detail,
      null,
      'admin-event-delete',
    );
  });
});

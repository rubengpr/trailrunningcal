import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  in: vi.fn(),
  eq: vi.fn(),
  getPendingDraftsByEventIds: vi.fn(),
  getTrackedRaceIdsByEventIds: vi.fn(),
}));

vi.mock('react', () => ({ cache: <T>(callback: T): T => callback }));
vi.mock('@/lib/supabase/server', () => ({
  createAdminClient: () => ({
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({ in: (...args: unknown[]) => {
        mocks.in(...args);
        return { eq: mocks.eq };
      } }),
    }),
  }),
  createClient: vi.fn(),
  createStaticClient: vi.fn(),
}));
vi.mock('@/lib/db/event-drafts', () => ({
  getPendingDraftsByEventIds: mocks.getPendingDraftsByEventIds,
}));
vi.mock('@/lib/db/race-tracks', () => ({
  getTrackedRaceIdsByEventIds: mocks.getTrackedRaceIdsByEventIds,
}));

import {
  getAdminEventsPage,
  getEventDescriptionCandidatesPage,
} from '@/lib/db/events';

const FIRST_ID = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const SECOND_ID = '94e16324-c0cd-4f29-a43b-d09830c874a2';

function eventRow(id: string, name: string) {
  return {
    id,
    name,
    slug: name.toLowerCase().replaceAll(' ', '-'),
    website_url: null,
    organizer_id: null,
    description: null,
    hero_image_filename: null,
    updated_at: null,
    races: [],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe('getAdminEventsPage', () => {
  it('loads only the selected IDs and restores database ordering', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ event_ids: [SECOND_ID, FIRST_ID], total_count: '125' }],
      error: null,
    });
    mocks.eq.mockResolvedValue({
      data: [eventRow(FIRST_ID, 'First'), eventRow(SECOND_ID, 'Second')],
      error: null,
    });
    mocks.getPendingDraftsByEventIds.mockResolvedValue([]);
    mocks.getTrackedRaceIdsByEventIds.mockResolvedValue(
      new Map([[FIRST_ID, ['race-1']]]),
    );

    const result = await getAdminEventsPage({
      page: 2,
      status: 'cancelled',
      pendingOnly: true,
      search: 'trail',
      regions: ['catalonia'],
      provinces: ['Girona'],
      sortColumn: 'name',
      sortDirection: 'desc',
    });

    expect(mocks.rpc).toHaveBeenCalledWith('get_admin_events_page', {
      p_limit: 50,
      p_offset: 50,
      p_pending_only: true,
      p_status: 'cancelled',
      p_search: 'trail',
      p_province: null,
      p_provinces: ['Girona'],
      p_sort_column: 'name',
      p_sort_direction: 'desc',
    });
    expect(mocks.in).toHaveBeenCalledWith('id', [SECOND_ID, FIRST_ID]);
    expect(mocks.eq).toHaveBeenCalledWith('status', 'cancelled');
    expect(result.events[0].status).toBe('cancelled');
    expect(mocks.getPendingDraftsByEventIds).toHaveBeenCalledWith([
      SECOND_ID,
      FIRST_ID,
    ]);
    expect(result.events.map(({ event }) => event.id)).toEqual([
      SECOND_ID,
      FIRST_ID,
    ]);
    expect(result.events[0].trackedRaceIds).toEqual([]);
    expect(result.events[1].trackedRaceIds).toEqual(['race-1']);
    expect(result.totalPages).toBe(3);
  });

  it('does not request details for an empty page', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ event_ids: [], total_count: 0 }],
      error: null,
    });

    const result = await getAdminEventsPage({
      page: 1,
      search: 'missing',
      provinces: [],
      sortColumn: 'dates',
      sortDirection: 'asc',
    });

    expect(result.events).toEqual([]);
    expect(result.totalPages).toBe(0);
    expect(mocks.in).not.toHaveBeenCalled();
    expect(mocks.getPendingDraftsByEventIds).not.toHaveBeenCalled();
    expect(mocks.getTrackedRaceIdsByEventIds).not.toHaveBeenCalled();
  });

  it('surfaces database failures', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: 'failed' } });

    await expect(getAdminEventsPage({
      page: 1,
      search: '',
      provinces: [],
      sortColumn: 'dates',
      sortDirection: 'asc',
    })).rejects.toThrow('Failed to fetch admin event page');
  });
});

describe('getEventDescriptionCandidatesPage', () => {
  it('returns a bounded page without loading race details', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{
        candidates: [{
          id: FIRST_ID,
          name: 'First',
          slug: 'first',
          website_url: 'https://example.com',
          description: 'Description',
          updated_at: '2026-09-14T12:00:00.000Z',
          race_count: 3,
        }],
        total_count: '51',
      }],
      error: null,
    });

    await expect(getEventDescriptionCandidatesPage(2)).resolves.toEqual({
      events: [{
        id: FIRST_ID,
        name: 'First',
        slug: 'first',
        websiteUrl: 'https://example.com',
        description: 'Description',
        updatedAt: '2026-09-14T12:00:00.000Z',
        raceCount: 3,
      }],
      page: 2,
      pageSize: 50,
      total: 51,
      totalPages: 2,
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      'get_event_description_candidates_page',
      { p_limit: 50, p_offset: 50 },
    );
    expect(mocks.in).not.toHaveBeenCalled();
  });

  it('rejects malformed totals from the database', async () => {
    mocks.rpc.mockResolvedValue({
      data: [{ candidates: [], total_count: 'invalid' }],
      error: null,
    });

    await expect(getEventDescriptionCandidatesPage(1)).rejects.toThrow(
      'Failed to fetch event description candidates',
    );
  });
});

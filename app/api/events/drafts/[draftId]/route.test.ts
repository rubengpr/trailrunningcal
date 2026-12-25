import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AuthError, ForbiddenError } from '@/lib/errors';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  acceptEventDraft: vi.fn(),
  rejectEventDraft: vi.fn(),
  updateEventDraft: vi.fn(),
  revalidateEventMutation: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/services/event-drafts', () => ({
  acceptEventDraft: mocks.acceptEventDraft,
  rejectEventDraft: mocks.rejectEventDraft,
  updateEventDraft: mocks.updateEventDraft,
}));
vi.mock('@/lib/cache/revalidation', () => ({
  revalidateEventMutation: mocks.revalidateEventMutation,
}));

import { PATCH } from './route';

const DRAFT_ID = '8e40792f-1a1a-4d30-8d15-ec70a12a04d5';
const EVENT_ID = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const draftData = {
  event: {
    name: 'Trail Event',
    description: 'Event description',
    websiteUrl: 'https://example.com/event',
  },
  races: [
    {
      name: 'Trail Event - 21K',
      date: '2027-05-01',
      city: 'Barcelona',
      province: 'Barcelona',
      distanceKm: 21,
      elevationGainM: 900,
      tiers: [],
    },
  ],
};
const pendingDraft = {
  id: DRAFT_ID,
  eventId: EVENT_ID,
  status: 'pending' as const,
  data: draftData,
  createdAt: '2026-06-19T00:00:00.000Z',
  updatedAt: '2026-06-19T00:00:00.000Z',
};
const eventDetail = {
  event: {
    id: EVENT_ID,
    name: 'Trail Event',
    slug: 'trail-event',
    websiteUrl: 'https://example.com/event',
    organizerId: null,
    description: 'Event description',
    heroImageFilename: null,
    updatedAt: null,
  },
  races: [],
  allRaceCount: 0,
  dateRange: { startDate: null, endDate: null },
  location: {
    city: null,
    province: null,
    groups: [],
    isMultipleLocations: false,
  },
};

function request(body: unknown): Request {
  return new Request(`http://localhost/api/events/drafts/${DRAFT_ID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const context = { params: Promise.resolve({ draftId: DRAFT_ID }) };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AGENT_API_TOKEN', 'test-agent-token');
  vi.stubEnv('AGENT_API_PERMISSIONS', 'read,propose');
  mocks.requireAdmin.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

const agentRequest = (body: unknown) =>
  new Request('http://localhost', {
    method: 'PATCH',
    headers: {
      authorization: 'Bearer test-agent-token',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });

describe('PATCH /api/events/drafts/[draftId]', () => {
  it('requires an admin before dispatching an action', async () => {
    mocks.requireAdmin.mockRejectedValue(new AuthError());

    const response = await PATCH(request({ action: 'reject' }), context);

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'Unauthorized' });
    expect(mocks.rejectEventDraft).not.toHaveBeenCalled();
  });

  it('rejects a non-admin before dispatching an action', async () => {
    mocks.requireAdmin.mockRejectedValue(new ForbiddenError());

    const response = await PATCH(request({ action: 'reject' }), context);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: 'Forbidden' });
    expect(mocks.rejectEventDraft).not.toHaveBeenCalled();
  });

  it('dispatches update with validated draft data', async () => {
    mocks.updateEventDraft.mockResolvedValue(pendingDraft);

    const response = await PATCH(
      request({ action: 'update', data: draftData }),
      context,
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: pendingDraft,
    });
    expect(mocks.updateEventDraft).toHaveBeenCalledWith(DRAFT_ID, draftData);
  });

  it.each([null, 'free', { priceEur: 30 }])('rejects malformed tiers %j before updating', async (tiers) => {
    const data = { ...draftData, races: [{ ...draftData.races[0], tiers }] };
    const response = await PATCH(request({ action: 'update', data }), context);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'Invalid tiers' });
    expect(mocks.updateEventDraft).not.toHaveBeenCalled();
  });

  it('dispatches reject', async () => {
    const rejectedDraft = { ...pendingDraft, status: 'rejected' as const };
    mocks.rejectEventDraft.mockResolvedValue(rejectedDraft);

    const response = await PATCH(request({ action: 'reject' }), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: rejectedDraft,
    });
    expect(mocks.rejectEventDraft).toHaveBeenCalledWith(DRAFT_ID);
  });

  it('dispatches accept and revalidates affected event pages', async () => {
    const updatedDetail = {
      ...eventDetail,
      races: [
        {
          id: '4d2d9537-f76b-4b20-8ce8-cf88dd190bd2',
          name: 'Trail Event - 21K',
          date: '2027-05-01',
          city: 'Barcelona',
          province: 'Barcelona',
          distanceKm: 21,
          elevationGainM: 900,
        },
      ],
      allRaceCount: 1,
    };
    mocks.acceptEventDraft.mockResolvedValue({
      previousDetail: eventDetail,
      updatedDetail,
    });

    const response = await PATCH(request({ action: 'accept' }), context);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      data: updatedDetail,
    });
    expect(mocks.acceptEventDraft).toHaveBeenCalledWith(DRAFT_ID);
    expect(mocks.revalidateEventMutation).toHaveBeenCalledWith(
      eventDetail,
      updatedDetail,
      'event-draft-accept',
    );
  });

  it('lets an agent with propose permission update a draft', async () => {
    mocks.updateEventDraft.mockResolvedValue(pendingDraft);

    const response = await PATCH(
      agentRequest({ action: 'update', data: draftData }),
      context,
    );

    expect(response.status).toBe(200);
    expect(mocks.requireAdmin).not.toHaveBeenCalled();
  });

  it.each([
    ['accept', 'publish'],
    ['reject', 'reject'],
  ])('requires the %s action permission for agents', async (action) => {
    const response = await PATCH(agentRequest({ action }), context);

    expect(response.status).toBe(403);
    expect(mocks.acceptEventDraft).not.toHaveBeenCalled();
    expect(mocks.rejectEventDraft).not.toHaveBeenCalled();
  });

  it('lets an agent accept only with publish permission', async () => {
    vi.stubEnv('AGENT_API_PERMISSIONS', 'propose,publish');
    mocks.acceptEventDraft.mockResolvedValue({
      previousDetail: eventDetail,
      updatedDetail: eventDetail,
    });

    const response = await PATCH(agentRequest({ action: 'accept' }), context);

    expect(response.status).toBe(200);
    expect(mocks.acceptEventDraft).toHaveBeenCalledWith(DRAFT_ID);
  });
});

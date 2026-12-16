import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  saveAdminEventWithRaces: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/services/events', () => ({
  saveAdminEventWithRaces: mocks.saveAdminEventWithRaces,
}));

import { PATCH } from './route';

const eventId = '95e80582-48df-44c1-8c2f-54401d3cc24f';
const requestId = 'cb7d69ab-6450-4264-a61e-98b14f4b99e8';

const input = {
  mode: 'insert-races',
  event: { name: 'Trail Event', websiteUrl: null, description: null },
  races: [{
    name: '10K',
    date: '2027-05-01',
    city: 'Barcelona',
    province: 'Barcelona',
    distanceKm: 10,
    elevationGainM: 500,
    tiers: [],
  }],
};

function patch(key?: string) {
  return PATCH(new Request(`https://example.com/api/events/${eventId}`, {
    method: 'PATCH',
    headers: key ? { 'Idempotency-Key': key } : {},
    body: JSON.stringify(input),
  }), { params: Promise.resolve({ eventId }) });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.requireAdmin.mockResolvedValue(undefined);
});

describe('admin event edition', () => {
  it('passes the retry key to the service and preserves the response envelope', async () => {
    const detail = { event: { id: eventId }, races: [] };
    mocks.saveAdminEventWithRaces.mockResolvedValue(detail);
    const response = await patch(requestId);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: detail });
    expect(mocks.saveAdminEventWithRaces).toHaveBeenCalledWith(
      eventId, expect.objectContaining({ mode: 'insert-races' }),
      { insertRaces: true, requestId },
    );
  });

  it('allows existing callers to submit without a retry key', async () => {
    mocks.saveAdminEventWithRaces.mockResolvedValue({});
    expect((await patch()).status).toBe(200);
    expect(mocks.saveAdminEventWithRaces).toHaveBeenCalledWith(
      eventId, expect.anything(), { insertRaces: true, requestId: undefined },
    );
  });

  it('rejects a malformed key before writing', async () => {
    expect((await patch('invalid-key')).status).toBe(400);
    expect(mocks.saveAdminEventWithRaces).not.toHaveBeenCalled();
  });
});

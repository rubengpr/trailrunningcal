import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  updateEventDescription: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/services/event-description', () => ({
  updateEventDescription: mocks.updateEventDescription,
}));

import { PATCH } from './route';

const eventId = '5cd34b8e-8803-4b2d-bbae-8c7ba2a0a9ba';
const context = { params: Promise.resolve({ eventId }) };

function request(body: unknown): NextRequest {
  return new NextRequest('https://example.com/api/events/description', {
    method: 'PATCH',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.updateEventDescription.mockResolvedValue({ id: eventId, description: null });
});

describe('PATCH event description', () => {
  it.each([
    { body: {} },
    { body: [], error: 'Invalid request body' },
    { body: { description: 123 } },
  ])('rejects invalid input $body before updating the event', async ({ body, error = 'Invalid description' }) => {
    const response = await PATCH(request(body), context);

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error });
    expect(mocks.updateEventDescription).not.toHaveBeenCalled();
  });

  it('accepts an explicit null to clear a description', async () => {
    const response = await PATCH(request({ description: null }), context);

    expect(response.status).toBe(200);
    expect(mocks.updateEventDescription).toHaveBeenCalledWith(eventId, null);
  });
});

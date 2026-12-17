import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForbiddenError, ValidationError } from '@/lib/errors';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), cancelEvent: vi.fn() }));

vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/services/event-drafts', () => ({ cancelEvent: mocks.cancelEvent }));

const eventId = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const request = new Request(`https://example.com/api/events/${eventId}/cancellation`, { method: 'POST' });
const context = { params: Promise.resolve({ eventId }) };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST event cancellation', () => {
  it('requires an administrator before changing the event', async () => {
    mocks.requireAdmin.mockRejectedValue(new ForbiddenError());

    expect((await POST(request, context)).status).toBe(403);
    expect(mocks.cancelEvent).not.toHaveBeenCalled();
  });

  it('returns the saved status', async () => {
    const response = await POST(request, context);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { status: 'cancelled' } });
    expect(mocks.cancelEvent).toHaveBeenCalledWith(eventId);
  });

  it('returns a conflict if there is a pending draft', async () => {
    mocks.cancelEvent.mockRejectedValue(new ValidationError('Event already has a pending draft', 409));

    expect((await POST(request, context)).status).toBe(409);
  });
});

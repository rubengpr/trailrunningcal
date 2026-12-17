import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthError, ForbiddenError, ValidationError } from '@/lib/errors';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ requireAdmin: vi.fn(), refreshEvent: vi.fn() }));

vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/services/event-drafts', () => ({ refreshEvent: mocks.refreshEvent }));

const eventId = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const request = new Request(`https://example.com/api/events/${eventId}/refresh`, { method: 'POST' });
const context = { params: Promise.resolve({ eventId }) };

beforeEach(() => {
  vi.resetAllMocks();
});

describe('POST event refresh', () => {
  it.each([[new AuthError(), 401], [new ForbiddenError(), 403]])(
    'requires an admin session (%s)',
    async (error, status) => {
      mocks.requireAdmin.mockRejectedValue(error);
      expect((await POST(request, context)).status).toBe(status);
      expect(mocks.refreshEvent).not.toHaveBeenCalled();
    },
  );

  it('returns the saved cancellation', async () => {
    mocks.refreshEvent.mockResolvedValue({ kind: 'cancelled' });
    const response = await POST(request, context);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { kind: 'cancelled' } });
    expect(mocks.refreshEvent).toHaveBeenCalledWith(eventId);
  });

  it('returns a conflict if the snapshot has changed', async () => {
    mocks.refreshEvent.mockRejectedValue(new ValidationError('Event changed during refresh', 409));
    expect((await POST(request, context)).status).toBe(409);
  });
});

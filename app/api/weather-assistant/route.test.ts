import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), send: vi.fn() }));
vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.auth }));
vi.mock('@/lib/services/weather-conversations', () => ({ sendWeatherMessage: mocks.send }));
import { AuthError, ForbiddenError, ValidationError } from '@/lib/errors';
import { POST } from './route';

const input = {
  question: ' ¿Y mañana? ', locale: 'es',
  conversationId: '11111111-1111-4111-8111-111111111111',
  messageId: '22222222-2222-4222-8222-222222222222',
};
const request = (body: unknown) => new Request('http://localhost/api/weather-assistant', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.auth.mockResolvedValue({ id: 'admin-1' });
});

describe('weather assistant conversation route', () => {
  it.each([[new AuthError(), 401], [new ForbiddenError(), 403]])('enforces admin access: %s', async (error, status) => {
    mocks.auth.mockRejectedValue(error);
    const response = await POST(request(input));
    expect(response.status).toBe(status);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it.each([null, {}, { ...input, question: ' ' }, { ...input, question: 'x'.repeat(2001) },
    { ...input, locale: 'xx' }, { ...input, conversationId: 'bad' }, { ...input, messageId: null }])(
    'rejects invalid input before calling the service', async body => {
      expect((await POST(request(body))).status).toBe(400);
      expect(mocks.send).not.toHaveBeenCalled();
    },
  );

  it('handles malformed JSON', async () => {
    const response = await POST(new Request('http://localhost/api/weather-assistant', { method: 'POST', body: '{' }));
    expect(response.status).toBe(400);
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('passes the authenticated owner and ignores caller-supplied history and identity', async () => {
    const data = { messageId: input.messageId, status: 'completed' };
    mocks.send.mockResolvedValue(data);
    const response = await POST(request({ ...input, history: ['Paris'], userId: 'someone-else' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data });
    expect(mocks.send).toHaveBeenCalledWith('admin-1', { ...input, question: '¿Y mañana?' }, expect.any(AbortSignal));
  });

  it('returns 202 for a replay of an in-progress message', async () => {
    mocks.send.mockResolvedValue({ messageId: input.messageId, status: 'pending' });
    const response = await POST(request(input));
    expect(response.status).toBe(202);
  });

  it.each([404, 409, 502])('preserves the service error status %d', async status => {
    mocks.send.mockRejectedValue(new ValidationError('Conversation request failed', status));
    const response = await POST(request(input));
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error: 'Conversation request failed' });
  });
});

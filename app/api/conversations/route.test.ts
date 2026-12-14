import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), create: vi.fn() }));
vi.mock('@/lib/auth', () => ({ requireAdmin: mocks.auth }));
vi.mock('@/lib/db/conversations', () => ({ createConversation: mocks.create }));

import { AuthError, ForbiddenError } from '@/lib/errors';
import { POST } from './route';

beforeEach(() => vi.resetAllMocks());

describe('create a conversation', () => {
  it('creates it for the authenticated admin', async () => {
    const data = { id: 'conversation-id', title: null };
    mocks.auth.mockResolvedValue({ id: 'admin-id' });
    mocks.create.mockResolvedValue(data);
    const response = await POST();
    expect(response.status).toBe(201);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ success: true, data });
    expect(mocks.create).toHaveBeenCalledWith('admin-id');
  });

  it.each([[new AuthError(), 401], [new ForbiddenError(), 403]])('rejects unauthorized users: %s', async (error, status) => {
    mocks.auth.mockRejectedValue(error);
    expect((await POST()).status).toBe(status);
    expect(mocks.create).not.toHaveBeenCalled();
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(), list: vi.fn(), getMessages: vi.fn(),
  notFound: vi.fn(() => { throw new Error('not found'); }),
  redirect: vi.fn(() => { throw new Error('redirect'); }),
}));
vi.mock('next/navigation', () => ({ notFound: mocks.notFound, redirect: mocks.redirect }));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('@/lib/auth', () => ({ isAdminEmail: (email: string) => email === 'admin@example.test' }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock('@/lib/db/conversations', () => ({ listConversations: mocks.list, getConversationMessages: mocks.getMessages }));

import WeatherPage from './page';

const page = (chat?: string) => WeatherPage({
  params: Promise.resolve({ locale: 'es' }), searchParams: Promise.resolve({ chat }),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'owner', email: 'admin@example.test' } } });
  mocks.list.mockResolvedValue([{ id: 'recent' }, { id: 'owned' }]);
  mocks.getMessages.mockResolvedValue([]);
});

describe('weather conversation URL', () => {
  it('loads the selected conversation for the authenticated owner on each visit', async () => {
    await page('owned');
    await page('owned');
    expect(mocks.list).toHaveBeenCalledWith('owner');
    expect(mocks.getMessages.mock.calls).toEqual([['owned'], ['owned']]);
  });

  it('rejects a chat outside the authenticated owner list before loading messages', async () => {
    await expect(page('another-user-chat')).rejects.toThrow('not found');
    expect(mocks.getMessages).not.toHaveBeenCalled();
  });

  it('redirects an unauthenticated visitor before accessing the database', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    await expect(page()).rejects.toThrow('redirect');
    expect(mocks.redirect).toHaveBeenCalledWith('/es/admin/login');
    expect(mocks.list).not.toHaveBeenCalled();
  });
});

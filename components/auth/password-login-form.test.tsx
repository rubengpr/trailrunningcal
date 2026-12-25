// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminLoginForm } from '@/components/admin/admin-login-form';
import { LoginForm } from '@/components/auth/login-form';
import es from '@/locales/es/translation.json';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signInWithPassword: async () => ({ error: null }) } }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('password login forms', () => {
  it.each([
    { body: { success: true, data: { isAdmin: true } }, message: null },
    { body: { success: true, data: { isAdmin: false } }, message: es.admin.login.errors.notAdmin },
    { body: { success: true, data: { isAdmin: 'false' } }, message: es.auth.errors.general },
    { body: { error: 'internal details' }, message: es.auth.errors.general },
  ])('only redirects for confirmed admin access with $body', async ({ body, message }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
    render(<NextIntlClientProvider locale="es" messages={es}><AdminLoginForm /></NextIntlClientProvider>);
    fireEvent.change(screen.getByLabelText(es.admin.login.email), { target: { value: 'user@example.com' } });
    fireEvent.change(screen.getByLabelText(es.admin.login.password), { target: { value: 'test' } });
    fireEvent.click(screen.getByRole('button', { name: es.admin.login.submit }));

    if (message === null) {
      await waitFor(() => expect(push).toHaveBeenCalledWith('/es/admin/eventos/activos'));
      return;
    }
    expect(await screen.findByText(message)).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });

  it.each([
    { Form: LoginForm, labels: es.login, showLinks: true },
    { Form: AdminLoginForm, labels: es.admin.login, showLinks: false },
  ])('uses the labels for $labels.title and shared validation', ({ Form, labels, showLinks }) => {
    render(<NextIntlClientProvider locale="es" messages={es}><Form /></NextIntlClientProvider>);

    expect(screen.getByText(labels.description)).toBeTruthy();
    expect(Boolean(screen.queryByText(es.login.forgotPassword))).toBe(showLinks);
    expect(Boolean(screen.queryByText(es.login.signUp))).toBe(showLinks);
    fireEvent.click(screen.getByRole('button', { name: labels.submit }));
    expect(screen.getByText(es.auth.errors.emailRequired)).toBeTruthy();
    expect(screen.getByText(es.auth.errors.passwordRequired)).toBeTruthy();
  });
});

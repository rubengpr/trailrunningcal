// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AdminLoginForm } from '@/components/admin/admin-login-form';
import { LoginForm } from '@/components/auth/login-form';
import es from '@/locales/es/translation.json';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));

afterEach(cleanup);

describe('password login forms', () => {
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

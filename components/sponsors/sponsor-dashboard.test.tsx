// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it } from 'vitest';
import { SponsorDashboard } from '@/components/sponsors/sponsor-dashboard';
import es from '@/locales/es/translation.json';

afterEach(cleanup);

it('keeps the sponsor report sections and their controls independent', () => {
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      <SponsorDashboard locale="es" />
    </NextIntlClientProvider>,
  );

  const { audience, breakdown, device } = es.sponsorDashboard;
  for (const { title } of [audience, breakdown, device]) {
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
  }
  const group = screen.getByRole('combobox', { name: audience.groupBy });
  const view = screen.getByRole('combobox', { name: breakdown.view });
  fireEvent.change(group, { target: { value: 'country' } });
  expect(screen.getByRole('img', { name: audience.summary.country })).toBeTruthy();
  expect((view as HTMLSelectElement).value).toBe('audience');
  fireEvent.change(view, { target: { value: 'device' } });
  expect((group as HTMLSelectElement).value).toBe('country');
});

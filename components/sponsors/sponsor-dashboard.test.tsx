// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, expect, it, vi } from 'vitest';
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

it('shows daily values only on the hovered chart and hides them on exit', () => {
  render(
    <NextIntlClientProvider locale="es" messages={es}>
      <SponsorDashboard locale="es" />
    </NextIntlClientProvider>,
  );

  const charts = screen.getAllByRole('img').filter(element => element.getAttribute('role') === 'img');
  expect(charts).toHaveLength(4);
  for (const chart of charts.slice(0, 3)) {
    vi.spyOn(chart, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 180));
    fireEvent.pointerMove(chart, { clientX: 295 });
    expect(within(chart).getAllByRole('definition').length).toBeGreaterThan(0);
    fireEvent.pointerLeave(chart);
    expect(within(chart).queryByRole('definition')).toBeNull();
  }
});

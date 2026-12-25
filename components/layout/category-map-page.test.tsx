// @vitest-environment jsdom

import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { CategoryMapPage } from '@/components/layout/category-map-page';
import { BASE_URL } from '@/lib/config';

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('@/components/events-map/events-explorer-client', () => ({ EventsExplorerClient: () => null }));
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }));

afterEach(cleanup);

it('uses the same breadcrumbs for navigation and metadata without linking the current page', async () => {
  const breadcrumbItems = [
    { name: 'Calendario', href: '/es' },
    { name: 'Cataluña', href: '/es/d/cataluna' },
    { name: 'Girona', href: '/es/d/cataluna/girona' },
  ];
  const { container } = render(await CategoryMapPage({
    locale: 'es',
    initialPage: { events: [], total: 0, page: 1, hasMore: false, referenceDate: '2026-01-01' },
    scope: { province: 'Girona' },
    heroBody: '',
    heroTitleStart: 'Trail',
    heroTitlePlace: 'Girona',
    breadcrumbItems,
    labels: { previousEvent: '', nextEvent: '', dateTbd: '', eventPageLink: '' },
  }));

  const nav = within(screen.getByRole('navigation'));
  expect(nav.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/es', '/es/d/cataluna']);
  expect(nav.getByText('Girona').closest('a')).toBeNull();

  const json = container.querySelector('script[type="application/ld+json"]');
  expect(JSON.parse(json?.textContent ?? '')).toMatchObject({
    itemListElement: breadcrumbItems.map(({ name, href }) => ({ name, item: BASE_URL + href })),
  });
});

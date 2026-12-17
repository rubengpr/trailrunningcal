// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

import type { EventDraft } from '@/types/event-draft.types';
import type { AdminTrailEventDetail } from '@/types/event.types';
import type { AdminEventPageRequest } from '@/types/admin-events.types';
import type {
  TrailEventAgentEvent,
  TrailEventAgentRace,
} from '@/types/trail-event-agent.types';

interface PreviewProps {
  event: TrailEventAgentEvent;
  races: TrailEventAgentRace[];
  onAccept: () => Promise<void>;
  onReject: () => void;
  onSaveReview: (
    event: TrailEventAgentEvent,
    races: TrailEventAgentRace[],
  ) => Promise<void> | void;
}

const mocks = vi.hoisted(() => ({
  refreshEvent: vi.fn(),
  cancelEvent: vi.fn(),
  updateEventDraft: vi.fn(),
  rejectEventDraft: vi.fn(),
  acceptEventDraft: vi.fn(),
  routerPush: vi.fn(),
  routerRefresh: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  eventRacesEditModalProps: vi.fn(),
}));

vi.mock('next-intl', () => ({
  useLocale: () => 'es',
  useTranslations: () => (key: string) => key,
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.routerPush,
    refresh: mocks.routerRefresh,
  }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('react-hot-toast', () => ({
  default: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
  },
}));
vi.mock('@/lib/api/event-drafts', () => ({
  refreshEvent: mocks.refreshEvent,
  cancelEvent: mocks.cancelEvent,
  updateEventDraft: mocks.updateEventDraft,
  rejectEventDraft: mocks.rejectEventDraft,
  acceptEventDraft: mocks.acceptEventDraft,
}));
vi.mock('@/lib/api/events', () => ({
  deleteEvent: vi.fn(),
  updateEvent: vi.fn(),
}));
vi.mock('@/components/admin/event-races-edit-modal', () => ({
  EventRacesEditModal: (props: {
    isOpen: boolean;
    showTrackUploads?: boolean;
    showResultsUrls?: boolean;
    trackedRaceIds?: string[];
  }) => {
    mocks.eventRacesEditModalProps(props);
    return props.isOpen ? <div data-testid="event-edit-modal" /> : null;
  },
}));
vi.mock('@/components/ui/base-modal', () => ({
  BaseModal: ({ isOpen, title, children }: { isOpen: boolean; title: string; children: ReactNode }) =>
    isOpen ? <div role="dialog" aria-label={title}>{children}</div> : null,
}));
vi.mock('@/components/admin/event-import-preview', () => ({
  EventImportPreview: ({
    event,
    races,
    onAccept,
    onReject,
    onSaveReview,
  }: PreviewProps) => (
    <div data-testid="event-import-preview">
      <span>{event.name}</span>
      <span>{event.description}</span>
      <button
        type="button"
        onClick={() =>
          void onSaveReview(
            { ...event, description: 'Edited description' },
            races,
          )
        }
      >
        save-draft
      </button>
      <button type="button" onClick={() => void onAccept()}>
        accept-draft
      </button>
      <button type="button" onClick={onReject}>
        reject-draft
      </button>
    </div>
  ),
}));

import { AdminEventsContent } from './admin-events-content';

const EVENT_ID = '7a0a4eb8-e4a4-4e8d-8d0c-1d0ed0e2cf11';
const DRAFT_ID = '8e40792f-1a1a-4d30-8d15-ec70a12a04d5';
const query: AdminEventPageRequest = {
  page: 1,
  search: '',
  provinces: [],
  sortColumn: 'dates',
  sortDirection: 'asc',
};
const draftData = {
  event: {
    name: 'Trail Event',
    description: 'Draft description',
    websiteUrl: 'https://example.com/event',
  },
  races: [
    {
      name: 'Trail Event - 21K',
      date: '2027-05-01',
      city: 'Barcelona',
      province: 'Barcelona',
      distanceKm: 21,
      elevationGainM: 900,
      tiers: [],
    },
  ],
};

function pendingDraft(data = draftData): EventDraft {
  return {
    id: DRAFT_ID,
    eventId: EVENT_ID,
    status: 'pending',
    data,
    createdAt: '2026-06-19T00:00:00.000Z',
    updatedAt: '2026-06-19T00:00:00.000Z',
  };
}

function eventDetail(draft: EventDraft | null): AdminTrailEventDetail {
  return {
    event: {
      id: EVENT_ID,
      name: 'Trail Event',
      slug: 'trail-event',
      websiteUrl: 'https://example.com/event',
      facebookUrl: null,
      instagramUrl: null,
      youtubeUrl: null,
      tiktokUrl: null,
      organizerId: null,
      description: null,
      heroImageFilename: null,
      updatedAt: null,
    },
    races: [],
    allRaceCount: 0,
    dateRange: { startDate: null, endDate: null },
    location: {
      city: null,
      province: null,
      groups: [],
      isMultipleLocations: false,
    },
    status: 'active',
    pendingDraft: draft,
    trackedRaceIds: [],
  };
}

function actionsButton(): HTMLButtonElement {
  return screen.getByRole<HTMLButtonElement>('button', { name: 'columns.actions' });
}

function pendingReviewButton(): HTMLButtonElement {
  return screen
    .getAllByTitle('updateSuggestion.reviewPendingDraft')
    .find((element) => !(element as HTMLButtonElement).disabled) as HTMLButtonElement;
}

function generationButton(): HTMLButtonElement {
  return screen.getByTitle(
    'updateSuggestion.button',
  ) as HTMLButtonElement;
}

function renderContent(events: AdminTrailEventDetail[], status: AdminEventPageRequest['status'] = 'active'): void {
  render(
    <AdminEventsContent
      page={{
        events,
        page: 1,
        pageSize: 50,
        total: events.length,
        totalPages: events.length > 0 ? 1 : 0,
      }}
      query={{ ...query, status }}
    />,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
});

describe('AdminEventsContent event drafts', () => {
  it('shows review as the only primary action and blocks cancellation with a pending draft', () => {
    renderContent([eventDetail(pendingDraft())]);

    expect(screen.getByTitle('updateSuggestion.pendingDraft')).toBeTruthy();
    expect(screen.queryByTitle('updateSuggestion.button')).toBeNull();
    fireEvent.click(actionsButton());
    expect(screen.getByRole<HTMLButtonElement>('menuitem', { name: 'action' }).disabled).toBe(true);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    fireEvent.click(pendingReviewButton());

    expect(screen.getByTestId('event-import-preview')).toBeTruthy();
    expect(screen.getByText('Draft description')).toBeTruthy();
  });

  it('marks a cancelled event inline and disables its row actions in Activos', async () => {
    mocks.refreshEvent.mockResolvedValue({ kind: 'cancelled' });
    renderContent([eventDetail(null)]);

    fireEvent.click(generationButton());

    expect(await screen.findByText('cancelled')).toBeTruthy();
    expect(screen.getByText('Trail Event')).toBeTruthy();
    expect(screen.queryByTestId('event-import-preview')).toBeNull();
    expect(generationButton().disabled).toBe(true);
    expect(actionsButton().disabled).toBe(true);
    expect(mocks.routerRefresh).not.toHaveBeenCalled();
  });

  it('keeps row actions available on the Cancelados tab', async () => {
    mocks.refreshEvent.mockResolvedValue({ kind: 'draft', draft: pendingDraft() });
    renderContent([{ ...eventDetail(null), status: 'cancelled' }], 'cancelled');

    expect(generationButton().disabled).toBe(false);
    expect(actionsButton().disabled).toBe(false);
    fireEvent.click(actionsButton());
    expect(screen.queryByRole('menuitem', { name: 'action' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'edit.button' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'delete.button' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    fireEvent.click(generationButton());

    expect(await screen.findByTestId('event-import-preview')).toBeTruthy();
  });

  it('removes a manually cancelled event from Activos without running extraction', async () => {
    mocks.cancelEvent.mockResolvedValue(undefined);
    renderContent([eventDetail(null)]);

    fireEvent.click(actionsButton());
    fireEvent.click(screen.getByRole('menuitem', { name: 'action' }));

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(mocks.cancelEvent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'action' }));

    await waitFor(() => {
      expect(screen.queryByRole('link', { name: 'Trail Event' })).toBeNull();
    });
    expect(mocks.cancelEvent).toHaveBeenCalledWith(EVENT_ID);
    expect(mocks.refreshEvent).not.toHaveBeenCalled();
    expect(screen.queryByText('cancelled')).toBeNull();
    expect(mocks.routerRefresh).toHaveBeenCalledTimes(1);
  });

  it('generates a draft and immediately opens it for review', async () => {
    mocks.refreshEvent.mockResolvedValue({ kind: 'draft', draft: pendingDraft() });
    renderContent([eventDetail(null)]);

    fireEvent.click(generationButton());

    await waitFor(() => {
      expect(mocks.refreshEvent).toHaveBeenCalledWith(EVENT_ID);
      expect(screen.getByTestId('event-import-preview')).toBeTruthy();
    });
  });

  it('persists review edits and renders the updated draft', async () => {
    const editedDraft = pendingDraft({
      ...draftData,
      event: { ...draftData.event, description: 'Edited description' },
    });
    mocks.updateEventDraft.mockResolvedValue(editedDraft);
    renderContent([eventDetail(pendingDraft())]);
    fireEvent.click(pendingReviewButton());

    fireEvent.click(screen.getByText('save-draft'));

    await waitFor(() => {
      expect(mocks.updateEventDraft).toHaveBeenCalledWith(DRAFT_ID, {
        event: editedDraft.data.event,
        races: draftData.races,
      });
      expect(screen.getByText('Edited description')).toBeTruthy();
    });
  });

  it('removes a rejected draft from the row state and refreshes server data', async () => {
    mocks.rejectEventDraft.mockResolvedValue({
      ...pendingDraft(),
      status: 'rejected',
    });
    renderContent([eventDetail(pendingDraft())]);
    fireEvent.click(pendingReviewButton());

    fireEvent.click(screen.getByText('reject-draft'));

    await waitFor(() => {
      expect(mocks.rejectEventDraft).toHaveBeenCalledWith(DRAFT_ID);
      expect(mocks.routerRefresh).toHaveBeenCalledTimes(1);
      expect(screen.queryByTestId('event-import-preview')).toBeNull();
      expect(screen.queryByTitle('updateSuggestion.pendingDraft')).toBeNull();
      expect(generationButton().disabled).toBe(false);
    });
  });

  it('removes an accepted draft and refreshes server data', async () => {
    mocks.acceptEventDraft.mockResolvedValue(eventDetail(null));
    renderContent([eventDetail(pendingDraft())]);
    fireEvent.click(pendingReviewButton());

    fireEvent.click(screen.getByText('accept-draft'));

    await waitFor(() => {
      expect(mocks.acceptEventDraft).toHaveBeenCalledWith(DRAFT_ID);
      expect(screen.queryByTestId('event-import-preview')).toBeNull();
      expect(mocks.routerRefresh).toHaveBeenCalledOnce();
    });
  });
});

describe('AdminEventsContent pagination', () => {
  it('preserves search and sorting in numbered page links', () => {
    render(
      <AdminEventsContent
        page={{
          events: [eventDetail(null)],
          page: 3,
          pageSize: 50,
          total: 400,
          totalPages: 8,
        }}
        query={{
          page: 3,
          search: 'ultra',
          sortColumn: 'name',
          sortDirection: 'desc',
        }}
      />,
    );

    const pageFourLink = screen.getByRole('link', { name: '4' }) as HTMLAnchorElement;
    expect(pageFourLink.getAttribute('href')).toBe(
      '/es/admin/eventos/activos?page=4&q=ultra&sort=name&direction=desc',
    );
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('ultra');
  });
});

describe('AdminEventsContent provinces', () => {
  it('renders the event province between races and dates', () => {
    const detail = eventDetail(null);
    detail.location = {
      city: 'Barcelona',
      province: 'Barcelona',
      groups: [{ province: 'Barcelona', cities: ['Barcelona'] }],
      isMultipleLocations: false,
    };

    renderContent([detail]);

    expect(
      (screen.getByText('columns.province').closest('a') as HTMLAnchorElement)
        .getAttribute('href'),
    ).toBe('/es/admin/eventos/activos?sort=province');
    expect(screen.getByText('Barcelona')).toBeTruthy();
  });

  it('shows the selected province and a province-specific empty state', () => {
    render(
      <AdminEventsContent
        page={{
          events: [],
          page: 1,
          pageSize: 50,
          total: 0,
          totalPages: 0,
        }}
        query={{ ...query, provinces: ['Girona'] }}
      />,
    );

    expect(screen.getByLabelText('filters.province').textContent).toContain('Girona');
    expect(screen.getByText('filters.emptyProvince')).toBeTruthy();
  });
});

describe('AdminEventsContent editing', () => {
  it('enables track uploads and passes stored track status to the edit modal', () => {
    const detail = eventDetail(null);
    detail.trackedRaceIds = ['race-1'];
    renderContent([detail]);

    fireEvent.click(actionsButton());
    fireEvent.click(screen.getByRole('menuitem', { name: 'edit.button' }));

    expect(screen.getByTestId('event-edit-modal')).toBeTruthy();
    expect(mocks.eventRacesEditModalProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        isOpen: true,
        showTrackUploads: true,
        showResultsUrls: true,
        trackedRaceIds: ['race-1'],
      }),
    );
  });
  it.each(['accept', 'reject'] as const)('keeps a pending draft visible when %s fails', async (action) => {
    const request = action === 'accept' ? mocks.acceptEventDraft : mocks.rejectEventDraft;
    request.mockRejectedValue(new Error('Request failed'));
    render(<AdminEventsContent page={{ events: [eventDetail(pendingDraft())], total: 1, page: 1, pageSize: 50, totalPages: 1 }} query={{ ...query, pendingOnly: true }} />);
    fireEvent.click(pendingReviewButton());
    fireEvent.click(screen.getByText(`${action}-draft`));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    expect(mocks.routerRefresh).not.toHaveBeenCalled();
    expect(pendingReviewButton()).toBeTruthy();
  });

  it('uses a specific empty message in the pending view', () => {
    render(<AdminEventsContent page={{ events: [], total: 0, page: 1, pageSize: 50, totalPages: 0 }} query={{ ...query, pendingOnly: true }} />);
    expect(screen.getByText('views.emptyPending')).toBeTruthy();
  });

});

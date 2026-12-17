'use client';

import { useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ValidationError } from '@/lib/errors';
import { Button } from '@/components/ui/button';
import { ConfirmationModal } from '@/components/ui/confirmation-modal';
import { ListEmptyState } from '@/components/ui/list-empty-state';
import { SectionHeader } from '@/components/ui/section-header';
import { AdminEventsTable } from '@/components/admin/admin-events-table';
import { AdminPagination } from '@/components/admin/admin-pagination';
import { EventImportResultModal } from '@/components/admin/event-import-result-modal';
import { EventRacesEditModal } from '@/components/admin/event-races-edit-modal';
import { AdminEventsFilters } from '@/components/admin/admin-events-filters';
import {
  deleteEvent,
  updateEvent,
} from '@/lib/api/events';
import type { EventRaceWriteInput } from '@/lib/api/events';
import {
  acceptEventDraft,
  cancelEvent,
  refreshEvent,
  rejectEventDraft,
  updateEventDraft,
} from '@/lib/api/event-drafts';
import type { AdminTrailEventDetail, TrailEventDetail } from '@/types/event.types';
import type { EventDraft } from '@/types/event-draft.types';
import type { AdminEventPage, AdminEventPageRequest } from '@/types/admin-events.types';
import { buildAdminEventsHref } from '@/lib/events/admin-pagination';
import type {
  TrailEventAgentEvent,
  TrailEventAgentRace,
} from '@/types/trail-event-agent.types';

interface AdminEventsContentProps {
  page: AdminEventPage;
  query: AdminEventPageRequest;
}

function getPendingDraftsByEventId(
  events: AdminTrailEventDetail[],
): Record<string, EventDraft> {
  return Object.fromEntries(
    events.flatMap((eventDetail) => {
      const draft = eventDetail.pendingDraft;
      return draft ? [[eventDetail.event.id, draft]] : [];
    }),
  );
}

export function AdminEventsContent({ page, query }: AdminEventsContentProps) {
  const t = useTranslations('adminEvents');
  const formT = useTranslations('adminEvents.form');
  const tabsT = useTranslations('admin.events.tabs');
  const refreshT = useTranslations('admin.events.refresh');
  const cancellationT = useTranslations('admin.events.cancellation');
  const locale = useLocale();
  const router = useRouter();
  const { events, total, totalPages } = page;
  const [eventToDelete, setEventToDelete] = useState<TrailEventDetail | null>(null);
  const [eventToCancel, setEventToCancel] = useState<TrailEventDetail | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancellationError, setCancellationError] = useState<string | null>(null);
  const [eventToEdit, setEventToEdit] = useState<AdminTrailEventDetail | null>(
    null,
  );
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [generatingDraftEventIds, setGeneratingDraftEventIds] = useState<Set<string>>(new Set());
  const [pendingDraftsByEventId, setPendingDraftsByEventId] = useState<
    Record<string, EventDraft>
  >(() => getPendingDraftsByEventId(events));
  const [cancelledEventIds, setCancelledEventIds] = useState<Set<string>>(new Set());
  const [manuallyCancelledEventIds, setManuallyCancelledEventIds] = useState<Set<string>>(new Set());
  const [reviewEventId, setReviewEventId] = useState<string | null>(null);
  const [acceptingDraftId, setAcceptingDraftId] = useState<string | null>(null);
  const visibleEvents = query.status === 'cancelled'
    ? events
    : events.filter(({ event }) => !manuallyCancelledEventIds.has(event.id));
  const visibleTotal = total - (events.length - visibleEvents.length);
  const subtitle = visibleTotal === 1
    ? t('eventCountOne')
    : t('eventCount', { count: visibleTotal });

  const reviewEventDetail = reviewEventId
    ? events.find((eventDetail) => eventDetail.event.id === reviewEventId) ?? null
    : null;
  const reviewDraft = reviewEventId
    ? pendingDraftsByEventId[reviewEventId] ?? null
    : null;
  const editModalEvent = useMemo<TrailEventAgentEvent | null>(() => {
    if (!eventToEdit) return null;

    return {
      name: eventToEdit.event.name,
      description: eventToEdit.event.description,
      websiteUrl: eventToEdit.event.websiteUrl,
    };
  }, [eventToEdit]);
  const editModalRaces = useMemo<EventRaceWriteInput[]>(() => {
    if (!eventToEdit) return [];

    return eventToEdit.races.map((race) => ({
      id: race.id,
      name: race.name,
      date: race.date,
      city: race.city,
      province: race.province,
      distanceKm: race.distanceKm,
      elevationGainM: race.elevationGainM,
      resultsUrl: race.resultsUrl,
      tiers: race.tiers.map(({ priceEur, endsAt }) => ({
        priceEur,
        endsAt,
      })),
    }));
  }, [eventToEdit]);

  useEffect(() => {
    setPendingDraftsByEventId(getPendingDraftsByEventId(events));
    setCancelledEventIds(new Set());
    setManuallyCancelledEventIds(new Set());
  }, [events]);

  const setDraftGenerating = (eventId: string, isGenerating: boolean): void => {
    setGeneratingDraftEventIds((ids) => {
      const nextIds = new Set(ids);
      if (isGenerating) {
        nextIds.add(eventId);
      } else {
        nextIds.delete(eventId);
      }
      return nextIds;
    });
  };

  const handleGenerateDraft = async (
    eventDetail: TrailEventDetail,
  ): Promise<void> => {
    if (!eventDetail.event.websiteUrl) {
      toast.error(t('updateSuggestion.missingUrl'));
      return;
    }

    const eventId = eventDetail.event.id;
    if (pendingDraftsByEventId[eventId]) {
      setReviewEventId(eventId);
      return;
    }

    setDraftGenerating(eventId, true);

    try {
      const result = await refreshEvent(eventId);
      if (result.kind === 'cancelled') {
        setCancelledEventIds((ids) => new Set(ids).add(eventId));
        return;
      }

      const { draft } = result;
      setPendingDraftsByEventId((current) => ({
        ...current,
        [eventId]: draft,
      }));
      setReviewEventId(eventId);
      toast.success(t('updateSuggestion.extractSuccess'));
    } catch (error) {
      if (error instanceof ValidationError && error.status === 409) {
        toast.error(refreshT('conflict'));
      } else if (
        error instanceof ValidationError && error.message === 'No new edition data found'
      ) {
        toast.error(refreshT('noNewEdition'));
      } else {
        toast.error(t('updateSuggestion.extractError'));
      }
    } finally {
      setDraftGenerating(eventId, false);
    }
  };

  const handleSaveDraftReview = async (
    eventId: string,
    event: TrailEventAgentEvent,
    races: TrailEventAgentRace[],
  ): Promise<void> => {
    const draft = pendingDraftsByEventId[eventId];
    if (!draft) return;

    try {
      const updatedDraft = await updateEventDraft(draft.id, {
        event,
        races,
      });
      setPendingDraftsByEventId((current) => ({
        ...current,
        [eventId]: updatedDraft,
      }));
      toast.success(t('updateSuggestion.saveSuccess'));
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('updateSuggestion.saveError'),
      );
      throw error;
    }
  };

  const handleRejectDraft = async (eventId: string): Promise<void> => {
    const draft = pendingDraftsByEventId[eventId];
    if (!draft) return;

    try {
      await rejectEventDraft(draft.id);
      setPendingDraftsByEventId((current) => {
        const remaining = { ...current };
        delete remaining[eventId];
        return remaining;
      });
      setReviewEventId(null);
      toast.success(t('updateSuggestion.rejectSuccess'));
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('updateSuggestion.rejectError'),
      );
    }
  };

  const handleAcceptDraft = async (eventId: string): Promise<void> => {
    const draft = pendingDraftsByEventId[eventId];
    if (!draft) return;

    setAcceptingDraftId(draft.id);
    try {
      await acceptEventDraft(draft.id);
      setPendingDraftsByEventId((current) => {
        const remaining = { ...current };
        delete remaining[eventId];
        return remaining;
      });
      setReviewEventId(null);
      toast.success(t('updateSuggestion.acceptSuccess'));
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : t('updateSuggestion.acceptError'),
      );
    } finally {
      setAcceptingDraftId(null);
    }
  };

  const handleSaveEdit = async (
    event: TrailEventAgentEvent,
    races: EventRaceWriteInput[],
  ): Promise<void> => {
    if (!eventToEdit || isSavingEdit) return;

    setIsSavingEdit(true);
    try {
      await updateEvent(eventToEdit.event.id, event, races);
      setEventToEdit(null);
      toast.success(formT('success'));
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : formT('errors.save'),
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleTrackUploaded = (raceId: string): void => {
    setEventToEdit((current) => {
      if (!current || current.trackedRaceIds.includes(raceId)) return current;
      return {
        ...current,
        trackedRaceIds: [...current.trackedRaceIds, raceId],
      };
    });
    router.refresh();
  };

  const handleDeleteConfirm = async (): Promise<void> => {
    if (!eventToDelete || isDeleting) return;

    setIsDeleting(true);
    try {
      await deleteEvent(eventToDelete.event.id);
      setEventToDelete(null);
      toast.success(t('delete.success'));
      router.refresh();
    } catch {
      toast.error(t('delete.error'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCancelConfirm = async (): Promise<void> => {
    if (!eventToCancel || isCancelling) return;

    const eventId = eventToCancel.event.id;
    setIsCancelling(true);
    setCancellationError(null);
    try {
      await cancelEvent(eventId);
      setManuallyCancelledEventIds((ids) => new Set(ids).add(eventId));
      setEventToCancel(null);
      router.refresh();
    } catch (error) {
      if (error instanceof ValidationError && error.status === 409) {
        setCancellationError(error.message === 'Event already has a pending draft'
          ? cancellationT('pendingDraft')
          : refreshT('conflict'));
      } else {
        setCancellationError(cancellationT('error'));
      }
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <SectionHeader
        title={query.status === 'cancelled' ? tabsT('cancelados') : t('title')}
        subtitle={subtitle}
        action={query.status !== 'cancelled' ? (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => router.push(`/${locale}/admin/eventos/import`)}
            >
              {t('extractEvents')}
            </Button>
            <Button
              variant="secondary"
              onClick={() => router.push(`/${locale}/admin/eventos/new`)}
            >
              {t('newEvent')}
            </Button>
            <Button variant="secondary" onClick={() => router.push(`/${locale}/admin/eventos/actualizaciones`)}>
              {t('automaticUpdates')}
            </Button>
            <Button onClick={() => router.push(`/${locale}/admin/eventos/descripciones`)}>
              {t('generateDescriptions')}
            </Button>
          </div>
        ) : undefined}
      />

      <AdminEventsFilters
        action={buildAdminEventsHref(locale, {
          page: 1,
          search: '',
          status: query.status,
          sortColumn: 'dates',
          sortDirection: 'asc',
        })}
        inputId="admin-event-search"
        initialQuery={query.search}
        initialPendingOnly={query.pendingOnly ?? false}
        initialRegions={query.regions}
        initialProvinces={query.provinces}
        hiddenFields={{
          sort: query.sortColumn !== 'dates' ? query.sortColumn : undefined,
          direction: query.sortDirection !== 'asc' ? query.sortDirection : undefined,
        }}
      />

      {visibleEvents.length === 0 ? (
        <ListEmptyState message={query.pendingOnly
          ? t('views.emptyPending')
          : query.search
          ? t('search.empty')
          : query.provinces?.length
            ? t('filters.emptyProvince', { province: query.provinces?.join(', ') })
            : query.status === 'cancelled' ? refreshT('empty') : t('empty')} />
      ) : (
        <AdminEventsTable
          events={visibleEvents}
          locale={locale}
          query={query}
          pendingDraftsByEventId={pendingDraftsByEventId}
          generatingDraftEventIds={generatingDraftEventIds}
          cancelledEventIds={cancelledEventIds}
          isDeleting={isDeleting}
          onReview={setReviewEventId}
          onGenerateDraft={(eventDetail) => void handleGenerateDraft(eventDetail)}
          onEdit={setEventToEdit}
          onCancel={(eventDetail) => {
            setCancellationError(null);
            setEventToCancel(eventDetail);
          }}
          onDelete={setEventToDelete}
        />
      )}

      {totalPages > 1 ? (
        <AdminPagination
          page={page.page}
          totalPages={totalPages}
          getHref={(targetPage) => buildAdminEventsHref(locale, {
            ...query,
            page: targetPage,
          })}
        />
      ) : null}

      <EventRacesEditModal
        isOpen={eventToEdit !== null}
        event={editModalEvent}
        races={editModalRaces}
        title={formT('editTitle')}
        isSaving={isSavingEdit}
        savingLabel={formT('saving')}
        onClose={() => {
          if (!isSavingEdit) setEventToEdit(null);
        }}
        onSave={handleSaveEdit}
        showTiers
        showTrackUploads
        showResultsUrls
        trackedRaceIds={eventToEdit?.trackedRaceIds ?? []}
        onTrackUploaded={handleTrackUploaded}
      />

      {reviewEventDetail && reviewDraft && (
        <EventImportResultModal
          result={reviewDraft.data}
          closeLabel={t('updateSuggestion.closeButton')}
          onClose={() => setReviewEventId(null)}
          reviewActions={{
            onAccept: () => handleAcceptDraft(reviewEventDetail.event.id),
            isAccepting: acceptingDraftId === reviewDraft.id,
            onReject: () => void handleRejectDraft(reviewEventDetail.event.id),
            onSaveReview: (event, races) =>
              handleSaveDraftReview(reviewEventDetail.event.id, event, races),
          }}
        />
      )}

      {eventToCancel && (
        <ConfirmationModal
          isOpen
          onClose={() => {
            if (!isCancelling) setEventToCancel(null);
          }}
          onConfirm={handleCancelConfirm}
          title={cancellationT('title')}
          message={cancellationT('description')}
          highlight={eventToCancel.event.name}
          confirmButtonText={cancellationT('action')}
          cancelButtonText={t('delete.cancelButton')}
          isSubmitting={isCancelling}
          loadingText={cancellationT('loading')}
          errorMessage={cancellationError ?? undefined}
          variant="destructive"
          maxWidth="md"
        />
      )}

      <ConfirmationModal
        isOpen={eventToDelete !== null}
        onClose={() => setEventToDelete(null)}
        onConfirm={handleDeleteConfirm}
        title={t('delete.confirmTitle')}
        message={
          eventToDelete
            ? t('delete.confirmDescription', {
              name: eventToDelete.event.name,
              count: eventToDelete.allRaceCount,
            })
            : ''
        }
        highlight={eventToDelete?.event.name}
        confirmButtonText={t('delete.confirmButton')}
        cancelButtonText={t('delete.cancelButton')}
        isSubmitting={isDeleting}
        loadingText={t('delete.deleting')}
        variant="destructive"
        maxWidth="md"
      />
    </div>
  );
}

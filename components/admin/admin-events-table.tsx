'use client';

import {
  CircleSlash,
  Ellipsis,
  Eye,
  RefreshCw,
  TextCursor,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { EventWebsiteTableCell } from '@/components/event/event-website-table-cell';
import { IconActionMenu } from '@/components/ui/icon-action-menu';
import { SortableTableHeader } from '@/components/ui/sortable-table-header';
import { TableActionButton } from '@/components/ui/table-action-button';
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { buildAdminEventsHref } from '@/lib/events/admin-pagination';
import { formatEventDateRangeNumeric } from '@/lib/events/utils';
import type { AdminEventPageRequest, AdminEventSortColumn } from '@/types/admin-events.types';
import type { AdminTrailEventDetail, TrailEventDetail } from '@/types/event.types';
import type { EventDraft } from '@/types/event-draft.types';

interface AdminEventsTableProps {
  events: AdminTrailEventDetail[];
  locale: string;
  query: AdminEventPageRequest;
  pendingDraftsByEventId: Record<string, EventDraft>;
  generatingDraftEventIds: Set<string>;
  cancelledEventIds: Set<string>;
  isDeleting: boolean;
  onReview: (eventId: string) => void;
  onGenerateDraft: (eventDetail: TrailEventDetail) => void;
  onEdit: (eventDetail: AdminTrailEventDetail) => void;
  onCancel: (eventDetail: TrailEventDetail) => void;
  onDelete: (eventDetail: TrailEventDetail) => void;
}

export function AdminEventsTable({
  events,
  locale,
  query,
  pendingDraftsByEventId,
  generatingDraftEventIds,
  cancelledEventIds,
  isDeleting,
  onReview,
  onGenerateDraft,
  onEdit,
  onCancel,
  onDelete,
}: AdminEventsTableProps): React.ReactElement {
  const t = useTranslations('adminEvents');
  const refreshT = useTranslations('admin.events.refresh');
  const cancellationT = useTranslations('admin.events.cancellation');

  const getSortHref = (column: AdminEventSortColumn): string => {
    const sortDirection = query.sortColumn === column && query.sortDirection === 'asc'
      ? 'desc'
      : 'asc';

    return buildAdminEventsHref(locale, {
      ...query,
      page: 1,
      sortColumn: column,
      sortDirection,
    });
  };

  return (
    <Table>
      <TableHeader>
        <SortableTableHeader
          label={t('columns.name')}
          href={getSortHref('name')}
          direction={query.sortColumn === 'name' ? query.sortDirection : null}
        />
        <TableCell header>{t('columns.website')}</TableCell>
        <TableCell header align="right">{t('columns.races')}</TableCell>
        <SortableTableHeader
          label={t('columns.province')}
          href={getSortHref('province')}
          direction={query.sortColumn === 'province' ? query.sortDirection : null}
        />
        <SortableTableHeader
          label={t('columns.dates')}
          href={getSortHref('dates')}
          direction={query.sortColumn === 'dates' ? query.sortDirection : null}
        />
        <TableCell header align="right">{t('columns.actions')}</TableCell>
      </TableHeader>
      <TableBody>
        {events.map((eventDetail) => {
          const { event } = eventDetail;
          const isGeneratingDraft = generatingDraftEventIds.has(event.id);
          const pendingDraft = pendingDraftsByEventId[event.id] ?? null;
          const hasPendingDraft = pendingDraft !== null;
          const isCancelled = eventDetail.status === 'cancelled' || cancelledEventIds.has(event.id);
          const isCancelledInActiveTab = isCancelled && query.status !== 'cancelled';

          return (
            <TableRow key={event.id} className={`align-middle transition-colors duration-150 hover:bg-gray-100 ${hasPendingDraft ? 'bg-amber-50/35' : ''}`}>
              <TableCell className="max-w-[200px]">
                <div className="flex min-w-0 items-center gap-2">
                  {isCancelled && (
                    <span title={refreshT('cancelled')} className="shrink-0 text-red-600">
                      <CircleSlash className="size-4" />
                      <span className="sr-only">{refreshT('cancelled')}</span>
                    </span>
                  )}
                  {hasPendingDraft && <span title={t('updateSuggestion.pendingDraft')} className="size-1.5 shrink-0 rounded-full bg-amber-500" />}
                  <Link href={`/${locale}/e/${event.slug}`} prefetch={false} className="block min-w-0 truncate text-sm font-medium text-gray-900 hover:underline">
                    {event.name}
                  </Link>
                </div>
              </TableCell>
              <EventWebsiteTableCell url={event.websiteUrl} missingLabel={t('missingUrl')} missingClassName="text-sm text-red-600" />
              <TableCell align="right" className="text-sm tabular-nums text-gray-700">{eventDetail.allRaceCount}</TableCell>
              <TableCell className="text-sm text-gray-700">
                {eventDetail.location.groups.toSorted((a, b) => a.province.localeCompare(b.province)).map(({ province }) => province).join(', ') || t('noProvince')}
              </TableCell>
              <TableCell className="text-sm text-gray-700">{formatEventDateRangeNumeric(eventDetail.dateRange, t('noDates'))}</TableCell>
              <TableCell align="right">
                <div className="inline-flex items-center justify-end gap-1">
                  {hasPendingDraft ? (
                    <TableActionButton onClick={() => onReview(event.id)} disabled={isCancelledInActiveTab} title={t('updateSuggestion.reviewPendingDraft')} tone="warning">
                      <Eye className="size-4" strokeWidth={1.5} />
                    </TableActionButton>
                  ) : (
                    <TableActionButton
                      onClick={() => onGenerateDraft(eventDetail)}
                      disabled={!event.websiteUrl || isGeneratingDraft || isCancelledInActiveTab}
                      title={event.websiteUrl ? t('updateSuggestion.button') : t('updateSuggestion.missingUrl')}
                    >
                      <RefreshCw className={`size-3.5 ${isGeneratingDraft ? 'animate-spin' : ''}`} strokeWidth={1.5} />
                    </TableActionButton>
                  )}
                  <IconActionMenu
                    triggerAriaLabel={t('columns.actions')}
                    triggerIcon={<Ellipsis className="size-4" />}
                    triggerClassName="inline-flex size-8 cursor-pointer items-center justify-center rounded text-gray-400 transition-colors hover:text-gray-800 focus-visible:outline-2 focus-visible:outline-gray-500 disabled:pointer-events-none disabled:opacity-40"
                    size="sm"
                    disabled={isCancelledInActiveTab || isGeneratingDraft}
                    items={[
                      {
                        id: 'edit',
                        label: t('edit.button'),
                        icon: <TextCursor className="size-3.5 shrink-0" strokeWidth={1.5} />,
                        onSelect: () => onEdit(eventDetail),
                      },
                      ...(!isCancelled ? [{
                        id: 'cancel',
                        label: cancellationT('action'),
                        icon: <CircleSlash className="size-3.5 shrink-0" strokeWidth={1.5} />,
                        disabled: hasPendingDraft,
                        title: hasPendingDraft ? cancellationT('pendingDraft') : undefined,
                        onSelect: () => onCancel(eventDetail),
                      }] : []),
                      {
                        id: 'delete',
                        label: t('delete.button'),
                        icon: <Trash2 className="size-3.5 shrink-0" strokeWidth={1.5} />,
                        disabled: isDeleting,
                        tone: 'destructive',
                        onSelect: () => onDelete(eventDetail),
                      },
                    ]}
                  />
                </div>
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

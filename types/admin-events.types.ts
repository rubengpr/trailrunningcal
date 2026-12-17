import type { RegionId } from '@/lib/geography/destinations';
import type { AdminTrailEventDetail, EventStatus } from '@/types/event.types';

export type AdminEventSortColumn = 'dates' | 'name' | 'province';
export type AdminEventSortDirection = 'asc' | 'desc';

export interface AdminEventPageRequest {
  status?: EventStatus;
  page: number;
  pendingOnly?: boolean;
  search: string;
  regions?: RegionId[];
  provinces?: string[];
  sortColumn: AdminEventSortColumn;
  sortDirection: AdminEventSortDirection;
}

export interface AdminEventPage {
  events: AdminTrailEventDetail[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

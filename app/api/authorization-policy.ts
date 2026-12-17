import type { DraftPermission } from '@/types/agent-api.types';

export type ApiAuthorization =
  | 'public'
  | 'cron'
  | 'import-track'
  | 'revalidation'
  | 'authenticated'
  | 'admin'
  | 'owner'
  | 'owner-or-admin'
  | { kind: 'draft'; permission: DraftPermission };

export const API_AUTHORIZATION_POLICY = {
  'POST /api/weather-assistant': 'admin',
  'POST /api/conversations': 'admin',
  'GET /api/brands/report': 'public',
  'GET /api/cron/event-updates': 'cron',
  'POST /api/event-locations': 'public',
  'POST /api/internal/revalidate-events': 'revalidation',
  'POST /api/events/[eventId]/description-draft': 'admin',
  'PATCH /api/events/[eventId]/description': 'admin',
  'POST /api/events/[eventId]/refresh': 'admin',
  'POST /api/events/[eventId]/cancellation': 'admin',
  'POST /api/events/[eventId]/drafts': { kind: 'draft', permission: 'propose' },
  'GET /api/events/[eventId]/tracks': 'public',
  'PATCH /api/events/[eventId]': 'admin',
  'DELETE /api/events/[eventId]': 'admin',
  'GET /api/events/description-batch-items/[itemId]': 'admin',
  'GET /api/events/description-batches/[batchId]': 'admin',
  'POST /api/events/description-batches': 'admin',
  'PATCH /api/events/drafts/[draftId]': { kind: 'draft', permission: 'propose' },
  'POST /api/events/extract': 'admin',
  'POST /api/events/favorites': 'public',
  'GET /api/events/import/batch-items/[itemId]': 'admin',
  'PATCH /api/events/import/batch-items/[itemId]': 'admin',
  'POST /api/events/import/batch-items/[itemId]': 'admin',
  'GET /api/events/import/batches/[batchId]': 'admin',
  'POST /api/events/import/batches': 'admin',
  'GET /api/events/import/drafts': { kind: 'draft', permission: 'read' },
  'POST /api/events/import/drafts': { kind: 'draft', permission: 'create' },
  'GET /api/events/import/drafts/[draftId]': { kind: 'draft', permission: 'read' },
  'PATCH /api/events/import/drafts/[draftId]': { kind: 'draft', permission: 'update' },
  'DELETE /api/events/import/drafts/[draftId]': { kind: 'draft', permission: 'reject' },
  'POST /api/events/import/drafts/[draftId]/accept': { kind: 'draft', permission: 'publish' },
  'GET /api/events/import/drafts/[draftId]/publication': { kind: 'draft', permission: 'read' },
  'POST /api/events/import': 'admin',
  'GET /api/events/research/batch-items/[itemId]': 'admin',
  'GET /api/events/research/batches': 'admin',
  'POST /api/events/research/batch-items/[itemId]/retry': 'admin',
  'GET /api/events/research/batches/[batchId]': 'admin',
  'POST /api/events/research/batches': 'admin',
  'GET /api/events/updates/batches': 'admin',
  'GET /api/events/updates/batches/[batchId]': 'admin',
  'POST /api/events/updates/batches/[batchId]/items/[itemId]/retry': 'admin',
  'POST /api/events/updates/batches/[batchId]/resume': 'admin',
  'GET /api/events': 'public',
  'POST /api/events': 'admin',
  'GET /api/health': 'public',
  'GET /api/me': 'public',
  'POST /api/race-tracks': 'import-track',
  'POST /api/race-tracks/[raceId]': 'admin',
  'PATCH /api/organizer/events/[eventId]': 'owner',
  'PATCH /api/organizers': 'authenticated',
  'DELETE /api/pending-events/[id]': 'admin',
  'POST /api/pending-events': 'admin',
  'PATCH /api/profiles': 'authenticated',
  'GET /api/races/[raceId]/image': 'owner-or-admin',
  'POST /api/races/[raceId]/image': 'owner-or-admin',
  'DELETE /api/races/[raceId]/image': 'owner-or-admin',
  'PATCH /api/races/[raceId]/tiers': 'owner-or-admin',
} as const satisfies Record<string, ApiAuthorization>;

export const PUBLIC_API_REASONS = {
  'GET /api/brands/report': 'Downloads a public demonstration campaign report generated from sample data.',
  'POST /api/event-locations': 'Returns coordinates for public calendar locations.',
  'GET /api/events': 'Returns paginated public calendar event data.',
  'GET /api/events/[eventId]/tracks': 'Returns published route geometry for a public calendar event.',
  'POST /api/events/favorites': 'Returns public event data for locally stored favorites.',
  'GET /api/health': 'Exposes operational health data without protected records.',
  'GET /api/me': 'Reports anonymous users as non-admin without exposing identity data.',
} as const satisfies Partial<
  Record<keyof typeof API_AUTHORIZATION_POLICY, string>
>;

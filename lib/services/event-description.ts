import { createOpenRouterClient } from '@/lib/integrations/openrouter/client';
import { runEventDescriptionAgent } from '@/lib/integrations/openrouter/event-description';
import { traceAiWorkflow } from '@/lib/integrations/langfuse/tracing';
import type { OpenRouterScrapeModelId } from '@/lib/integrations/openrouter/scrape-models';
import { crawlSite } from '@/lib/services/crawl';
import { getEventByIdForAdmin } from '@/lib/db/events';
import { updateEventDescriptionForAdmin } from '@/lib/db/events';
import { ValidationError } from '@/lib/errors';
import { revalidateEventPages } from '@/lib/cache/revalidation';
import type { EventDescriptionDraftResult } from '@/types/event-description.types';
import type { TrailEventDetail } from '@/types/event.types';

export const DEFAULT_EVENT_DESCRIPTION_MODEL: OpenRouterScrapeModelId =
  'openai/gpt-5.4-mini';

export function sanitizeEventDescription(description: unknown): {
  value: string | null;
  error: string | null;
} {
  if (description === null || description === undefined) {
    return { value: null, error: null };
  }

  if (typeof description !== 'string') {
    return { value: null, error: 'Invalid description' };
  }

  const trimmed = description.trim();
  if (trimmed.length === 0) {
    return { value: null, error: null };
  }

  if (trimmed.length < 100) {
    return { value: null, error: 'Description is too short' };
  }

  if (trimmed.length > 1000) {
    return { value: null, error: 'Description is too long' };
  }

  return { value: trimmed, error: null };
}

export async function updateEventDescription(
  eventId: string,
  description: string | null,
) {
  const result = sanitizeEventDescription(description);
  if (result.error) {
    throw new ValidationError(result.error, 400);
  }

  const event = await updateEventDescriptionForAdmin(eventId, result.value);
  revalidateEventPages(event.slug, 'event-description-update');
  return event;
}

function buildAgentInput(
  eventDetail: TrailEventDetail,
  markdown: string,
): string {
  return [
    '# Primary event to describe',
    `Event name: ${eventDetail.event.name}`,
    '',
    '# Scraped markdown',
    markdown,
  ].join('\n');
}

export async function generateEventDescriptionDraft(
  eventId: string,
  model: OpenRouterScrapeModelId = DEFAULT_EVENT_DESCRIPTION_MODEL,
): Promise<EventDescriptionDraftResult> {
  const eventDetail = await getEventByIdForAdmin(eventId);

  if (!eventDetail) {
    throw new ValidationError('Event not found', 404);
  }

  const websiteUrl = eventDetail.event.websiteUrl?.trim();
  if (!websiteUrl) {
    throw new ValidationError('Event website URL is required', 422);
  }

  const scrape = await crawlSite(websiteUrl);
  const client = createOpenRouterClient();
  const agentResult = await traceAiWorkflow(
    {
      name: 'generate-event-description',
      input: { eventName: eventDetail.event.name, websiteUrl },
      metadata: { model },
      output: (result) => ({
        descriptionLength: result.description?.length ?? 0,
        status: result.errorMessage ? 'partial' : 'completed',
      }),
      tags: ['feature:event-description', 'provider:openrouter'],
    },
    () => runEventDescriptionAgent(
      client,
      buildAgentInput(eventDetail, scrape.markdown),
      model,
    ),
  );

  const descriptionResult = sanitizeEventDescription(agentResult.description);
  const description = descriptionResult.value;

  if (!description) {
    return {
      eventId: eventDetail.event.id,
      eventName: eventDetail.event.name,
      eventSlug: eventDetail.event.slug,
      websiteUrl,
      description: '',
      errorMessage:
        descriptionResult.error ??
        agentResult.errorMessage ??
        'No se pudo generar una descripción útil.',
      markdown: scrape.markdown,
      rawModelOutput: agentResult.rawModelOutput,
      usage: agentResult.usage,
      pageStats: scrape.pageStats,
    };
  }

  return {
    eventId: eventDetail.event.id,
    eventName: eventDetail.event.name,
    eventSlug: eventDetail.event.slug,
    websiteUrl,
    description,
    errorMessage: null,
    markdown: scrape.markdown,
    rawModelOutput: agentResult.rawModelOutput,
    usage: agentResult.usage,
    pageStats: scrape.pageStats,
  };
}

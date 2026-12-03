import { getWorkflowMetadata } from 'workflow';
import { start } from 'workflow/api';
import {
  claimPublicationJob,
  completeEventImportDraftTranslationJobItem,
  createEventImportDraftTranslationJob,
  failEventImportDraftTranslationJobItem,
  failPublicationJob,
  getEventImportDraftTranslationJob,
  getEventImportDraftTranslationJobSnapshot,
  getPendingEventImportDraftTranslationJobItems,
  markEventImportDraftTranslationJobItemRunning,
  publishEventImportDraftWithTranslations,
  retryPendingPublicationDispatch,
} from '@/lib/db/event-import-draft-translation-jobs';
import {
  generateValidatedEventTranslation,
  MAX_EVENT_TRANSLATION_ATTEMPTS,
} from '@/lib/services/event-translation-generation';
import {
  revalidateEventPages,
  revalidatePublicListingPages,
} from '@/lib/cache/revalidation';
import type {
  EventImportDraftPublication,
  EventImportDraftPublicationStatus,
} from '@/types/event-import-draft-translation.types';
import type { EventTranslationLocale } from '@/types/event-translation.types';

interface EventImportDraftPublicationWorkflowInput {
  jobId: string;
}

function hasExactlyTwoParagraphs(value: string): boolean {
  return value
    .split(/\n\s*\n/)
    .filter((paragraph) => paragraph.trim().length > 0).length === 2;
}

// A pending job can be dispatched again once its previous dispatch window expires.
function dispatchCutoff(): string {
  return new Date(Date.now() - 60_000).toISOString();
}

export async function startEventImportDraftPublication(
  draftId: string,
): Promise<EventImportDraftPublication> {
  const { publication, created } = await createEventImportDraftTranslationJob(draftId);
  if (publication.status !== 'pending') return publication;

  if (created || await retryPendingPublicationDispatch(publication.jobId, dispatchCutoff())) {
    // The runner owns the state transition. A dispatch error can occur after enqueue.
    await start(eventImportDraftPublicationWorkflow, [{ jobId: publication.jobId }]);
  }
  return publication;
}

export async function getEventImportDraftPublicationStatus(
  jobId: string,
): Promise<EventImportDraftPublicationStatus | null> {
  const snapshot = await getEventImportDraftTranslationJobSnapshot(jobId);
  if (!snapshot) return null;

  return {
    ...snapshot,
    canRetry: snapshot.job.status === 'pending' && Date.parse(snapshot.job.updatedAt) < Date.parse(dispatchCutoff()),
  };
}

async function markJobRunningStep(jobId: string): Promise<boolean> {
  'use step';

  return claimPublicationJob(jobId, getWorkflowMetadata().workflowRunId);
}

async function getJobStep(jobId: string) {
  'use step';

  const job = await getEventImportDraftTranslationJob(jobId);
  if (!job) throw new Error('Draft publication not found');
  return job;
}

async function getPendingItemsStep(jobId: string) {
  'use step';

  return getPendingEventImportDraftTranslationJobItems(jobId);
}

async function processItemStep(input: {
  itemId: string;
  locale: EventTranslationLocale;
  source: string;
}): Promise<{ locale: EventTranslationLocale; description: string }> {
  'use step';

  await markEventImportDraftTranslationJobItemRunning(input.itemId);
  try {
    const result = await generateValidatedEventTranslation({
      source: input.source,
      locale: input.locale,
    });
    await completeEventImportDraftTranslationJobItem({
      itemId: input.itemId,
      attempts: result.attempts,
      description: result.description,
    });
    return { locale: input.locale, description: result.description };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown translation error';
    await failEventImportDraftTranslationJobItem({
      itemId: input.itemId,
      attempts: MAX_EVENT_TRANSLATION_ATTEMPTS,
      error: message,
    });
    throw error;
  }
}

async function publishStep(input: {
  jobId: string;
  translations: Array<{ locale: EventTranslationLocale; description: string }>;
}): Promise<{ eventId: string; eventSlug: string }> {
  'use step';

  return publishEventImportDraftWithTranslations(input);
}

async function revalidatePublishedEventStep(slug: string): Promise<void> {
  'use step';

  revalidatePublicListingPages('event-import-publication');
  revalidateEventPages(slug, 'event-import-publication');
}

async function failJobStep(jobId: string, error: string): Promise<void> {
  'use step';

  await failPublicationJob(jobId, error);
}

export async function eventImportDraftPublicationWorkflow(
  input: EventImportDraftPublicationWorkflowInput,
): Promise<void> {
  'use workflow';

  if (!await markJobRunningStep(input.jobId)) return;

  try {
    const job = await getJobStep(input.jobId);

    if (!job.sourceDescription || !hasExactlyTwoParagraphs(job.sourceDescription)) {
      throw new Error('Spanish description must contain exactly two paragraphs');
    }

    const items = await getPendingItemsStep(input.jobId);
    if (items.length !== 3) throw new Error('Draft publication translations are incomplete');

    const results = await Promise.allSettled(items.map((item) => processItemStep({
      itemId: item.id,
      locale: item.locale,
      source: job.sourceDescription,
    })));
    const translations = results.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });

    const published = await publishStep({ jobId: input.jobId, translations });
    try {
      await revalidatePublishedEventStep(published.eventSlug);
    } catch (error) {
      console.error('Failed to revalidate published event', {
        jobId: input.jobId,
        slug: published.eventSlug,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Draft publication failed';
    console.error('Event import draft publication failed', { jobId: input.jobId, error: message });
    await failJobStep(input.jobId, message);
    throw error;
  }
}

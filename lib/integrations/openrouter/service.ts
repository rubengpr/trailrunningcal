import type { EventRefreshContext } from '@/types/event-draft.types';
import { MarkdownTooLongError, MarkdownTooShortError } from '@/lib/errors';
import { traceAiWorkflow } from '@/lib/integrations/langfuse/tracing';
import { createOpenRouterClient } from '@/lib/integrations/openrouter/client';
import {
  runMarkdownAgent,
  runImagesAgent,
} from '@/lib/integrations/openrouter/agents';
import type { OpenRouterServiceResult } from '@/lib/integrations/openrouter/agents';
import { checkDescriptionLang } from '@/lib/integrations/openrouter/description-language';
import { checkDescriptionFormat } from '@/lib/integrations/openrouter/description-format';
import { filterRaceDates } from '@/lib/integrations/openrouter/filter-race-dates';
import { recoverMissingRaceTiers } from '@/lib/integrations/openrouter/race-tier-recovery';
import type {
  OpenRouterScrapeModelId,
  OpenRouterVisionModelId,
} from '@/lib/integrations/openrouter/scrape-models';

const MIN_MARKDOWN_LENGTH = 1000;
const MAX_MARKDOWN_LENGTH = 300_000;

function validateMarkdownLength(markdown: string): void {
  if (markdown.length < MIN_MARKDOWN_LENGTH) {
    throw new MarkdownTooShortError(markdown);
  }
  if (markdown.length > MAX_MARKDOWN_LENGTH) {
    throw new MarkdownTooLongError(markdown);
  }
}

export async function extractFromMarkdown(
  markdown: string,
  model: OpenRouterScrapeModelId,
  refreshContext?: EventRefreshContext,
): Promise<OpenRouterServiceResult> {
  validateMarkdownLength(markdown);
  return traceAiWorkflow(
    {
      name: 'extract-races-from-markdown',
      input: { markdownLength: markdown.length },
      metadata: { inputType: 'markdown', model },
      output: (result) => ({
        eventFound: result.event !== null,
        raceCount: result.races.length,
        status: result.errorMessage ? 'partial' : 'completed',
      }),
      tags: ['feature:race-import', 'provider:openrouter'],
    },
    async () => {
      const client = createOpenRouterClient();
      const result = refreshContext
        ? await runMarkdownAgent(client, markdown, model, refreshContext)
        : await runMarkdownAgent(client, markdown, model);
      if (result.cancelled) return result;
      const tierChecked = await recoverMissingRaceTiers(client, markdown, result);
      const languageChecked = await checkDescriptionLang(client, tierChecked);
      const formatChecked = await checkDescriptionFormat(client, languageChecked);
      return filterRaceDates(formatChecked, refreshContext?.latestRaceDate);
    },
  );
}

export async function extractFromImages(
  images: string[],
  model: OpenRouterVisionModelId,
): Promise<OpenRouterServiceResult> {
  return traceAiWorkflow(
    {
      name: 'extract-races-from-images',
      input: { imageCount: images.length },
      metadata: { inputType: 'images', model },
      output: (result) => ({
        eventFound: result.event !== null,
        raceCount: result.races.length,
        status: result.errorMessage ? 'partial' : 'completed',
      }),
      tags: ['feature:race-import', 'provider:openrouter'],
    },
    async () => {
      const client = createOpenRouterClient();
      const result = await runImagesAgent(client, images, model);
      const languageChecked = await checkDescriptionLang(client, result);
      const formatChecked = await checkDescriptionFormat(client, languageChecked);
      return filterRaceDates(formatChecked);
    },
  );
}

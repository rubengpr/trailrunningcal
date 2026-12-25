import { isHttpUrl } from '@/lib/validation';
import { assertRequestBody, parseUuidParam, ValidationError } from '@/app/api/request-validation';

export function parseDraftCreateInput(body: unknown): {
  sourceUrl: string | null;
  batchItemId: string | null;
} {
  assertRequestBody(body);
  const { sourceUrl, batchItemId } = body;
  if (sourceUrl != null && (typeof sourceUrl !== 'string' || !isHttpUrl(sourceUrl))) {
    throw new ValidationError('Invalid source URL', 400);
  }
  if (batchItemId != null && typeof batchItemId !== 'string') {
    throw new ValidationError('Invalid batch item ID', 400);
  }
  return {
    sourceUrl: sourceUrl ?? null,
    batchItemId: batchItemId == null ? null : parseUuidParam(batchItemId, 'batch item ID'),
  };
}

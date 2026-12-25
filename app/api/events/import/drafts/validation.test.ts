import { describe, expect, it } from 'vitest';
import { parseDraftCreateInput } from './validation';

describe('parseDraftCreateInput', () => {
  it.each(['a'.repeat(36), '-'.repeat(36), 42])('rejects invalid batch item ID %j', (batchItemId) => {
    expect(() => parseDraftCreateInput({ batchItemId })).toThrow('Invalid batch item ID');
  });

  it('requires web links for draft sources', () => {
    expect(() => parseDraftCreateInput({ sourceUrl: 'file:///event' })).toThrow('Invalid source URL');
  });

  it('allows drafts without a batch item', () => {
    expect(parseDraftCreateInput({}).batchItemId).toBeNull();
  });
});

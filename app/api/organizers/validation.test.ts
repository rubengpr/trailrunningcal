import { describe, expect, it } from 'vitest';
import { parseOrganizerInput } from './validation';

describe('parseOrganizerInput', () => {
  it.each(['organizationWebsite', 'facebookUrl', 'instagramUrl', 'youtubeUrl', 'tiktokUrl'])(
    'rejects non-web links in %s', (field) => {
      expect(() => parseOrganizerInput({
        organizationName: 'Trail Club',
        [field]: 'mailto:info@example.com',
      })).toThrow('Invalid input');
    },
  );
});

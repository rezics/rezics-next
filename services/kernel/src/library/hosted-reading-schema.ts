import { t } from 'elysia';
import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import { HOSTED_READING_UUID } from './hosted-reading-validate.ts';

export const hostedReadingId = t.String({ pattern: HOSTED_READING_UUID.source });
export const hostedReadingDigest = t.String({ pattern: '^[0-9a-f]{64}$' });
export const hostedReadingBodyLanguage = t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH });

export const hostedProgressSourceFields = {
  catalogueId: hostedReadingId,
  publicationRevisionId: hostedReadingId,
  occurrenceId: hostedReadingId,
  bodyLanguage: t.Optional(hostedReadingBodyLanguage),
  targetPostId: hostedReadingId,
  targetRevisionId: hostedReadingId,
  targetSha256: hostedReadingDigest,
};

import { Type as t, type TProperties } from 'typebox';
import { MAX_LANGUAGE_KEY_LENGTH } from '@rezics/definitions/language';
import { HOSTED_READING_POSITION_BLOCK_MAX } from './contract/hosted-reading.ts';
import { HOSTED_READING_UUID } from './hosted-reading-validate.ts';

const closed = { additionalProperties: false } as const;
export const hostedReadingId = t.String({ minLength: 36, maxLength: 36, pattern: HOSTED_READING_UUID.source });
export const hostedReadingDigest = t.String({ minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' });
export const hostedReadingBodyLanguage = t.String({ minLength: 1, maxLength: MAX_LANGUAGE_KEY_LENGTH });

/** Close each complete address, including any operation-specific fields. */
export function hostedChapterAddressSchema<P extends TProperties>(extra: P) {
  const fields = {
    catalogueId: hostedReadingId,
    publicationRevisionId: hostedReadingId,
    occurrenceId: hostedReadingId,
    bodyLanguage: t.Optional(hostedReadingBodyLanguage),
    targetRevisionId: hostedReadingId,
    targetSha256: hostedReadingDigest,
    ...extra,
  };
  return t.Union([
    t.Object({ ...fields, targetPostId: hostedReadingId }, closed),
    t.Object({ ...fields, targetDocumentId: hostedReadingId }, closed),
  ]);
}

export const hostedPassageAddress = hostedChapterAddressSchema({
  documentPosition: t.Object(
    {
      blockId: t.String({ minLength: 1, maxLength: HOSTED_READING_POSITION_BLOCK_MAX }),
      offset: t.Literal(0),
    },
    closed,
  ),
});

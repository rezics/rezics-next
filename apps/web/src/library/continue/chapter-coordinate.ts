import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';

const textKey = v.pipe(
  v.string(),
  v.maxLength(160),
  v.check((value) => {
    const [kind, source, revision, digest, ...extra] = value.split('/');
    return (
      !extra.length &&
      (kind === 'document' || kind === 'post') &&
      v.is(hostedId, source) &&
      v.is(hostedId, revision) &&
      !!digest &&
      /^[0-9a-f]{64}$/.test(digest)
    );
  }),
);

// A mark follows this exact text. A named order also pins the publication it came from.
export const markedChapter = v.strictObject({
  subjectId: hostedId,
  catalogueId: hostedId,
  occurrence: hostedId,
  body: textKey,
  language: v.optional(
    v.pipe(
      v.string(),
      v.maxLength(64),
      v.check((value) => canonicalLanguageKey(value) === value),
    ),
  ),
});

export const orderedChapter = v.strictObject({
  ...markedChapter.entries,
  expected: v.strictObject({ release: hostedId, structure: hostedId }),
});

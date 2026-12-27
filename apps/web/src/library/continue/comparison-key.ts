import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import { passageBookmarkPosition } from '../../books/reader/passage-bookmarks';

export const passageKey = v.strictObject({ catalogueId: hostedId, publicationRevisionId: hostedId, id: hostedId });

// Omit the block when reading the bookmark itself. Only the account bookmark identifies the chapter.
export const comparisonKey = v.strictObject({
  ...passageKey.entries,
  blockId: v.exactOptional(passageBookmarkPosition.entries.blockId),
});
export type ComparisonKey = v.InferOutput<typeof comparisonKey>;

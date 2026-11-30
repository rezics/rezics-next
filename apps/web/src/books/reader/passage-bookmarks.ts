import * as v from 'valibot';
import { checkpointAddressSchema } from './checkpoint-api';
import { hostedId } from './native-api';
import type { BookChapterPage } from './source';

export const passageBookmarkNameLimit = 96;
export const passageBookmarkName = v.pipe(v.string(), v.minLength(1), v.maxLength(passageBookmarkNameLimit));
export const passageBookmarkPosition = v.strictObject({
  blockId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  offset: v.literal(0),
});
export const passageBookmarkChapter = v.omit(checkpointAddressSchema, ['documentPosition']);
export const passageBookmarkAddress = v.strictObject({
  ...passageBookmarkChapter.entries,
  documentPosition: passageBookmarkPosition,
});
const item = v.strictObject({ id: hostedId, name: passageBookmarkName, address: passageBookmarkAddress });
const list = v.strictObject({ state: v.literal('ready'), rows: v.pipe(v.array(item), v.maxLength(32)) });

export type PassageBookmarkAddress = v.InferOutput<typeof passageBookmarkAddress>;
export type PassageBookmarkChapter = v.InferOutput<typeof passageBookmarkChapter>;
export type PassageBookmark = v.InferOutput<typeof item>;

export function passageBookmarkChapterOf(page: BookChapterPage): PassageBookmarkChapter | null {
  const { publication, selection } = page.address;
  if (!publication.releaseRevisionId) return null;
  return {
    catalogueId: publication.id,
    publicationRevisionId: publication.releaseRevisionId,
    occurrenceId: selection.occurrenceId,
    ...(selection.bodyLanguage === undefined ? {} : { bodyLanguage: selection.bodyLanguage }),
    targetPostId: selection.body.postId,
    targetRevisionId: selection.body.revisionId,
    targetSha256: selection.body.sha256,
  };
}

export function readChapterPassageBookmarks(input: unknown, chapter: PassageBookmarkChapter): PassageBookmark[] | null {
  const parsed = v.safeParse(list, input);
  if (!parsed.success) return null;
  const { rows } = parsed.output;
  if (
    rows.some(
      ({ address }) =>
        address.catalogueId !== chapter.catalogueId || address.publicationRevisionId !== chapter.publicationRevisionId,
    )
  )
    return null;
  return rows.filter(
    ({ address }) =>
      address.occurrenceId === chapter.occurrenceId &&
      (address.bodyLanguage === undefined || address.bodyLanguage === chapter.bodyLanguage) &&
      address.targetPostId === chapter.targetPostId &&
      address.targetRevisionId === chapter.targetRevisionId &&
      address.targetSha256 === chapter.targetSha256,
  );
}

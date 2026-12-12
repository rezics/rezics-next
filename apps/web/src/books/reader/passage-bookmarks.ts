import * as v from 'valibot';
import { nativeBodyTarget } from './languages';
import { readingAddressSchema, sameReadingTarget } from './checkpoint-api';
import { hostedId } from './native-api';
import type { BookChapterPage } from './source';

export const passageBookmarkNameLimit = 96;
export const passageBookmarkName = v.pipe(v.string(), v.minLength(1), v.maxLength(passageBookmarkNameLimit));
export const passageBookmarkPosition = v.strictObject({
  blockId: v.pipe(v.string(), v.minLength(1), v.maxLength(128)),
  offset: v.literal(0),
});
export const passageBookmarkChapter = readingAddressSchema({});
export const passageBookmarkAddress = readingAddressSchema({ documentPosition: passageBookmarkPosition });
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
    ...nativeBodyTarget(selection.body),
  };
}

/** An untagged passage belongs to the canonical body, even if a translation uses the same revision. */
export function samePassageChapter(left: PassageBookmarkChapter, right: PassageBookmarkChapter): boolean {
  return (
    left.catalogueId === right.catalogueId &&
    left.publicationRevisionId === right.publicationRevisionId &&
    left.occurrenceId === right.occurrenceId &&
    left.bodyLanguage === right.bodyLanguage &&
    sameReadingTarget(left, right)
  );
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
  return rows.filter(({ address }) => samePassageChapter(address, chapter));
}

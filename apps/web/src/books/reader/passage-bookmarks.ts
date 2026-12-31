import * as v from 'valibot';
import { nativeBodyTarget } from './languages';
import { checkpointBody, readingAddressSchema, sameReadingTarget, type CheckpointView } from './checkpoint-api';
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

/** Resolve the canonical language without copying the private checkpoint position into the chapter. */
export function checkpointPassageChapter({
  address,
  resume,
}: Extract<CheckpointView, { state: 'saved' }>): PassageBookmarkChapter | null {
  if (resume.availability !== 'available') return null;
  const { catalogueId, publicationRevisionId, occurrenceId } = address;
  const bodyLanguage = address.bodyLanguage ?? resume.canonicalLanguage;
  return {
    catalogueId,
    publicationRevisionId,
    occurrenceId,
    ...(bodyLanguage === undefined ? {} : { bodyLanguage }),
    ...nativeBodyTarget(checkpointBody(address)),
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

export function readEditionPassageBookmarks(
  input: unknown,
  chapter: Pick<PassageBookmarkChapter, 'catalogueId' | 'publicationRevisionId'>,
): PassageBookmark[] | null {
  const parsed = v.safeParse(list, input);
  if (!parsed.success) return null;
  const { rows } = parsed.output;
  if (
    new Set(rows.map(({ id }) => id)).size !== rows.length ||
    rows.some(
      ({ address }) =>
        address.catalogueId !== chapter.catalogueId || address.publicationRevisionId !== chapter.publicationRevisionId,
    )
  )
    return null;
  return rows;
}

/** Only the active chapter's rows may carry a block position in the list. */
export function passageBookmarkList(bookmarks: PassageBookmark[], chapter: PassageBookmarkChapter) {
  const rows: PassageBookmark[] = [];
  const elsewhere: { id: string; name: string }[] = [];
  for (const bookmark of bookmarks) {
    if (samePassageChapter(bookmark.address, chapter)) rows.push(bookmark);
    else elsewhere.push({ id: bookmark.id, name: bookmark.name });
  }
  return { rows, elsewhere };
}

export function readChapterPassageBookmarks(input: unknown, chapter: PassageBookmarkChapter): PassageBookmark[] | null {
  const bookmarks = readEditionPassageBookmarks(input, chapter);
  return bookmarks && passageBookmarkList(bookmarks, chapter).rows;
}

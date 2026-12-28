import * as v from 'valibot';
import type { Row } from './project';
import { inlineMarkers, line } from './render';

export const chapterLimit = 12;
export const useLimit = 60;
export const titleLimit = 48;

const chapter = v.strictObject({
  title: v.pipe(
    v.string(),
    v.maxLength(titleLimit),
    v.check((title) => title.isWellFormed() && title === line(title)),
  ),
  // One-based passage numbers in this project's private list, never catalogue IDs or display markers.
  passages: v.pipe(v.array(v.pipe(v.number(), v.safeInteger(), v.minValue(1))), v.maxLength(useLimit)),
});

export type Chapter = v.InferOutput<typeof chapter>;
export const chaptersSchema = v.exactOptional(
  v.pipe(
    v.array(chapter),
    v.minLength(1),
    v.maxLength(chapterLimit),
    v.check((chapters) => {
      const count = chapters.reduce((total, item) => total + item.passages.length, 0);
      return count > 0 && count <= useLimit;
    }),
  ),
);

export function orderOf(rows: readonly Row[], chapters?: Chapter[]) {
  if (!chapters) return rows.map((_, i) => i);
  return chapters.flatMap((chapter) =>
    chapter.passages.map((position) => {
      if (position > rows.length) throw new Error('Missing chapter passage');
      return position - 1;
    }),
  );
}

/** Keep each placement attached to the same row when arranging the reusable list. */
export function remapChapters(chapters: Chapter[], before: Row[], after: Row[]) {
  return chapters.map(({ title, passages }) => ({
    title,
    passages: passages.map((position) => {
      const target = after.indexOf(before[position - 1]!);
      if (target < 0) throw new Error('Cannot remove a cited passage');
      return target + 1;
    }),
  }));
}

export function chapterMarkers(rows: readonly Row[], chapters?: Chapter[]) {
  const order = orderOf(rows, chapters);
  const markers = inlineMarkers(order.map((index) => rows[index]!));
  return order.map((index, i) => ({ index, ...markers[i]! }));
}

/** A passage has one marker even when the writer used it several times. */
export function passageMarkers(rows: readonly Row[], chapters?: Chapter[]) {
  const markers = chapterMarkers(rows, chapters);
  return rows.map((_, index) => markers.find((item) => item.index === index));
}

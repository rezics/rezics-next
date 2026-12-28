import type { Locale } from '../../paraglide/runtime.js';
import { csrfHeaders } from '../../session/browser-state';
import { readChapterWindow, type ChapterWindow, type QueueChapter } from './chapter-queue-read';
import type { CheckpointWork } from './hosted-checkpoint-source';

export const orderLimit = 8;

type Edition = Extract<ChapterWindow, { state: 'ready' }>['edition'];
// This is a locator for a fresh, private read. No titles, links, chapter content or saved passages survive a visit.
export type ReadingPick = {
  subjectId: string;
  revision: string;
  catalogueId: string;
  language: string | undefined;
  expected: Edition;
  direction: 'next' | 'previous';
  cursor: string | undefined;
  occurrence: string;
  body: string;
};
export type ReadingOrder = {
  items: readonly ReadingPick[];
  mode: 'browse' | 'choose' | 'review';
  opened?: ReadingPick;
};
export const emptyOrder: ReadingOrder = { items: [], mode: 'browse' };

export function samePick(a: ReadingPick, b: ReadingPick) {
  return (
    a.subjectId === b.subjectId &&
    a.revision === b.revision &&
    a.catalogueId === b.catalogueId &&
    a.language === b.language &&
    a.expected.release === b.expected.release &&
    a.expected.structure === b.expected.structure &&
    a.occurrence === b.occurrence &&
    a.body === b.body
  );
}

export function windowKey(pick: ReadingPick) {
  const { subjectId, revision, expected, direction, cursor } = pick;
  return JSON.stringify([subjectId, revision, expected.release, expected.structure, direction, cursor]);
}

export type Admission =
  | { state: 'ready'; chapter: QueueChapter; work?: CheckpointWork }
  | { state: 'changed' | 'unavailable' };

export async function orderWindow(
  pick: ReadingPick,
  viewer: string,
  locale: Locale,
  signal: AbortSignal,
): Promise<ChapterWindow> {
  const { subjectId, revision, expected, direction, cursor } = pick;
  try {
    return await readChapterWindow({
      data: { viewer, locale, subjectId, revision, expected, direction, ...(cursor && { cursor }), withWork: true },
      headers: csrfHeaders(),
      signal,
    });
  } catch {
    return { state: 'unavailable' };
  }
}

export function admittedPick(pick: ReadingPick, page: ChapterWindow): Admission {
  if (page.state === 'unavailable') return { state: 'unavailable' };
  if (
    page.state !== 'ready' ||
    page.catalogueId !== pick.catalogueId ||
    page.language !== pick.language ||
    page.edition.release !== pick.expected.release ||
    page.edition.structure !== pick.expected.structure
  )
    return { state: 'changed' };
  const chapter = [page.saved, ...page.items].find((row) => row?.occurrence === pick.occurrence);
  if (!chapter || chapter.body !== pick.body) return { state: 'changed' };
  return { state: 'ready', chapter, ...(page.work && { work: page.work }) };
}

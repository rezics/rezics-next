import type { BookCandidate, BookPlanChange, BookShelfPage } from '@rezics/client/reading-shelf';
import type { ReadNextChange, ReadNextPage } from '@rezics/client/read-next';

export type ShelfChoice = { view: 'books'; subjectId?: string } | { view: 'next' };
export type ShelfChange = ReadNextChange | BookPlanChange;

export type ShelfWindow =
  | (BookShelfPage & { view: 'books'; queueRevision: number | null })
  | (ReadNextPage & { view: 'next'; books: BookCandidate[]; move: boolean; remove: boolean });

export type ShelfPort = {
  current: () => boolean;
  can: (action: ShelfChange['action']) => boolean;
  load: (cursor: string | undefined, signal: AbortSignal) => Promise<ShelfWindow>;
  send: (input: ShelfChange) => Promise<'saved' | 'changed' | 'unknown'>;
};

export function shelfBooksHref(locale: string, choice: ShelfChoice) {
  const query = choice.view === 'next' ? '?view=next' : choice.subjectId ? '?subjectId=' + choice.subjectId : '';
  return '/' + locale + '/library/books' + query;
}

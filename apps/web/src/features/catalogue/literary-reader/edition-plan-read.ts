import { chapterQuery, noFilters, type ChapterBook } from '../../../books/reader/chapter-discovery';
import { contentsPreviewSize } from '../../../books/reader/contents-disclosure';
import { readChapterMatches } from '../../../books/reader/subject-contents-read';
import type { Locale } from '../../../paraglide/runtime.js';
import { csrfHeaders } from '../../../session/browser-state';
import { editionEntries } from './edition-entries';
import { sameEntry, selectionLimit, type EditionPoint } from './edition-selection';

type Window = { book: ChapterBook; cursor: string | null };

/** A highlighted Chapter can occur several times. Only its holder and placement identify a stop. */
export async function readEditionPlan(
  books: ChapterBook[],
  points: EditionPoint[],
  locale: Locale,
  signal: AbortSignal,
) {
  if (books.length !== 2 || books[0]!.id === books[1]!.id || books[0]!.context !== books[1]!.context) return null;
  const windows = new Map<string, Window>();
  const selected = new Set<string>();
  for (const book of books) {
    const side = points.filter((point) => point.holder === book.id);
    if (!side.length || side.length > selectionLimit) return null;
    for (const { statement, cursor } of side) {
      selected.add(JSON.stringify([book.id, statement]));
      windows.set(JSON.stringify([book.id, cursor]), { book, cursor });
    }
  }
  if (selected.size !== points.length) return null;

  // Each pick carries the cursor of its actual data page, after any preparation responses.
  const pages = await Promise.all(
    Array.from(windows.values(), async ({ book, cursor }) => {
      const page = await readChapterMatches({
        headers: csrfHeaders(),
        data: {
          id: book.id,
          locale,
          publicCatalogue: true,
          viewer: null,
          query: {
            ...chapterQuery(book, { kind: 'catalogue' }, noFilters),
            limit: contentsPreviewSize,
            ...(cursor && { cursor }),
          },
        },
        signal,
      });
      if (!page || 'preparing' in page || (page.next && page.next === cursor))
        throw new Error('Chapter index unavailable');
      return { book, cursor, page };
    }),
  );
  // Check the raw occurrences before the directory collapses duplicate statements for display.
  const rows = pages.flatMap(({ book, cursor, page }) => page.items.map((item) => ({ book, cursor, item })));
  const entries = books.flatMap((book) =>
    editionEntries(book, {
      rows: rows.filter((row) => row.book === book),
      labels: pages.flatMap((part) => (part.book === book ? part.page.labels : [])),
    }),
  );
  return points.map((point) => {
    const matches = rows.filter(
      ({ book, item }) => book.id === point.holder && item.placement.statement === point.statement,
    );
    if (matches.length !== 1 || matches[0]?.cursor !== point.cursor) return null;
    return entries.find((entry) => sameEntry(point, entry)) ?? null;
  });
}

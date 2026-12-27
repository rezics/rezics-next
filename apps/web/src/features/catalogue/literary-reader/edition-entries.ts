import type { ChapterSearchPage } from '@rezics/client/chapter-discovery';
import { placementOrdinals } from '../../../books/reader/catalogue-chapters';
import { chapterAddress } from '../../../books/reader/catalogue-contents';
import type { ChapterBook } from '../../../books/reader/chapter-discovery';

export function editionEntries(
  book: ChapterBook | undefined,
  items: {
    rows: { item: ChapterSearchPage['items'][number]; cursor: string | null }[];
    labels: ChapterSearchPage['labels'];
  },
) {
  const labels = new Map(items.labels.map(({ id, label }) => [id, label]));
  const seen = new Set<string>();
  const entries = items.rows.flatMap(({ item, cursor }) => {
    const { chapter, placement, matched } = item;
    if (!book || placement.holder !== book.id || item.volume || seen.has(placement.statement)) return [];
    seen.add(placement.statement);
    const row = {
      id: chapter.id,
      label: chapter.label.value,
      lang: chapter.label.language,
      statement: placement.statement,
      position: placement.position,
    };
    return [
      {
        holder: book.id,
        edition: book.label,
        cursor,
        row,
        href: chapterAddress(row, book, book),
        kind: matched.placementKind ? labels.get(matched.placementKind) : undefined,
      },
    ];
  });
  const ordinals = placementOrdinals(entries.map(({ row }) => row));
  return entries.map((entry) => ({ ...entry, ordinal: ordinals.get(entry.row.statement) }));
}

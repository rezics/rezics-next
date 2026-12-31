import type { ReactNode } from 'react';
import { pickText } from '@rezics/composition';
import { BOOK_TAG_LIMIT } from '@rezics/filter';
import { BookCardTags } from '../features/feed/book-card-tags';
import { BookLength } from './book-length';
import type { ResultHit } from './results';

/** Only topics disclosed on this work can substantiate a direct filter match. */
export function bookResultTags(hit: ResultHit, locale: string, selected: readonly string[] = []) {
  if (hit.type !== 'schema:Book' || (hit.summary && (hit.summary.id !== hit.id || hit.summary.type !== hit.type)))
    return [];
  const keywords = hit.bookTags ?? hit.facts?.['schema:keywords'] ?? [];
  const genres = hit.facts?.['schema:genre'] ?? [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const genre of genres) {
    if (genre.kind !== 'item') continue;
    ids.add(genre.id);
    labels.add(pickText(genre.labels, locale).text.trim());
  }
  return keywords
    .filter((tag) => tag.kind === 'item')
    .map(({ id, labels }) => ({ id, ...pickText(labels, locale), matched: selected.includes(id) }))
    .sort((a, b) => Number(b.matched) - Number(a.matched))
    .filter(({ id, text }) => {
      const label = text.trim();
      if (!label || ids.has(id) || labels.has(label)) return false;
      ids.add(id);
      labels.add(label);
      return true;
    })
    .slice(0, BOOK_TAG_LIMIT);
}

type BookTags = ReturnType<typeof bookResultTags>;

export function BookResultFooter({
  genres,
  lengths,
  tags,
}: {
  genres: ReactNode[];
  lengths: readonly string[];
  tags: BookTags;
}) {
  return (
    <div
      className="flex w-full items-center gap-x-2 text-[13px] leading-5 [&_[data-slot=book-length]]:text-[13px]"
      data-slot="book-result-footer"
    >
      {(genres.length > 0 || lengths.length > 0) && (
        <div className="flex max-w-full flex-wrap items-baseline gap-x-1.5">
          {genres.length > 0 && (
            <span data-slot="member-list-row-facts" className="flex flex-wrap gap-x-2">
              {genres}
            </span>
          )}
          {genres.length > 0 && lengths.length > 0 && <span aria-hidden>·</span>}
          <BookLength lengths={lengths} />
        </div>
      )}
      {tags.length > 0 && <BookCardTags tags={tags} />}
    </div>
  );
}

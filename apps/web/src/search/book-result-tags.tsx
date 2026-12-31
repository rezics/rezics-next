import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { pickText } from '@rezics/composition';
import { BOOK_TAG_LIMIT } from '@rezics/filter';
import { Badge } from '@rezics/ui/shadcn/badge';
import { cn } from '@rezics/ui/utils';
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

/** Keep whole badges in the remaining space beside the recorded genre and length. */
function BookResultTags({ tags }: { tags: BookTags }) {
  const row = useRef<HTMLSpanElement>(null);
  const keys = tags.map(({ id }) => id).join(',');
  useLayoutEffect(() => {
    const group = row.current;
    if (!group) return;
    const badges = Array.from(group.children);
    const fit = () => {
      const gap = parseFloat(getComputedStyle(group).columnGap);
      let available = group.getBoundingClientRect().width;
      const widths = badges.map((badge) => badge.getBoundingClientRect().width);
      badges.forEach((badge, index) => {
        const width = widths[index]!;
        badge.toggleAttribute('data-collapsed', width > available);
        if (width <= available) available -= width + gap;
      });
      group.toggleAttribute('data-fitted', true);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(fit);
    sizes.observe(group);
    for (const badge of badges) sizes.observe(badge);
    return () => sizes.disconnect();
  }, [keys]);
  return (
    <span
      ref={row}
      data-slot="book-result-tags"
      className={cn(
        'pointer-events-none invisible relative flex h-5 min-w-0 flex-1 flex-wrap justify-end gap-1 overflow-hidden data-fitted:visible',
        tags[0]?.matched && 'min-w-[min(40%,5rem)]',
      )}
    >
      {tags.map(({ id, text, lang, matched }) => (
        <Badge
          key={id}
          lang={lang ?? undefined}
          dir="auto"
          data-book-tag={id}
          data-matched={matched || undefined}
          variant="secondary"
          className={cn(
            'w-max rounded-sm border-0 px-1 font-normal data-collapsed:invisible data-collapsed:absolute',
            matched
              ? 'bg-destination/10 font-medium text-destination forced-colors:underline'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {text}
        </Badge>
      ))}
    </span>
  );
}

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
      {tags.length > 0 && <BookResultTags tags={tags} />}
    </div>
  );
}

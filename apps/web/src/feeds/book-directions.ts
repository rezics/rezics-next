import { bookShelfSearch, type SidebarSettings } from '@rezics/client';
import { normalize, terms, validSignals, words } from '@rezics/client/feed-tuning';
import { parseDirection } from './tuning';
import { shelfSize, textPlan, type TextPlan, type TopicBook } from './topics';

/** Accept literal searches and positive directions. Never discard another instruction silently. */
export function bookDirection(input: string, locale: string): TextPlan[] | undefined {
  const parsed = parseDirection(input);
  if (
    parsed &&
    (parsed.less.length ||
      parsed.keep.length ||
      parsed.exclude ||
      parsed.caps ||
      parsed.allOf ||
      parsed.anyOf ||
      parsed.variety)
  )
    return;
  const queries = parsed?.more ?? terms(input);
  if (!queries.length || queries.length > 2 || !validSignals({ more: queries, less: [], keep: [], variety: false }))
    return;
  return queries.map((query) => textPlan(query, locale));
}

export function bookSearchChoices(settings: SidebarSettings) {
  const saved = (settings.searchFeeds ?? []).flatMap((feed) => {
    const selection = bookShelfSearch(feed.query);
    return selection?.kind === 'text'
      ? [{ title: feed.title, plan: textPlan(selection.query, selection.language) }]
      : [];
  });
  const rules = settings.feedTuning ?? [];
  const reserved = rules.flatMap((rule) => rule.homeOnly ?? []).map(normalize);
  const home =
    rules
      .find((rule) => rule.id === 'home')
      ?.more.filter((phrase) => !reserved.some((word) => normalize(phrase).includes(word))) ?? [];
  return { saved, home };
}

/** Spread repeated titles and similar openings across a bounded preview. No labels or inferred genres. */
function sampleBooks(books: TopicBook[], day: number) {
  if (!books.length) return books;
  // Space the first picks across the page and move them together each day.
  // Keep the remaining ranks for substitutions and the rest of a final page.
  const ranks = new Set<number>();
  let start = 0;
  for (let left = Math.min(shelfSize, books.length); left > 0; left--) {
    ranks.add(start);
    start += Math.floor((books.length - start) / left);
  }
  for (const rank of books.keys()) ranks.add(rank);
  const titles = new Set<string>();
  const openings = new Set<string>();
  const first: TopicBook[] = [],
    similar: TopicBook[] = [],
    repeats: TopicBook[] = [];
  for (const rank of ranks) {
    const book = books.at((day + rank) % books.length)!;
    const title = normalize(book.title);
    const opening = words(book.summary?.description?.value ?? '')
      .slice(0, 4)
      .join(' ');
    if (title && titles.has(title)) repeats.push(book);
    else if (opening && openings.has(opening)) similar.push(book);
    else first.push(book);
    titles.add(title);
    openings.add(opening);
  }
  return [...first, ...similar, ...repeats];
}

export type PreviewPosition = { cursor?: string; offset: number };

/** A sample starts fresh on the next native window. A text result retains the full ranked sequence.
 * When there is no next window, either can still show the remaining books on this one. */
export function bookPreview(
  books: TopicBook[],
  next: string | null,
  position: PreviewPosition | undefined,
  sampleDay?: number,
) {
  const ordered = sampleDay === undefined ? books : sampleBooks(books, sampleDay);
  const offset = position && position.offset < ordered.length ? position.offset : 0;
  const continuation = next && next !== position?.cursor ? { cursor: next, offset: 0 } : undefined;
  const more: PreviewPosition | undefined =
    (sampleDay === undefined || !continuation) && offset + shelfSize < ordered.length
      ? { ...position, offset: offset + shelfSize }
      : (continuation ?? (offset || position?.cursor ? { offset: 0 } : undefined));
  return { books: ordered.slice(offset, offset + shelfSize), more };
}

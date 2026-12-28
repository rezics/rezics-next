import type { FicItem } from '@rezics/operations/fic';
import { FicError, type FicShelf } from './shelf';

export type SavedLink<T> = { item: FicItem; postId: string; card: T | null };
type Boundary = [string | null, string, string, number] | [string];
type Summary<T> = { rows: SavedLink<T>[]; checked: number; unavailable: number; next?: string };

function normalized(text: string) {
  return text.normalize().toLowerCase().replace(/\s+/gu, ' ').trim();
}

/** Resume at an exact, still-linked version and post. A cursor is local to one in-memory search. */
export async function savedLinks<T extends { author: string | null; group: { title: string } }>(
  shelf: FicShelf,
  start: string | undefined,
  text: string,
  card: (postId: string) => Promise<T | null>,
  signal: AbortSignal,
): Promise<Summary<T>> {
  const first: Boundary | undefined = start ? JSON.parse(start) : undefined;
  let cursor = first?.[0] ?? undefined;
  let resume = first?.length === 4 ? first : undefined;
  const term = normalized(text);
  const page: Summary<T> = { rows: [], checked: 0, unavailable: 0 };
  const seen = new Set<string>();
  function current() {
    signal.throwIfAborted();
    if (!shelf.isCurrent()) throw new FicError('blocked');
  }
  // Six visible results, twelve live authority checks, or twenty-five sparse Library reads, whichever comes first.
  for (let count = 0; count < 25; count++) {
    current();
    if (cursor) seen.add(cursor);
    const { items, next } = await shelf.list(cursor ? { cursor } : {});
    current();
    if (next && seen.has(next)) throw new FicError('changed');
    for (const item of items) {
      if (resume && item.id !== resume[1]) continue;
      if (resume && item.revision !== resume[3]) throw new FicError('changed');
      for (const postId of item.postIds ?? []) {
        if (resume && postId !== resume[2]) continue;
        resume = undefined;
        if (page.rows.length === 6 || page.checked === 12) {
          page.next = JSON.stringify([cursor ?? null, item.id, postId, item.revision]);
          return page;
        }
        current();
        const entry = await card(postId);
        current();
        page.checked++;
        if (!entry) page.unavailable++;
        if (
          !term ||
          (entry && [entry.author, entry.group.title].some((value) => value && normalized(value).includes(term)))
        )
          page.rows.push({ item, postId, card: entry });
      }
      if (resume) throw new FicError('changed');
    }
    if (resume) throw new FicError('changed');
    if (!next) return page;
    if (page.rows.length === 6 || page.checked === 12 || count === 24) {
      page.next = JSON.stringify([next]);
      return page;
    }
    cursor = next;
  }
  return page;
}

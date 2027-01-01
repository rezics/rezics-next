import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { readWithin } from '../kernel/read-deadline';
import type { HistoricalReaderSource } from '../threads/historical-reader-provenance';
import {
  hostedOpeningVisibility,
  sameHostedViewer,
  type HostedOwnerBinding,
  type HostedOwnerInventory,
} from './hosted-contract';
import { hostedBookAnchor, type HostedInventoryVisit } from './hosted-inventory';
import { matchingTitles } from './manuscript-filter';
import type { Locale } from '../paraglide/runtime.js';

export type WorkFilter = {
  title: string;
  opening: 'any' | 'draft' | 'protected' | 'published' | 'changed';
};

type Boundary = { cursor: string | null; before: number; partial: boolean; empty?: boolean };
type Page = { page: HostedOwnerInventory; cursor: string | null };
type Location = { first: Boundary; previous: Boundary[] };
export type WorkRange = Location & {
  pages: Page[];
  issue?: 'stale' | 'unavailable' | undefined;
};

const windowPages = 5;
export const firstWorks = (): Location => ({
  first: { cursor: null, before: 0, partial: false },
  previous: [],
});

export function filterWorks(range: WorkRange, filter: WorkFilter, locale: Locale) {
  const { pages, first, previous } = range;
  const works = pages.flatMap(({ page }) => page.items);
  const matches = matchingTitles(works, filter.title, locale).filter(
    (book) =>
      filter.opening === 'any' ||
      (filter.opening === 'changed'
        ? book.threadId === null && book.openingChanged
        : hostedOpeningVisibility(book) === filter.opening),
  );
  const cursors = new Map(
    pages.flatMap(({ page, cursor }) => page.items.map((item) => [item.catalogueId, cursor] as const)),
  );
  const checked = works.length;
  const partial = first.partial || pages.some(({ page }) => page.scope.crossHome === 'partial');
  const cursor = pages.at(-1)?.page.nextCursor;
  const next =
    cursor && !range.issue
      ? {
          first: { cursor, before: first.before + checked, partial },
          previous: [...previous, { ...first, empty: !matches.length }].slice(-8),
        }
      : null;
  // Keep sparse cursors for cycle detection without sending Previous to a group known to be empty.
  const index = previous.findLastIndex((boundary) => !boundary.empty);
  const back = previous[index];
  return {
    works,
    matches,
    cursors,
    partial,
    checked,
    next,
    prior: back && { first: back, previous: previous.slice(0, index) },
  };
}

/** A step owns at most five metadata pages. Sparse pages still consume a read. */
export async function searchWorks(
  visit: HostedInventoryVisit,
  start: WorkRange,
  signal: AbortSignal,
  show: (range: WorkRange) => void,
  reuseOpening: boolean,
  until?: { filter: WorkFilter; locale: Locale },
) {
  const { first, previous } = start;
  const opening = reuseOpening ? visit.snapshot() : null;
  const pages = [...start.pages];
  const used = new Set([...previous, ...pages].map(({ cursor }) => cursor));
  const ids = new Set(pages.flatMap(({ page }) => page.items.map((item) => item.catalogueId)));
  const report = (issue?: WorkRange['issue']) => {
    if (!signal.aborted && visit.isCurrent()) show({ first, previous, pages: [...pages], ...(issue && { issue }) });
  };
  try {
    while (!signal.aborted && visit.isCurrent() && pages.length < windowPages) {
      const cursor = pages.length ? pages.at(-1)!.page.nextCursor : first.cursor;
      if (pages.length && !cursor) break;
      await nextVisibleRead(signal);
      if (signal.aborted || !visit.isCurrent()) return;
      const result =
        opening?.kind === 'ready' && opening.cursor === cursor
          ? { ok: true as const, value: opening.page }
          : await readWithin((signal) => visit.readWorks(cursor, signal), signal, 20_000);
      if (signal.aborted || !visit.isCurrent()) return;
      if (!result.ok) return report(result.error.kind === 'stale' ? 'stale' : 'unavailable');
      const page = result.value;
      used.add(cursor);
      if (page.nextCursor && used.has(page.nextCursor)) return report('stale');
      for (const book of page.items) {
        if (ids.has(book.catalogueId)) return report('stale');
        ids.add(book.catalogueId);
      }
      pages.push({ page, cursor });
      report();
      if (until && filterWorks({ first, previous, pages }, until.filter, until.locale).matches.length) break;
    }
  } catch {
    report('unavailable');
  }
}

type Return = Location & {
  filter: WorkFilter;
  id: string;
  binding: HostedOwnerBinding;
  generation: number;
  entry: string | undefined;
  release: () => void;
};

// The last deliberate selection in this tab. No book records, browser storage or query in a URL.
const returns = new WeakMap<HistoricalReaderSource, Return>();

export function forgetWork(visit: HostedInventoryVisit) {
  returns.get(visit.source)?.release();
  returns.delete(visit.source);
}

export function keepWork(
  visit: HostedInventoryVisit,
  { viewer, scope }: HostedOwnerInventory,
  filter: WorkFilter,
  { first, previous }: WorkRange,
  id: string,
  entry: string | undefined,
) {
  forgetWork(visit);
  const { source } = visit;
  const generation = source.read().generation;
  const release = source.subscribe(() => {
    if (source.read().generation === generation) return;
    release();
    returns.delete(source);
  });
  returns.set(source, {
    filter,
    first,
    previous,
    id,
    entry,
    binding: { viewer, scope },
    generation,
    release,
  });
}

export function returningWork(
  visit: HostedInventoryVisit,
  page: HostedOwnerInventory,
  hash: string,
  entry: string | undefined,
) {
  const saved = returns.get(visit.source);
  if (
    !saved ||
    !visit.isCurrent() ||
    saved.generation !== visit.source.read().generation ||
    !sameHostedViewer(saved.binding.viewer, page.viewer) ||
    saved.binding.scope.kind !== page.scope.kind ||
    saved.binding.scope.route !== page.scope.route
  )
    return;
  if (hash ? hash !== hostedBookAnchor(saved.id) : !entry || saved.entry !== entry) return;
  return saved;
}

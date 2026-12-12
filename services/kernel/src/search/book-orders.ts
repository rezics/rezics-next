import { isCalendarDate } from '@rezics/filter';
import { isDeepStrictEqual } from 'node:util';
import type { HostedChapterRelease, HostedChapterReleasePage } from '../content/index.ts';
import { HOSTED_PAGE_LIMIT } from '../content/hosted-chapters-limits.ts';
import type { BookLifecycle, FirstBookListing } from '../semantic/book-lifecycle.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import type { PublicFigureView } from '../rating/public-figure-http.ts';
import { routeOf } from '../route/route.ts';
import { SEARCH_GLOBAL_CONTEXT } from './global-context.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { normalizePublicRatingFigure, type PublicRatingEpoch, type PublicRatingFigure } from './rating-source.ts';
import { compareScopeOrderedTuple } from './scope-ordered.ts';

/** A complete, bounded preparation. A prefix cannot stand in for a larger population. */
export const BOOK_ORDER_CAPACITY = 64;
export type BookOrder = 'new' | 'newSerials' | 'recentlyCompleted' | 'topRatedCompleted' | 'updated' | 'latestChapters';
export type BookOrderCandidate = { id: string; name?: string | null };
type SerialStart = { startedAt: string; startChapter?: HostedChapterRelease; chapterCount?: number };
type Day = NonNullable<BookLifecycle['completionDay']>;
type Lifecycle = Pick<
  BookLifecycle,
  'work' | 'release' | 'context' | 'revision' | 'serialized' | 'status' | 'completionDay'
>;

export type BookOrderRatings = {
  epoch: PublicRatingEpoch;
  figures: ReadonlyMap<string, PublicRatingFigure>;
  views: ReadonlyMap<string, { revision: string; figure: PublicFigureView }>;
};

export type BookOrderSource = {
  listing?(id: string): Promise<Pick<FirstBookListing, 'work' | 'transactionId' | 'listedAt'> | null>;
  lifecycle?(id: string): Promise<Lifecycle | null>;
  /** Content alone can certify a first main-story occurrence and the disclosed count. */
  starts?(ids: readonly string[]): Promise<ReadonlyMap<string, SerialStart | null>>;
  releases?(
    ids: readonly string[],
    order: 'updated' | 'latestChapters',
    cursor?: string,
  ): Promise<HostedChapterReleasePage>;
  ratings?(ids: readonly string[]): Promise<BookOrderRatings>;
};

export type BookOrderEntry =
  | { id: string; listedAt: string }
  | ({ id: string } & SerialStart)
  | { id: string; completionDay: Day }
  | { id: string; rating: Pick<PublicFigureView, 'mean' | 'count' | 'scale'> }
  | { id: string; chapter: HostedChapterRelease };

type Request = {
  order: BookOrder;
  release: string;
  limit: number;
  candidates: readonly BookOrderCandidate[];
  exhausted: boolean;
};

function unavailable(): never {
  throw new SearchOperationError('semantic_not_ready');
}

function instant(value: string) {
  // UTC owner stamps may retain a sub-millisecond part. Never round a tie through Date.parse.
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 19) !== match[1])
    return unavailable();
  return match[1] + (match[2] ?? '').padEnd(9, '0');
}

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function scored(
  candidates: readonly BookOrderCandidate[],
  { epoch, figures, views }: BookOrderRatings,
): BookOrderEntry[] {
  const { questionId, populationId, priorEpoch } = epoch;
  if (
    questionId !== STANDARD_QUESTION_ID ||
    populationId !== SEARCH_GLOBAL_CONTEXT.id ||
    (priorEpoch !== null && (!Number.isSafeInteger(priorEpoch) || priorEpoch < 1))
  )
    return unavailable();
  const rows = [];
  for (const { id, name } of candidates) {
    const view = views.get(id);
    if (
      !view ||
      view.figure.questionId !== questionId ||
      view.figure.populationId !== populationId ||
      name === undefined
    )
      return unavailable();
    const raw = figures.get(id);
    if (!raw) {
      if (view.figure.count !== 0 || view.figure.score !== null) return unavailable();
      continue;
    }
    let figure: PublicRatingFigure;
    try {
      figure = normalizePublicRatingFigure(raw, { questionId, populationId, subjectId: id });
    } catch {
      return unavailable();
    }
    if (view.revision !== figure.revision || view.figure.count !== figure.count) return unavailable();
    if (priorEpoch === null || figure.priorEpoch !== priorEpoch || figure.score === null) continue;
    const { mean, count, scale, state, score } = view.figure;
    if (state !== 'ready' || mean === null || mean !== figure.mean || score !== figure.score) return unavailable();
    rows.push({ id, name, score, rating: { mean, count, scale } });
  }
  rows.sort((a, b) => b.score - a.score || compareScopeOrderedTuple('name', [a.name, a.id], [b.name, b.id]));
  return rows.map(({ id, rating }) => ({ id, rating }));
}

/** Read through a time tie before applying the Books tie key. A sparse nonterminal
 * source window is never evidence for a short page. */
async function chapterEntries(
  request: Request,
  order: 'updated' | 'latestChapters',
  source: BookOrderSource,
): Promise<BookOrderEntry[]> {
  const ids = request.candidates.map(({ id }) => id);
  if (!ids.length) return [];
  if (ids.length > HOSTED_PAGE_LIMIT) throw new SearchOperationError('unsupported_query');
  const allowed = new Set(ids);
  const seen = new Set<string>();
  const rows: { time: string; key: string; chapter: HostedChapterRelease }[] = [];
  let cursor: string | undefined;
  for (let step = 0; step < 3; step++) {
    const page = await source.releases?.(ids, order, cursor);
    if (!page || page.items.length > HOSTED_PAGE_LIMIT) return unavailable();
    for (const chapter of page.items) {
      const time = instant(chapter.releasedAt);
      const key = order === 'updated' ? chapter.workId : chapter.occurrenceId + '/' + chapter.catalogueId;
      const previous = rows.at(-1);
      if (!allowed.has(chapter.workId) || seen.has(key) || (previous && time > previous.time)) return unavailable();
      seen.add(key);
      rows.push({ time, key, chapter });
    }
    const boundary = rows[request.limit - 1];
    if (!page.nextCursor || (boundary && rows.at(-1)!.time < boundary.time)) {
      rows.sort((a, b) => compare(b.time, a.time) || compare(a.key, b.key));
      return rows.map(({ chapter }) => ({ id: chapter.workId, chapter }));
    }
    cursor = page.nextCursor;
  }
  return unavailable();
}

async function observe(request: Request, source: BookOrderSource) {
  const { candidates, order, release } = request;
  const evidence: unknown[] = [];
  if (order === 'updated' || order === 'latestChapters') {
    return { evidence, entries: await chapterEntries(request, order, source) };
  }
  const dates: { key: string; entry: BookOrderEntry }[] = [];
  const completions: { id: string; completionDay: Day }[] = [];
  const selected: BookOrderCandidate[] = [];
  for (const candidate of candidates) {
    const { id } = candidate;
    if (order === 'new') {
      const listing = await source.listing?.(id);
      if (!listing || listing.work !== id) return unavailable();
      evidence.push(listing);
      dates.push({ key: instant(listing.listedAt), entry: { id, listedAt: listing.listedAt } });
      continue;
    }
    const life = await source.lifecycle?.(id);
    if (!life || life.work !== id || life.release !== release || life.context !== SEARCH_GLOBAL_CONTEXT.id)
      return unavailable();
    const { work, revision, serialized, status, completionDay } = life;
    evidence.push({ work, revision, serialized, status, completionDay });
    if (!serialized || status !== (order === 'newSerials' ? 'ongoing' : 'completed')) continue;
    if (order === 'recentlyCompleted') {
      const day = life.completionDay;
      if (day === null) continue;
      if (!isCalendarDate(day) || day.month === undefined || day.day === undefined) return unavailable();
      completions.push({ id, completionDay: day });
    } else selected.push(candidate);
  }

  let entries: BookOrderEntry[];
  if (order === 'recentlyCompleted') {
    entries = completions.sort(
      ({ id: a, completionDay: x }, { id: b, completionDay: y }) =>
        y.year - x.year || y.month - x.month || y.day - x.day || compare(a, b),
    );
  } else if (order === 'topRatedCompleted') {
    // The complete eligibility intersection precedes even the first Rating read.
    const ratings = await source.ratings?.(selected.map(({ id }) => id));
    if (!ratings) return unavailable();
    evidence.push(ratings);
    entries = scored(selected, ratings);
  } else {
    const ids = selected.map(({ id }) => id);
    if (order === 'newSerials' && ids.length) {
      const starts = await source.starts?.(ids);
      if (!starts) return unavailable();
      for (const id of ids) {
        const start = starts.get(id);
        if (start === undefined) return unavailable();
        if (start === null) continue;
        const { startedAt, startChapter, chapterCount } = start;
        if (startChapter !== undefined && (startChapter.workId !== id || startChapter.chapterRole !== 'main'))
          return unavailable();
        if (chapterCount !== undefined && (!Number.isSafeInteger(chapterCount) || chapterCount < 1))
          return unavailable();
        dates.push({
          key: instant(startedAt),
          entry: {
            id,
            startedAt,
            ...(startChapter !== undefined ? { startChapter } : {}),
            ...(chapterCount !== undefined ? { chapterCount } : {}),
          },
        });
      }
    }
    dates.sort((a, b) => compare(b.key, a.key) || compare(a.entry.id, b.entry.id));
    entries = dates.map(({ entry }) => entry);
  }
  return { evidence, entries };
}

/** Keep private evidence in the request. Reopen even excluded works before disclosing a preview. */
export async function readBookOrder(request: Request, source: BookOrderSource) {
  const { candidates, exhausted, limit } = request;
  if (!Number.isInteger(limit) || limit < 1 || limit > 12 || candidates.length > BOOK_ORDER_CAPACITY)
    throw new SearchOperationError('unsupported_query');
  if (
    !exhausted ||
    new Set(candidates.map(({ id }) => id)).size !== candidates.length ||
    candidates.some(({ id }) => routeOf(id) === null)
  )
    return unavailable();
  const initial = await observe(request, source);
  return {
    entries: initial.entries.slice(0, limit),
    async revalidate() {
      const current = await observe(request, source);
      if (!isDeepStrictEqual(initial, current)) throw new SearchOperationError('search_restart_required');
    },
  };
}

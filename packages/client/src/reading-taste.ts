import { isReadingReportQuery, type ReadingReportQuery } from '@rezics/operations/reading-report';
import { readingMoods, readingPaces, type ReadingMood, type ReadingPace } from '@rezics/operations/reading-signals';
import type { KernelClient } from './index.ts';
import { ReadingReportError, readingReportReader } from './reading-report.ts';

export type ReadingTaste = {
  year: number;
  basedOn: number;
  moodAnswers: number;
  paceAnswers: number;
  moods: ReadingMood[];
  pace: ReadingPace | null;
};

type Query = { year: number; cursor?: string };
type Counts<T extends string> = Partial<Record<T, number>>;
type Totals = Pick<ReadingTaste, 'year' | 'basedOn' | 'moodAnswers' | 'paceAnswers'> & {
  revision: string;
  next: string | null;
  examined: number;
  moodCounts: Counts<ReadingMood>;
  paceCounts: Counts<ReadingPace>;
};
export type ReadingTastePage = Totals & { cursor: string | null };
export type ReadingTasteAccumulator = Totals & {
  checkpoint: string | null;
  interval: number;
  sinceCheckpoint: number;
};

// Each recognized choice counts once per completion. An unanswered field has no vote.
function record<T extends string>(choices: readonly T[], counts: Counts<T>, values: readonly string[]) {
  let answered = false;
  for (const value of choices) {
    if (!values.includes(value)) continue;
    counts[value] = (counts[value] ?? 0) + 1;
    answered = true;
  }
  return answered;
}

/** One private report window. Only counts and continuation evidence leave the reader. */
export async function readReadingTastePage(
  client: KernelClient,
  { year, cursor }: Query,
  signal = new AbortController().signal,
): Promise<ReadingTastePage> {
  signal.throwIfAborted();
  const query: ReadingReportQuery = {
    year,
    cohort: 'read',
    detail: 'feedback',
    ...(cursor !== undefined && { cursor }),
  };
  if (!isReadingReportQuery(query)) throw new RangeError('Invalid reading year or cursor');
  const { revision, rows, examined, next } = await readingReportReader(client)(query, signal);
  signal.throwIfAborted();
  const page: ReadingTastePage = {
    year,
    cursor: cursor ?? null,
    next,
    revision,
    examined,
    basedOn: 0,
    moodAnswers: 0,
    paceAnswers: 0,
    moodCounts: {},
    paceCounts: {},
  };
  for (const { feedback } of rows) {
    if (!feedback) continue;
    const mood = record(readingMoods, page.moodCounts, feedback.mood);
    const pace = feedback.pace.length === 1 && record(readingPaces, page.paceCounts, feedback.pace);
    if (mood) page.moodAnswers++;
    if (pace) page.paceAnswers++;
    if (mood || pace) page.basedOn++;
  }
  return page;
}

function combine<T extends string>(
  choices: readonly T[],
  previous: Counts<T> | undefined,
  current: Counts<T>,
  answers: number,
  single: boolean,
) {
  const result: Counts<T> = {};
  let votes = 0;
  for (const value of choices) {
    const count = current[value] ?? 0;
    if (!Number.isSafeInteger(count) || count < 0 || count > answers) throw new ReadingReportError('unavailable');
    votes += count;
    const total = (previous?.[value] ?? 0) + count;
    if (total) result[value] = total;
  }
  if (votes < answers || (single && votes !== answers)) throw new ReadingReportError('unavailable');
  return result;
}

/** Keep this accumulator local to one authorized visit. Start at null and retain only the latest result. */
export function mergeReadingTaste(
  previous: ReadingTasteAccumulator | null,
  page: ReadingTastePage,
): ReadingTasteAccumulator {
  if (
    previous?.next === null ||
    page.cursor !== (previous?.next ?? null) ||
    (previous && (previous.year !== page.year || previous.revision !== page.revision))
  )
    throw new ReadingReportError('changed');
  const { year, revision, next, basedOn, moodAnswers, paceAnswers } = page;
  const examined = (previous?.examined ?? 0) + page.examined;
  if (
    !Number.isSafeInteger(examined) ||
    !Number.isSafeInteger(page.examined) ||
    page.examined < 0 ||
    page.examined > 64 ||
    typeof revision !== 'string' ||
    !revision ||
    revision.length > 64 ||
    [basedOn, moodAnswers, paceAnswers].some((n) => !Number.isSafeInteger(n) || n < 0 || n > page.examined) ||
    Math.max(moodAnswers, paceAnswers) > basedOn ||
    moodAnswers + paceAnswers < basedOn ||
    (next !== null &&
      (!page.examined ||
        typeof next !== 'string' ||
        !next ||
        next.length > 2048 ||
        next === page.cursor ||
        next === previous?.checkpoint))
  )
    throw new ReadingReportError('unavailable');

  // Checkpoint at doubling intervals to catch longer cursor cycles in constant space.
  const interval = previous?.interval ?? 1;
  const elapsed = (previous?.sinceCheckpoint ?? 0) + 1;
  const advance = elapsed === interval;
  return {
    year,
    revision,
    next,
    examined,
    checkpoint: advance ? next : (previous?.checkpoint ?? null),
    interval: advance ? interval * 2 : interval,
    sinceCheckpoint: advance ? 0 : elapsed,
    basedOn: (previous?.basedOn ?? 0) + basedOn,
    moodAnswers: (previous?.moodAnswers ?? 0) + moodAnswers,
    paceAnswers: (previous?.paceAnswers ?? 0) + paceAnswers,
    moodCounts: combine(readingMoods, previous?.moodCounts, page.moodCounts, moodAnswers, false),
    paceCounts: combine(readingPaces, previous?.paceCounts, page.paceCounts, paceAnswers, true),
  };
}

/** A suggestion is descriptive. Rereads count separately and no rating threshold is inferred. */
export function finishReadingTaste(total: ReadingTasteAccumulator): ReadingTaste | null {
  if (total.next !== null) return null;
  const { year, basedOn, moodAnswers, paceAnswers, moodCounts, paceCounts } = total;
  return {
    year,
    basedOn,
    moodAnswers,
    paceAnswers,
    moods: readingMoods.filter((value) => (moodCounts[value] ?? 0) > moodAnswers / 2),
    pace: readingPaces.find((value) => (paceCounts[value] ?? 0) > paceAnswers / 2) ?? null,
  };
}

/** Run the same walk over an authorized SDK reader or a sequence of one-page server calls. */
export async function walkReadingTaste(
  year: number,
  read: (query: Query, signal: AbortSignal) => Promise<ReadingTastePage>,
  signal = new AbortController().signal,
): Promise<ReadingTaste> {
  if (!isReadingReportQuery({ year, cohort: 'read', detail: 'feedback' })) throw new RangeError('Invalid reading year');
  let total: ReadingTasteAccumulator | null = null;
  for (;;) {
    signal.throwIfAborted();
    const page: ReadingTastePage = await read({ year, ...(total?.next && { cursor: total.next }) }, signal);
    signal.throwIfAborted();
    if (page.year !== year) throw new ReadingReportError('changed');
    total = mergeReadingTaste(total, page);
    const result = finishReadingTaste(total);
    if (result) return result;
  }
}

export function readReadingTaste(client: KernelClient, year: number, signal?: AbortSignal): Promise<ReadingTaste> {
  return walkReadingTaste(year, (query, request) => readReadingTastePage(client, query, request), signal);
}

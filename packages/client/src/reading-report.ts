import { canonicalLanguageKey } from '@rezics/definitions/language';
import { parseJournalDateText, parseJournalDate } from '@rezics/progress';
import { readingCheckpoint, type ReadingCheckpoint } from './reading-cursor.ts';
import type { KernelClient } from './index.ts';
import { isPlatformClosedError } from './platform-closed.ts';
import {
  isReadingReportPage,
  type ReadingObservation,
  type ReadingReportPage,
  type ReadingReportQuery,
} from '@rezics/operations/reading-report';
export type { ReadingObservation, ReadingReportPage, ReadingReportQuery } from '@rezics/operations/reading-report';
export * from './reading-report-image.ts';

export const readingCharts = [
  'month',
  'genre',
  'tag',
  'language',
  'author',
  'length',
  'words',
  'characters',
  'score',
  'format',
  'mood',
  'pace',
  'warning',
  'difficulty',
  'focus',
  'book',
  'edition',
  'translator',
  'original',
  'translation',
  'home',
  'country',
  'era',
  'publication',
  'repeat',
  'difference',
  'reason',
] as const;
export type ReadingChart = (typeof readingCharts)[number];
export type ReadingFilter = { chart: ReadingChart; key: string };
export const readingBucketDefaults = Object.freeze({ length: 200, words: 50_000, characters: 100_000 });
export type ReadingLengthChart = keyof typeof readingBucketDefaults;
export type ReadingBucketWidths = Partial<Record<ReadingLengthChart, number>>;
// Four bands and a bounded width keep even the widest localized interval on one image line.
export const readingBucketWidthLimit = 1_000_000_000;
export function isReadingLengthChart(chart: string): chart is ReadingLengthChart {
  return Object.hasOwn(readingBucketDefaults, chart);
}
export function validReadingBucketWidth(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= readingBucketWidthLimit;
}

export type ReadingRange = { from: string; through: string };
export type ReadingReportOptions = {
  bucketWidths?: ReadingBucketWidths;
  year: number;
  month?: number;
  chart?: ReadingChart;
  filters?: readonly ReadingFilter[];
  compareYear?: number;
  cohorts?: readonly ('planned' | 'owned' | 'abandoned')[];
  range?: ReadingRange;
  compareRange?: ReadingRange;
  language?: string;
  reviewBooks?: boolean;
};
export type ReadingReportReader = (query: ReadingReportQuery, signal: AbortSignal) => Promise<ReadingReportPage>;
export type ReadingCount = { key: string; label: string; count: string };
export type ReadingSeries = {
  cohort: ReadingReportQuery['cohort'];
  year: number;
  books: string;
  pages: string | null;
  seconds: string | null;
  missingPages: string;
  missingSeconds: string;
  missingMonth: string;
  missingDay: string;
  missingGroup: string;
  unallocatedDays: string;
  unsupported: string;
  streak: number | null;
  finishDays: number;
  groups: ReadingCount[];
};
type ReviewedBook = { label: string; editionCaption: ReadingObservation['editionCaption']; lastFinish: string | null };
export type ReadingReview = {
  entries: readonly (ReviewedBook & { id: string })[];
  unnamed: string;
  selected: (included: ReadonlySet<string>) => ReadingSeries;
};
export type ReadingReport = {
  range?: ReadingRange;
  compareRange?: ReadingRange;
  review?: ReadingReview;
  ownedAndFinished: string | null;
  purchasedAndFinished: string | null;
  unknownPurchaseAndFinished: string | null;
  year: number;
  month: number | null;
  chart: ReadingChart;
  revision: string;
  series: [ReadingSeries, ...ReadingSeries[]];
};
export class ReadingReportError extends Error {
  constructor(readonly reason: 'denied' | 'changed' | 'unavailable') {
    super('Reading report ' + reason);
  }
}

export function readingReportReader(client: KernelClient, authorization?: string): ReadingReportReader {
  return async (query, signal) => {
    let result;
    try {
      result = await client.libraryReadingReport.get({
        query,
        fetch: { signal, cache: 'no-store', redirect: 'manual' },
        ...(authorization ? { headers: { authorization } } : {}),
      });
    } catch (error) {
      signal.throwIfAborted();
      throw new ReadingReportError(isPlatformClosedError(error) ? 'denied' : 'unavailable');
    }
    if (result.error || result.status !== 200)
      throw new ReadingReportError(
        result.status === 401 || result.status === 403 ? 'denied' : result.status === 409 ? 'changed' : 'unavailable',
      );
    if (!isReadingReportPage(result.data, query)) throw new ReadingReportError('unavailable');
    return result.data;
  };
}

export function readingLengthRanges(
  chart: ReadingLengthChart,
  width: number = readingBucketDefaults[chart],
  locale?: string,
) {
  if (!isReadingLengthChart(chart) || !validReadingBucketWidth(width))
    throw new RangeError('Invalid reading group width');
  const format = locale ? new Intl.NumberFormat(locale).format : String;
  return [0, 1, 2, 3].map((index) => {
    const start = index * width;
    const end = start + width - 1;
    const label =
      index === 3
        ? format(start) + '+'
        : index === 0
          ? '< ' + format(width)
          : width === 1
            ? format(start)
            : format(start) + '–' + format(end);
    return { key: `${chart}:${width}:${index}`, label };
  });
}

function lengthBands(input: ReadingBucketWidths | undefined, filters: readonly ReadingFilter[]) {
  const widths = { ...input };
  for (const [chart, width] of Object.entries(widths)) {
    if (!isReadingLengthChart(chart) || !validReadingBucketWidth(width))
      throw new RangeError('Invalid reading group width');
  }
  // A copied key carries its original chart and width, even when grouping by another field.
  for (const { chart, key } of filters) {
    if (!isReadingLengthChart(chart)) continue;
    const width = widths[chart] ?? Number(key.split(':')[1]);
    if (!readingLengthRanges(chart, width).some((range) => range.key === key))
      throw new RangeError('Reading group does not match the selected unit and width');
    widths[chart] = width;
  }
  const band = (chart: ReadingLengthChart) => {
    const width = widths[chart] ?? readingBucketDefaults[chart];
    return { width: BigInt(width), ranges: readingLengthRanges(chart, width) };
  };
  return { length: band('length'), words: band('words'), characters: band('characters') };
}

function groups(
  row: ReadingObservation,
  chart: ReadingChart,
  language: string | undefined,
  bands: ReturnType<typeof lengthBands>,
) {
  const simple = (values: string[]) => values.map((key) => ({ key, label: key }));
  switch (chart) {
    case 'book':
    case 'edition': {
      const term = row.dimensions?.[chart];
      if (!term) return [];
      const label =
        chart === 'edition'
          ? [term.label, ...(row.dimensions?.language ?? []), row.dimensions?.editionYear].filter(Boolean).join(' · ')
          : term.label;
      return [{ key: term.id, label }];
    }
    case 'translation':
      return simple(row.dimensions?.translator.length ? ['translated'] : []);
    case 'original':
      return simple(row.dimensions?.originalLanguage ? [row.dimensions.originalLanguage] : []);
    case 'home': {
      const values = row.dimensions?.language;
      if (!values?.length || !language) return [];
      return simple([values.some((code) => code.split('-')[0] === language.split('-')[0]) ? 'match' : 'other']);
    }
    case 'publication':
      return simple(row.dimensions?.publication ? [row.dimensions.publication] : []);
    case 'era':
      return simple(row.dimensions?.publishedYear ? [String(Math.floor(row.dimensions.publishedYear / 10) * 10)] : []);
    case 'repeat':
      return simple(row.repetition ? [row.repetition] : []);
    case 'difference': {
      if (!row.comparison) return [];
      const delta = row.comparison.ownUnits / 2 - row.comparison.globalMean;
      return simple([delta === 0 ? 'same' : delta > 0 ? 'higher' : 'lower']);
    }
    case 'country':
    case 'genre':
    case 'tag':
    case 'author':
    case 'translator':
      return row.dimensions?.[chart].map(({ id, label }) => ({ key: id, label })) ?? [];
    case 'language':
      return simple(row.dimensions?.language ?? []);
    case 'length':
    case 'words':
    case 'characters': {
      const total = row.totalPages;
      const pages = total && /^[0-9]+(?:\.0+)?$/.test(total) ? total.split('.')[0] : null;
      const amount =
        chart === 'length' ? (pages && BigInt(pages) > 0n ? pages : row.dimensions?.pages) : row.dimensions?.[chart];
      if (amount == null) return [];
      const band = bands[chart];
      const index = BigInt(amount) / band.width;
      return [band.ranges[index >= 3n ? 3 : Number(index)]!];
    }
    case 'month':
      return simple(row.month === null ? [] : [String(row.month)]);
    case 'score':
      return simple(row.score === null ? [] : [String(row.score / 2)]);
    case 'format':
      return simple([
        ...(row.pages !== null ? ['page'] : []),
        ...(row.seconds !== null ? ['second'] : []),
        ...(row.percent !== null ? ['percent'] : []),
      ]);
    default:
      return simple(row.feedback?.[chart] ?? []);
  }
}

const scale = 1_000_000n;
function units(value: string) {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole!) * scale + BigInt(fraction.padEnd(6, '0'));
}
function decimal(value: bigint) {
  const rest = String(value % scale)
    .padStart(6, '0')
    .replace(/0+$/, '');
  return String(value / scale) + (rest ? '.' + rest : '');
}

type Contribution = {
  date: number | null;
  pages: string | null;
  seconds: string | null;
  terms: { key: string; label: string }[];
};
function accumulator({ cohort, year }: ReadingReportQuery, chart: ReadingChart) {
  const counts = new Map<string, { label: string; count: bigint }>();
  const days = new Set<number>();
  let books = 0n,
    pages = 0n,
    seconds = 0n,
    missingPages = 0n,
    missingSeconds = 0n,
    missingDay = 0n,
    missingMonth = 0n,
    missingGroup = 0n,
    unsupported = 0n;
  let unallocatedDays = 0n;
  return {
    unsupported(value: number) {
      unsupported += BigInt(value);
    },
    unknownMonth() {
      missingMonth++;
    },
    unknownDay() {
      unallocatedDays++;
    },
    add({ date, pages: amount, seconds: time, terms }: Contribution) {
      books++;
      if (cohort === 'read') {
        if (date === null) missingDay++;
        else days.add(date);
        if (amount === null) missingPages++;
        else pages += units(amount);
        if (time === null) missingSeconds++;
        else seconds += units(time);
      }
      if (!terms.length) missingGroup++;
      for (const [key, label] of new Map(terms.map((item) => [item.key, item.label] as const))) {
        const group = counts.get(key) ?? { label, count: 0n };
        group.count++;
        counts.set(key, group);
      }
    },
    finish(): ReadingSeries {
      let longest = 0,
        run = 0,
        last = -Infinity;
      for (const day of [...days].sort((a, b) => a - b)) {
        run = day === last + 1 ? run + 1 : 1;
        longest = Math.max(longest, run);
        last = day;
      }
      return {
        cohort,
        year,
        books: String(books),
        pages: books > missingPages && cohort === 'read' ? decimal(pages) : null,
        seconds: books > missingSeconds && cohort === 'read' ? decimal(seconds) : null,
        missingPages: String(missingPages),
        missingSeconds: String(missingSeconds),
        missingMonth: String(missingMonth),
        unallocatedDays: String(unallocatedDays),
        missingDay: String(missingDay),
        missingGroup: String(missingGroup),
        unsupported: String(unsupported),
        streak: longest || null,
        finishDays: days.size,
        groups: [...counts]
          .sort(([a, left], [b, right]) =>
            isReadingLengthChart(chart)
              ? a.localeCompare(b)
              : chart === 'month' || chart === 'score' || chart === 'era'
                ? Number(a) - Number(b)
                : left.count === right.count
                  ? a < b
                    ? -1
                    : 1
                  : left.count > right.count
                    ? -1
                    : 1,
          )
          .map(([key, { label, count }]) => ({ key, label, count: String(count) })),
      };
    },
  };
}

/** One resumable, in-memory walk. A transport retry reuses only the unconsumed cursor.
 * No totals escape before every requested series has reached its terminal page. */
export function createReadingReport(options: ReadingReportOptions) {
  const { year, month = null, chart = 'month', compareYear, reviewBooks } = options;
  const range = options.range ? { ...options.range } : undefined;
  const language = canonicalLanguageKey(options.language) ?? undefined;
  const other = options.compareRange ? { ...options.compareRange } : undefined;
  const otherStart = other && parseJournalDateText(other.from);
  const otherEnd = other && parseJournalDateText(other.through);
  if (
    other &&
    (!range ||
      !otherStart?.day ||
      !otherEnd?.day ||
      other.from > other.through ||
      (other.from === range.from && other.through === range.through))
  ) {
    throw new RangeError('Compare two distinct exact date ranges');
  }
  const start = range && parseJournalDateText(range.from);
  const end = range && parseJournalDateText(range.through);
  if (
    range &&
    (!start?.day ||
      !end?.day ||
      start.year !== year ||
      range.from > range.through ||
      month !== null ||
      compareYear !== undefined)
  )
    throw new RangeError('Use exact dates starting in the selected year');
  const filters = (options.filters ?? []).map((filter) => ({ ...filter }));
  const cohorts = [...new Set(options.cohorts)];
  const validYear = (value: number) => Number.isInteger(value) && value >= 1 && value <= 9999;
  if (
    !validYear(year) ||
    (compareYear !== undefined && (!validYear(compareYear) || compareYear === year)) ||
    (month !== null && (!Number.isInteger(month) || month < 1 || month > 12)) ||
    !readingCharts.includes(chart) ||
    cohorts.some((key) => key !== 'planned' && key !== 'owned' && key !== 'abandoned') ||
    filters.length > readingCharts.length ||
    filters.some(
      (item) =>
        !readingCharts.includes(item.chart) || typeof item.key !== 'string' || !item.key || item.key.length > 192,
    )
  )
    throw new RangeError('Invalid reading report');
  const bands = lengthBands(options.bucketWidths, filters);
  const fields = [chart, ...filters.map((item) => item.chart)];
  if (fields.includes('reason') && !cohorts.includes('abandoned')) throw new RangeError('Select abandoned sessions');
  if (fields.includes('home') && !language) throw new RangeError('Choose a home language');
  const catalogue = fields.some((field) =>
    [
      'book',
      'country',
      'edition',
      'translator',
      'translation',
      'original',
      'home',
      'era',
      'publication',
      'genre',
      'tag',
      'author',
      'language',
      'length',
      'words',
      'characters',
    ].includes(field),
  );
  const feedback = fields.some((field) => ['mood', 'pace', 'warning', 'difficulty', 'focus', 'reason'].includes(field));
  const detail: ReadingReportQuery['detail'] = catalogue
    ? feedback
      ? 'both'
      : 'catalogue'
    : feedback
      ? 'feedback'
      : 'activity';
  const base: ReadingReportQuery = {
    year,
    cohort: 'read',
    detail,
    ...(fields.includes('difference') ? { scores: 'compare' } : {}),
    ...(fields.includes('repeat') ? { repeat: 'classify' } : {}),
  };
  const selected: ReadingReportQuery = {
    ...base,
    ...(reviewBooks ? { titles: 'show' } : {}),
    ...(cohorts.includes('owned') ? { match: 'owned' } : {}),
  };
  const queries: ReadingReportQuery[] = [{ ...selected }];
  if (compareYear !== undefined) queries.push({ ...base, year: compareYear });
  if (otherStart) queries.push({ ...base, year: otherStart.year });
  for (const cohort of cohorts) queries.push({ ...base, cohort });
  const results: ReadingSeries[] = [];
  const finished = cohorts.includes('owned') ? new Set<string>() : null;
  type ReviewSource = ReviewedBook & { values: Contribution[] };
  const named = new Map<string, ReviewSource>();
  let unnamed = 0n,
    intersection = 0n,
    purchased = 0n,
    unanswered = 0n;
  let revision: string | undefined,
    examined = 0n,
    active = false;
  let current = accumulator(base, chart);
  let checkpoint: ReadingCheckpoint | null = null;
  function add(page: ReadingReportPage, interval: ReadingRange | undefined) {
    current.unsupported(page.unsupported);
    for (const row of page.rows) {
      let date: number | null = null;
      if (page.cohort === 'read') {
        if (row.month === null) current.unknownMonth();
        if (month !== null && row.month !== month) continue;
        if (row.month !== null && row.day !== null) {
          const day = new Date(0);
          day.setUTCFullYear(page.year, row.month - 1, row.day);
          date = day.getTime() / 86400000;
          if (interval) {
            const value = day.toISOString().slice(0, 10);
            if (value < interval.from || value > interval.through) continue;
          }
        } else if (interval) {
          current.unknownDay();
          continue;
        }
      }
      if (
        !filters.every(
          (filter) =>
            (filter.chart === 'reason' && page.cohort !== 'abandoned') ||
            groups(row, filter.chart, language, bands).some((item) => item.key === filter.key),
        )
      )
        continue;
      const contribution = {
        date,
        pages: row.pages,
        seconds: row.seconds,
        terms: chart === 'reason' && page.cohort !== 'abandoned' ? [] : groups(row, chart, language, bands),
      };
      current.add(contribution);
      if (results.length === 0) {
        finished?.add(row.key);
        if (reviewBooks) {
          if (!row.title) {
            unnamed++;
            continue;
          }
          const book: ReviewSource = named.get(row.key) ?? {
            label: row.title,
            editionCaption: row.editionCaption,
            lastFinish: null,
            values: [],
          };
          if (date !== null) {
            const finish = new Date(date * 86400000).toISOString().slice(0, 10);
            if (!book.lastFinish || book.lastFinish < finish) book.lastFinish = finish;
          }
          book.values.push(contribution);
          named.set(row.key, book);
        }
      } else if (page.cohort === 'owned' && finished?.has(row.key)) {
        intersection++;
        if (row.purchased === true) purchased++;
        if (row.purchased === null) unanswered++;
      }
    }
  }
  function review(): ReadingReview {
    const entries = [...named]
      .map(([id, { label, lastFinish, editionCaption }]) => ({ id, label, lastFinish, editionCaption }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return {
      entries,
      unnamed: String(unnamed),
      selected(included) {
        const tally = accumulator(base, chart);
        for (const id of included) for (const item of named.get(id)?.values ?? []) tally.add(item);
        return tally.finish();
      },
    };
  }
  return {
    get examined() {
      return String(examined);
    },
    async step(reader: ReadingReportReader, signal: AbortSignal): Promise<ReadingReport | null> {
      const query = queries[0];
      if (!query || active) throw new Error('Reading report is already running or finished');
      active = true;
      try {
        signal.throwIfAborted();
        const page = await reader({ ...query }, signal);
        signal.throwIfAborted();
        if (!isReadingReportPage(page, query)) throw new ReadingReportError('unavailable');
        if (revision !== undefined && revision !== page.revision) throw new ReadingReportError('changed');
        revision = page.revision;
        if (
          page.rows.some(
            (row) => row.day !== null && !parseJournalDate({ year: page.year, month: row.month, day: row.day }),
          )
        )
          throw new ReadingReportError('unavailable');
        const step = readingCheckpoint(checkpoint, query.cursor ?? null, page.next);
        if (!step) throw new ReadingReportError('unavailable');
        checkpoint = page.next ? step : null;
        const primary = results.length === 0;
        const through = primary ? end : otherEnd;
        add(page, primary ? range : other);
        examined += BigInt(page.examined);
        if (page.next !== null) {
          query.cursor = page.next;
          return null;
        }
        if (through && query.cohort === 'read' && query.year < through.year) {
          // Only the primary period requests private titles for image review.
          queries[0] = { ...(primary ? selected : base), year: query.year + 1 };
          return null;
        }
        results.push(current.finish());
        queries.shift();
        const next = queries.at(0);
        if (next) {
          current = accumulator(next, chart);
          return null;
        }
        return {
          year,
          month,
          chart,
          revision,
          ...(range ? { range } : {}),
          ...(other ? { compareRange: other } : {}),
          ownedAndFinished: finished ? String(intersection) : null,
          purchasedAndFinished: finished ? String(purchased) : null,
          unknownPurchaseAndFinished: finished ? String(unanswered) : null,
          ...(reviewBooks ? { review: review() } : {}),
          series: [results[0]!, ...results.slice(1)],
        };
      } finally {
        active = false;
      }
    },
  };
}

/** Use an authorized Kernel client. Dates apply to completions, shelves describe present holdings. */
export async function readReadingReport(
  client: KernelClient,
  options: ReadingReportOptions,
  signal = new AbortController().signal,
) {
  const walk = createReadingReport(options);
  const reader = readingReportReader(client);
  for (;;) {
    const result = await walk.step(reader, signal);
    if (result) return result;
  }
}

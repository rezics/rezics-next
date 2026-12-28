import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { XIcon } from 'lucide-react';
import {
  readingCharts,
  isReadingLengthChart,
  readingBucketDefaults,
  readingBucketWidthLimit,
  readingLengthRanges,
  validReadingBucketWidth,
  type ReadingBucketWidths,
  type ReadingLengthChart,
  type ReadingReview,
  type ReadingReport,
  type ReadingRange,
  type ReadingChart,
  type ReadingFilter,
  type ReadingReportReader,
  type ReadingCount,
  type ReadingSeries,
} from '@rezics/client/reading-report';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import { parseJournalDateText } from '@rezics/progress';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ProgressRow } from '@rezics/ui/progress-row';
import { CataloguePageNavigation } from '../../../../search/catalogue-page-navigation';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { signalCopy } from '../../../reading-signals/copy';
import { monthName } from '../../../reported-months';
import { diaryReturnContext } from '../../private-diary/address';
import { formatGoalTarget } from '../yearly-goal-target';
import { BookReading, type PortraitSource } from './book-reading';
import { ReportImage } from './report-image';

export type BookPortraitReader = ReadingReportReader;
type Metric = 'books' | 'pages' | 'seconds';
type Filter = ReadingFilter & { label: string };
type Comparison = 'none' | 'year' | 'shelves' | 'abandoned';
const shelfChart = (chart: ReadingChart) => !['month', 'score', 'format', 'repeat', 'reason'].includes(chart);

function chartTitle(chart: ReadingChart) {
  return {
    month: m.library_insights_month(),
    tag: m.subject_tags(),
    author: m.library_portrait_author(),
    language: m.shell_language(),
    genre: m.library_portrait_genre(),
    length: m.library_portrait_length(),
    words: m.library_portrait_words(),
    characters: m.search_book_characters(),
    score: m.library_portrait_score(),
    format: m.library_portrait_format(),
    mood: m.library_portrait_mood(),
    pace: m.library_portrait_pace(),
    warning: m.library_portrait_warning(),
    focus: m.library_portrait_focus(),
    difficulty: m.library_portrait_difficulty(),
    book: m.library_bangumi_medium_book(),
    edition: m.library_portrait_edition(),
    translator: m.library_portrait_translator(),
    translation: m.library_portrait_translation(),
    original: m.library_portrait_original(),
    home: m.library_portrait_home_language(),
    country: m.library_portrait_country(),
    era: m.library_portrait_era(),
    publication: m.library_portrait_publication(),
    repeat: m.library_portrait_repeat(),
    difference: m.library_portrait_difference(),
    reason: m.library_portrait_dnf_reason(),
  }[chart];
}

function groupLabel(chart: ReadingChart, { key, label }: ReadingCount) {
  if (chart === 'month') return monthName(Number(key));
  if (isReadingLengthChart(chart)) {
    const format = new Intl.NumberFormat(getLocale());
    return label.replace(/[0-9]+/g, (value) => format.format(Number(value)));
  }
  if (chart === 'format')
    return key === 'page'
      ? m.library_yearly_goal_pages()
      : key === 'second'
        ? m.library_yearly_goal_audio()
        : m.library_portrait_percent();
  if (chart === 'translation') return m.library_portrait_translated();
  if (chart === 'publication') {
    const statuses = {
      serialized: m.library_portrait_serialized(),
      ongoing: m.library_portrait_ongoing(),
      paused: m.library_portrait_paused(),
      cancelled: m.library_portrait_cancelled(),
      completed: m.library_portrait_completed(),
      reopened: m.library_portrait_reopened(),
    };
    if (Object.hasOwn(statuses, key)) return statuses[key as keyof typeof statuses];
  }
  if (chart === 'repeat') return key === 'first' ? m.library_portrait_first() : m.library_portrait_again();
  if (chart === 'difference')
    return key === 'same'
      ? m.library_portrait_same()
      : key === 'higher'
        ? m.library_portrait_higher()
        : m.library_portrait_lower();
  if (chart === 'home')
    return key === 'match' ? m.library_portrait_language_match() : m.library_portrait_language_other();
  if (chart === 'language' || chart === 'original') {
    try {
      return new Intl.DisplayNames(getLocale(), { type: 'language' }).of(key) ?? key;
    } catch {
      return key;
    }
  }
  if (chart === 'warning' && key === 'none') return m.library_portrait_no_warning();
  const words = signalCopy[getLocale()];
  if (['mood', 'pace', 'warning', 'focus', 'difficulty', 'reason'].includes(chart) && Object.hasOwn(words, key))
    return words[key as keyof typeof words];
  return label;
}

function duration(seconds: string) {
  const total = BigInt(seconds);
  const pair = (n: bigint) => String(n).padStart(2, '0');
  return String(total / 3600n) + ':' + pair((total / 60n) % 60n) + ':' + pair(total % 60n);
}
function valueOf(series: ReadingSeries, metric: Metric) {
  const value = series[metric];
  return value === null ? m.library_insights_unknown() : metric === 'seconds' ? duration(value) : value;
}
function metricName(metric: Metric) {
  return metric === 'books'
    ? m.library_book_image_books()
    : metric === 'pages'
      ? m.library_book_image_pages()
      : m.library_book_image_seconds();
}

function Missing({ count }: { count: string }) {
  return count === '0' ? null : (
    <span className="block text-xs font-normal text-muted-foreground">{m.library_portrait_unknown({ count })}</span>
  );
}

export function ReadingGoalProgress({
  year,
  metric,
  target,
  ...source
}: PortraitSource & { year: number; metric: Metric; target: number | null }) {
  return (
    <BookReading options={{ year }} {...source}>
      {({ series: [reading] }) => {
        const progress = valueOf(reading, metric);
        const amount = reading[metric];
        const missing =
          metric === 'books' ? reading.unsupported : metric === 'pages' ? reading.missingPages : reading.missingSeconds;
        return (
          <div className="space-y-3">
            <p className="text-sm font-medium">{metricName(metric)}</p>
            {target !== null && amount !== null ? (
              <ProgressRow
                value={Math.min(1, Number(amount) / target)}
                label={progress + ' / ' + formatGoalTarget(metric, target)}
              />
            ) : (
              <p className="text-3xl font-semibold tabular-nums">{progress}</p>
            )}
            <Missing count={missing} />
          </div>
        );
      }}
    </BookReading>
  );
}

function Metrics({ value }: { value: ReadingSeries }) {
  return (
    <dl className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-4 text-sm @min-[44rem]/portrait:grid-cols-4">
      {(['books', 'pages', 'seconds'] as const).map((metric) => (
        <div key={metric} className="min-w-0">
          <dt className="text-muted-foreground">
            <a
              className="ui-control text-destination underline-offset-4 hover:underline"
              href={`/${getLocale()}/library/goals?year=${value.year}&metric=${metric}`}
            >
              {metricName(metric)}
            </a>
          </dt>
          <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            <bdi>{valueOf(value, metric)}</bdi>
          </dd>
          {metric !== 'books' && (
            <dd>
              <Missing count={metric === 'pages' ? value.missingPages : value.missingSeconds} />
            </dd>
          )}
        </div>
      ))}
      <div>
        <dt className="text-muted-foreground">{m.library_book_image_streak()}</dt>
        <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
          {value.streak ?? m.library_insights_unknown()}
        </dd>
        <dd className="text-xs text-muted-foreground">
          {m.library_portrait_days()} · {value.finishDays}
          <Missing count={value.missingDay} />
        </dd>
      </div>
    </dl>
  );
}

function comparisonLabel(value: ReadingSeries, report: ReadingReport) {
  if (value.cohort === 'read' && report.compareRange) return value === report.series[0] ? 'A' : 'B';
  if (value.cohort === 'read' && report.range) return m.library_portrait_range();
  if (value.cohort === 'read') return String(value.year);
  if (value.cohort === 'abandoned') return m.library_portrait_dnf();
  return value.cohort === 'planned' ? m.library_state_planned() : m.library_portrait_owned();
}

function Distribution({
  report,
  choose,
  table,
}: {
  report: ReadingReport;
  choose: (filter: Filter, keyboard: boolean) => void;
  table: boolean;
}) {
  const { chart } = report;
  const series = useMemo(
    () => (chart === 'reason' ? report.series.filter((value) => value.cohort === 'abandoned') : report.series),
    [report, chart],
  );
  const [page, go] = useState(1);
  const { labels, keys, counts, peak } = useMemo(() => {
    const labels = new Map<string, string>();
    const counts = series.map(
      (value) =>
        new Map(
          value.groups.map((group) => {
            labels.set(group.key, groupLabel(chart, group));
            return [group.key, group.count] as const;
          }),
        ),
    );
    const keys = [...labels.keys()];
    const peers = identityPeers(
      keys,
      (key) => key,
      (key) => [labels.get(key)!],
    );
    for (const [key, others] of peers) labels.set(key, labels.get(key) + ' · ' + shortenIdentifier(key, others));
    if (isReadingLengthChart(chart)) keys.sort();
    if (chart === 'month' || chart === 'score' || chart === 'era') keys.sort((a, b) => Number(a) - Number(b));
    let peak = 1;
    for (const group of counts) for (const value of group.values()) peak = Math.max(peak, Number(value));
    return { labels, keys, counts, peak };
  }, [chart, series]);
  const pages = Math.ceil(keys.length / 8);
  const columns = series.length;
  return (
    <div className="min-w-0 space-y-2">
      <table className="w-full table-fixed border-collapse text-sm tabular-nums">
        <caption className="sr-only">{chartTitle(chart)}</caption>
        <thead>
          <tr className="border-b align-bottom text-muted-foreground">
            <th className="w-2/5 pb-2 text-start font-medium" scope="col">
              {chartTitle(chart)}
            </th>
            {series.map((value) => (
              <th key={comparisonLabel(value, report)} scope="col" className="pb-2 ps-1 text-end font-medium">
                {comparisonLabel(value, report)}
                <span className="block font-semibold text-foreground">{value.books}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keys.slice((page - 1) * 8, page * 8).map((key) => {
            const label = labels.get(key)!;
            return (
              <tr key={key} className="border-b border-border/60">
                <th scope="row" className="pe-2 text-start font-medium">
                  <button
                    type="button"
                    className="ui-control min-h-11 w-full cursor-pointer text-start text-destination underline-offset-4 hover:underline"
                    aria-label={m.library_portrait_only({ label })}
                    onClick={(event) => choose({ chart, key, label }, event.detail === 0)}
                  >
                    <bdi>{label}</bdi>
                  </button>
                </th>
                {counts.map((group, index) => {
                  const value = group.get(key) ?? '0';
                  return (
                    <td key={index} className="ps-2 text-end">
                      <div className={columns === 1 ? 'flex items-center justify-end gap-3' : ''}>
                        {!table && (
                          <div aria-hidden className="h-2 flex-1 overflow-hidden rounded-sm bg-muted">
                            <div
                              className={
                                [
                                  'h-full rounded-sm bg-destination',
                                  'h-full rounded-sm bg-emerald-600',
                                  'h-full rounded-sm bg-amber-600',
                                ][index]
                              }
                              style={{ width: (Number(value) / peak) * 100 + '%' }}
                            />
                          </div>
                        )}
                        <span className="inline-block min-w-6">{value}</span>
                      </div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
          <tr className="text-muted-foreground">
            <th scope="row" className="py-2 text-start font-normal">
              {m.library_insights_unknown()}
            </th>
            {series.map((value) => (
              <td key={comparisonLabel(value, report)} className="text-end">
                {value.missingGroup}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      {pages > 1 && (
        <CataloguePageNavigation
          page={page}
          pages={pages}
          onPageChange={go}
          labels={{
            navigation: chartTitle(chart),
            previous: m.library_bangumi_label_previous_page(),
            next: m.library_diary_next(),
            page: (n) => String(n),
          }}
        />
      )}
      {chart === 'country' && keys.length === 0 ? (
        <p className="text-sm">{m.library_portrait_country_unknown()}</p>
      ) : (
        keys.length === 0 && <p className="text-sm">{m.library_portrait_chart_unknown()}</p>
      )}
      {chart === 'difference' && <p className="text-sm">{m.library_portrait_score_source()}</p>}
      {report.ownedAndFinished !== null && (
        <p className="text-sm">
          <strong>{m.library_portrait_owned_read()}</strong> ·{' '}
          {m.library_portrait_intersection({
            count: report.ownedAndFinished,
            purchased: report.purchasedAndFinished!,
            unknown: report.unknownPurchaseAndFinished!,
          })}
        </p>
      )}
      {keys.length > 0 && <p className="text-xs text-muted-foreground">{m.library_portrait_multi()}</p>}
      {series.map((value) =>
        value.unsupported === '0' ? null : (
          <p className="text-sm" key={comparisonLabel(value, report)}>
            {comparisonLabel(value, report)} · {m.library_portrait_unsupported({ count: value.unsupported })}
          </p>
        ),
      )}
    </div>
  );
}

function ReviewImage({
  year,
  month,
  chart,
  review,
  current,
  filtered,
}: {
  year: number;
  month: number | null;
  chart: ReadingChart;
  review: ReadingReview;
  current: () => boolean;
  filtered: boolean;
}) {
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set(review.entries.map((item) => item.id)));
  const value = useMemo(
    () => review.selected(new Set(review.entries.filter((item) => !excluded.has(item.id)).map((item) => item.id))),
    [review, excluded],
  );
  const titles = chart === 'book' || chart === 'edition';
  return (
    <>
      {review.entries.length > 0 && (
        <ReportImage
          year={year}
          month={month}
          filtered={filtered || excluded.size > 0 || review.unnamed !== '0'}
          books={value.books}
          pages={value.pages}
          seconds={value.seconds}
          streak={value.streak}
          current={current}
          review={{ entries: review.entries, excluded, onChange: setExcluded }}
          breakdown={
            titles
              ? null
              : {
                  title: chartTitle(chart),
                  rows: value.groups
                    .slice(0, 3)
                    .map((group) => ({ label: groupLabel(chart, group), count: group.count })),
                }
          }
        />
      )}
      {review.unnamed !== '0' && <p>{m.library_portrait_missing({ count: review.unnamed })}</p>}
    </>
  );
}

function LengthControls({
  chart,
  width,
  filtered,
  apply,
}: {
  chart: ReadingLengthChart;
  width: number;
  filtered: boolean;
  apply: (next: number) => void;
}) {
  const id = useId();
  const [draft, edit] = useState(String(width));
  const next = /^[1-9][0-9]{0,9}$/.test(draft) ? Number(draft) : null;
  const valid = validReadingBucketWidth(next);
  const locale = getLocale();
  const label = {
    length: m.library_portrait_pages_group(),
    words: m.library_portrait_words_group(),
    characters: m.library_portrait_characters_group(),
  }[chart];
  const initial = readingBucketDefaults[chart];
  const ranges = readingLengthRanges(chart, width, locale)
    .map((range) => range.label)
    .join(' · ');
  return (
    <form
      className="space-y-1 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && next !== width) apply(next);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={id}>{label}</label>
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          className="w-32 tabular-nums"
          value={draft}
          aria-invalid={!valid}
          aria-describedby={id + '-help'}
          onChange={(event) => edit(event.target.value)}
        />
        <Button type="submit" aria-label={m.editor_apply() + ' · ' + label} disabled={!valid || next === width}>
          {m.editor_apply()}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="ui-control"
          disabled={width === initial && draft === String(initial)}
          onClick={() => {
            edit(String(initial));
            if (width !== initial) apply(initial);
          }}
        >
          {m.library_portrait_group_default({ width: initial.toLocaleString(locale) })}
        </Button>
      </div>
      <div id={id + '-help'} className="space-y-1">
        {!valid && (
          <p role="alert">
            {m.library_portrait_group_invalid({ max: readingBucketWidthLimit.toLocaleString(locale) })}
          </p>
        )}
        <p className="text-muted-foreground" aria-live="polite">
          {m.library_portrait_group_ranges({ ranges })}
        </p>
        {filtered && <p>{m.library_portrait_group_filter({ chart: chartTitle(chart) })}</p>}
      </div>
    </form>
  );
}

function yearDates(year: number): ReadingRange {
  const yyyy = String(year).padStart(4, '0');
  return { from: yyyy + '-01-01', through: yyyy + '-12-31' };
}

function validDates({ from, through }: ReadingRange, year?: number) {
  const start = parseJournalDateText(from);
  return start?.day && (!year || start.year === year) && parseJournalDateText(through)?.day && from <= through;
}

function sameRange(a: ReadingRange, b: ReadingRange) {
  return a.from === b.from && a.through === b.through;
}

function DateFields({
  name,
  dates,
  change,
  year,
}: {
  name: string;
  dates: ReadingRange;
  change: (next: ReadingRange) => void;
  year?: number;
}) {
  return (
    <fieldset className="flex min-w-0 flex-1 basis-84 flex-wrap items-end gap-2 text-sm">
      <legend className="mb-1 font-medium">{name}</legend>
      <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
        {m.library_portrait_from()}
        <Input
          type="date"
          min={yearDates(year ?? 1).from}
          max={yearDates(year ?? 9999).through}
          required
          value={dates.from}
          onChange={(e) => change({ ...dates, from: e.target.value })}
        />
      </label>
      <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
        {m.library_portrait_through()}
        <Input
          type="date"
          min={dates.from}
          max="9999-12-31"
          required
          value={dates.through}
          onChange={(e) => change({ ...dates, through: e.target.value })}
        />
      </label>
    </fieldset>
  );
}

function rangeLabel(value: ReadingRange) {
  return value.from + ' – ' + value.through;
}

export function BookPortrait({
  year,
  initialMonth,
  ...source
}: PortraitSource & { year: number; initialMonth?: number | undefined }) {
  const [month, setMonth] = useState(initialMonth ?? 0);
  const [dates, setDates] = useState(() => yearDates(year));
  const [range, applyDates] = useState(dates);
  const [custom, enableDates] = useState(false);
  const [otherDates, editOtherDates] = useState(() => yearDates(year === 1 ? 2 : year - 1));
  const [compareRange, applyComparison] = useState(otherDates);
  const [language, applyLanguage] = useState('');
  const [languageDraft, editLanguage] = useState('');
  const languageKey = canonicalLanguageKey(languageDraft);
  const [chart, setChart] = useState<ReadingChart>('format');
  const [bucketWidths, setWidths] = useState<ReadingBucketWidths>({});
  const [table, setTable] = useState(false);
  const [compare, select] = useState<Comparison>('none');
  const [other, setOther] = useState(year === 1 ? 2 : year - 1);
  const [filters, filter] = useState<Filter[]>([]);
  const monthField = useRef<HTMLButtonElement>(null);
  const groupingField = useRef<HTMLButtonElement>(null);
  const lastFilter = useRef<HTMLButtonElement>(null);
  const followFilter = useRef(false);
  useLayoutEffect(() => {
    if (!followFilter.current) return;
    followFilter.current = false;
    (lastFilter.current ?? groupingField.current)?.focus();
  }, [filters]);
  const [draft, change] = useState(String(other));
  const invalid = !/^[1-9][0-9]{0,3}$/.test(draft) || Number(draft) === year;
  const shelf = compare === 'shelves';
  const dnf = compare === 'abandoned';
  const comparingDates = custom && compare === 'year';
  const duplicate = comparingDates && sameRange(dates, otherDates);
  const validRange = validDates(dates, year) && (!comparingDates || (validDates(otherDates) && !duplicate));
  const home = chart === 'home' || filters.some((item) => item.chart === 'home');
  const allowed = (key: ReadingChart, mode: Comparison) =>
    mode === 'abandoned'
      ? shelfChart(key) || key === 'reason'
      : mode === 'shelves'
        ? shelfChart(key)
        : key !== 'reason';
  function compareWith(mode: Comparison) {
    select(mode);
    if (!allowed(chart, mode)) setChart(mode === 'abandoned' ? 'reason' : 'genre');
  }
  const choose = (item: Filter, keyboard: boolean) => {
    if (item.chart === 'month') {
      setMonth(Number(item.key));
      if (keyboard) monthField.current?.focus();
      return;
    }
    followFilter.current = keyboard;
    filter((list) => [...list.filter((active) => active.chart !== item.chart), item]);
  };
  const period = custom ? rangeLabel(range) : month ? monthName(month) + ' ' + year : String(year);
  const returnTo = `/${getLocale()}/library/insights?year=${year}` + (month ? '&month=' + month : '');
  const diary = `/${getLocale()}${diaryReturnContext({ year, ...(month ? { month } : {}), returnTo })}`;
  return (
    <section className="@container/portrait min-w-0 space-y-4 border-b py-4" aria-labelledby="book-portrait">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="book-portrait" className="text-xl font-semibold">
          {m.library_portrait_title()} · {period}
        </h2>
        <a className="ui-control text-sm font-medium text-destination underline-offset-4 hover:underline" href={diary}>
          {m.library_activity_history()} · {custom ? year : period}
        </a>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-3 @min-[44rem]/portrait:grid-cols-4">
        <ChoiceField
          ref={monthField}
          label={m.library_insights_month()}
          items={[
            { value: '0', label: m.library_portrait_year() },
            { value: 'range', label: m.library_portrait_range() },
            ...Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: monthName(i + 1) })),
          ]}
          wrap
          value={custom ? 'range' : String(month)}
          onValueChange={(value) => {
            enableDates(value === 'range');
            setMonth(value === 'range' ? 0 : Number(value));
            if (value === 'range' && chart === 'month') setChart('genre');
          }}
        />
        <ChoiceField
          ref={groupingField}
          label={m.library_portrait_by()}
          wrap
          items={readingCharts
            .filter((key) => allowed(key, compare) && (!custom || key !== 'month'))
            .map((value) => ({ value, label: chartTitle(value) }))}
          value={chart}
          onValueChange={setChart}
        />
        <ChoiceField
          label={m.library_portrait_compare()}
          wrap
          items={(['none', 'year', 'shelves', 'abandoned'] as const).map((value) => ({
            value,
            label: {
              none: m.library_portrait_none(),
              year: custom ? m.library_portrait_other_range() : m.library_portrait_other(),
              shelves: m.library_portrait_shelves(),
              abandoned: m.library_portrait_dnf(),
            }[value],
            disabled: filters.some((item) => !allowed(item.chart, value)),
          }))}
          value={compare}
          onValueChange={compareWith}
        />
        <ChoiceField
          label={m.library_portrait_view()}
          items={[
            { value: 'bars', label: m.library_portrait_bars() },
            { value: 'table', label: m.library_portrait_values() },
          ]}
          value={table ? 'table' : 'bars'}
          onValueChange={(value) => setTable(value === 'table')}
        />
      </div>
      {isReadingLengthChart(chart) && (
        <LengthControls
          key={chart}
          chart={chart}
          width={bucketWidths[chart] ?? readingBucketDefaults[chart]}
          filtered={filters.some((item) => item.chart === chart)}
          apply={(width) => {
            setWidths((current) => ({ ...current, [chart]: width }));
            filter((current) => current.filter((item) => item.chart !== chart));
          }}
        />
      )}
      {custom && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!validRange) return;
            applyDates(dates);
            if (comparingDates) applyComparison(otherDates);
            else if (sameRange(dates, compareRange)) {
              const reset = yearDates(year === 1 ? 2 : year - 1);
              editOtherDates(reset);
              applyComparison(reset);
            }
          }}
        >
          <div className="flex flex-wrap items-end gap-3">
            <DateFields
              name={(comparingDates ? 'A · ' : '') + m.library_portrait_range()}
              dates={dates}
              change={setDates}
              year={year}
            />
            {comparingDates && (
              <DateFields name={'B · ' + m.library_portrait_other_range()} dates={otherDates} change={editOtherDates} />
            )}
            <Button
              type="submit"
              aria-label={m.editor_apply() + ' · ' + m.library_portrait_range()}
              disabled={!validRange}
            >
              {m.editor_apply()}
            </Button>
          </div>
          {duplicate && (
            <p role="alert" className="text-sm">
              {m.library_portrait_distinct_ranges()}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{m.library_portrait_precision()}</p>
        </form>
      )}
      {home && (
        <form
          className="space-y-1"
          onSubmit={(e) => {
            e.preventDefault();
            if (languageKey) applyLanguage(languageKey);
          }}
        >
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="reading-language">
              {m.library_portrait_home_language()}
              {language && ' · ' + language}
            </label>
            <Input
              id="reading-language"
              autoCapitalize="off"
              className="w-28"
              placeholder="en"
              maxLength={35}
              value={languageDraft}
              aria-invalid={!!languageDraft && !languageKey}
              onChange={(e) => editLanguage(e.target.value)}
            />
            <Button
              type="submit"
              aria-label={m.editor_apply() + ' · ' + m.library_portrait_home_language()}
              disabled={!languageKey}
            >
              {m.editor_apply()}
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">{m.studio_book_language_key_help()}</p>
        </form>
      )}
      {compare === 'year' && !custom && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!invalid) setOther(Number(draft));
          }}
        >
          <label htmlFor="compare-year" className="text-sm">
            {m.library_portrait_comparison_year()}
          </label>
          <Input
            id="compare-year"
            value={draft}
            inputMode="numeric"
            className="w-24"
            onChange={(e) => change(e.target.value)}
            aria-invalid={invalid}
          />
          <Button type="submit" disabled={invalid}>
            {m.editor_apply()}
          </Button>
        </form>
      )}
      {dnf && (
        <p className="text-sm text-muted-foreground">
          {m.library_portrait_abandoned()} · {m.library_portrait_reason_scope()}
        </p>
      )}
      {shelf && <p className="text-sm text-muted-foreground">{m.library_portrait_shelf_help()}</p>}
      {filters.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {filters.map((item) => (
            <Button
              type="button"
              variant="secondary"
              key={item.chart}
              ref={item === filters.at(-1) ? lastFilter : undefined}
              className="h-auto max-w-full scroll-mt-20 whitespace-normal"
              onClick={(event) => {
                followFilter.current = event.detail === 0;
                filter((list) => list.filter((value) => value !== item));
              }}
            >
              <span className="sr-only">{m.library_portrait_filtered()}</span>
              {chartTitle(item.chart)} · {item.label}
              <XIcon aria-hidden />
            </Button>
          ))}
        </div>
      )}
      {(!home || language) && (
        <BookReading
          {...source}
          options={{
            year,
            chart,
            bucketWidths,
            filters,
            reviewBooks: !custom,
            ...(month ? { month } : {}),
            ...(custom ? { range } : {}),
            ...(home ? { language } : {}),
            ...(shelf
              ? { cohorts: ['planned', 'owned'] }
              : dnf
                ? { cohorts: ['abandoned'] }
                : compare === 'year'
                  ? comparingDates
                    ? { compareRange }
                    : { compareYear: other }
                  : {}),
          }}
        >
          {(report) => {
            const value = report.series[0];
            return (
              <div className="space-y-5">
                {report.series.map(
                  (series) =>
                    series.cohort === 'read' && (
                      <div key={comparisonLabel(series, report)} className="space-y-2">
                        {compare === 'year' && (
                          <h3 className="font-semibold">
                            {report.range && report.compareRange
                              ? comparisonLabel(series, report) +
                                ' · ' +
                                rangeLabel(series === value ? report.range : report.compareRange)
                              : month
                                ? monthName(month) + ' ' + series.year
                                : series.year}
                          </h3>
                        )}
                        <Metrics value={series} />
                        {custom && series.unallocatedDays !== '0' && (
                          <p className="text-sm text-muted-foreground">
                            {m.library_portrait_interval_missing({ count: series.unallocatedDays })}
                          </p>
                        )}
                        {month > 0 && series.missingMonth !== '0' && (
                          <p className="text-sm text-muted-foreground">
                            {m.library_insights_unallocated()} · {series.missingMonth}
                          </p>
                        )}
                      </div>
                    ),
                )}
                {value.books === '0' && (
                  <p role="status" className="text-sm">
                    {m.library_portrait_empty()}
                  </p>
                )}
                <div className="grid min-w-0 items-start gap-5 @min-[44rem]/portrait:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
                  <Distribution report={report} choose={choose} table={table} />
                  <div className="min-w-0 space-y-3 text-sm">
                    {report.review && value.books !== '0' && (
                      <ReviewImage
                        year={year}
                        month={report.month}
                        filtered={filters.length > 0}
                        chart={chart}
                        review={report.review}
                        current={source.current}
                      />
                    )}
                    <p className="text-muted-foreground">{m.library_portrait_help()}</p>
                  </div>
                </div>
              </div>
            );
          }}
        </BookReading>
      )}
    </section>
  );
}

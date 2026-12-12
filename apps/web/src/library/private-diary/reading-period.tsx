import { monthName } from '../reported-months';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { DiaryAddress } from './address';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { ConsumptionSummary, DiaryReadFailure, ReportedYearRead, ReportedYearSummary } from './native';
import { reportPresentation, type ReportPresentation } from './presentation';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

type AllTimeRead = { kind: 'ready'; value: ConsumptionSummary } | DiaryReadFailure | { kind: 'not-selected' };
type BucketCounts = ReportedYearSummary['monthUnallocated'];
type SummaryCounts = Pick<
  ConsumptionSummary,
  'completedOccurrences' | 'distinctCompletedSubjects' | 'repeatOccurrences' | 'completedOccurrencesWithUnknownProfile'
> &
  Partial<Pick<BucketCounts, 'finishPrecision'>>;

function SummaryReading({
  summary,
  counts,
  children,
}: {
  summary: ConsumptionSummary | ReportedYearSummary;
  counts: SummaryCounts;
  children: (presentation: ReportPresentation) => ReactNode;
}) {
  const presentation = reportPresentation(summary, counts, getLocale());

  return (
    <div className="min-w-0 space-y-2">
      <dl className="grid grid-cols-3 items-end gap-x-3 text-sm">
        {Object.values(presentation.counts).map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <details className="border-y text-sm">
        <LibraryDisclosureSummary className="font-medium">{m.rw_progress_about_counts()}</LibraryDisclosureSummary>
        <div className="min-w-0 space-y-2 pb-3">
          {children(presentation)}
          <p className="text-xs text-muted-foreground">
            {presentation.snapshot.label} · <bdi dir="ltr">{presentation.snapshot.revision}</bdi>
          </p>
        </div>
      </details>
    </div>
  );
}

function YearBucket({ address, result }: { address: DiaryAddress; result: ReportedYearRead | null }) {
  if (result?.kind === 'denied' || result?.kind === 'closed') {
    return (
      <p role="status" className="h-auto min-w-0 [overflow-wrap:anywhere]">
        {result.kind === 'closed' ? m.platform_closed_message() : m.ctxw_denied()}
      </p>
    );
  }
  if (!result || result.kind !== 'ready' || result.value.year !== address.year) {
    return (
      <p role="status" className="h-auto min-w-0 [overflow-wrap:anywhere]">
        {m.library_diary_year_unavailable()}
      </p>
    );
  }

  const summary = result.value;
  const counts =
    address.month === undefined
      ? summary
      : address.month === 'unallocated'
        ? summary.monthUnallocated
        : summary.months.find((bucket) => bucket.month === address.month);

  if (!counts)
    return (
      <p role="status" className="h-auto min-w-0 [overflow-wrap:anywhere]">
        {m.library_diary_year_unavailable()}
      </p>
    );

  return (
    <SummaryReading summary={summary} counts={counts}>
      {(presentation) => (
        <>
          <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">
            {presentation.finishPrecision
              ? `${presentation.finishPrecision.label}: ${presentation.finishPrecision.value}`
              : presentation.precisionUnavailable}
          </p>
          <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.coverageMeaning}</p>
          <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">
            {presentation.unknownProfile.label}: {presentation.unknownProfile.value}
          </p>
          <p className="h-auto mt-1 min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.coverageScope}</p>
          <p className="h-auto mt-2 min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.ownerScope}</p>
          <p className="h-auto mt-2 min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.unknownHistory}</p>
          {presentation.ownerCoverage ? (
            <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.ownerCoverage}</p>
          ) : null}
        </>
      )}
    </SummaryReading>
  );
}

export function ReadingPeriod({
  address,
  returnTo,
  allTime,
  reportedYear,
  retry,
}: {
  address: DiaryAddress;
  returnTo: string;
  allTime: AllTimeRead;
  reportedYear: ReportedYearRead | null;
  retry: () => void;
}) {
  const allTimeSelected = address.year === undefined;
  const month = address.month;
  const title = allTimeSelected
    ? m.library_diary_period_all_time()
    : month === undefined
      ? m.library_diary_period_year({ year: address.year! })
      : month === 'unallocated'
        ? m.library_diary_period_unallocated({ year: address.year! })
        : m.library_diary_period_month({ month: monthName(month), year: address.year! });

  return (
    <section aria-labelledby="library-diary-active-period" className="min-w-0 space-y-4">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <div className="min-w-0">
          <h2 id="library-diary-active-period" className="h-auto text-lg font-semibold [overflow-wrap:anywhere]">
            {title}
          </h2>
        </div>
        <nav aria-label={m.library_diary_period_navigation()} className="flex min-w-0 flex-wrap gap-x-4">
          {!allTimeSelected && month !== undefined ? (
            <Link
              className={buttonVariants({
                variant: 'link',
                className: 'h-auto min-h-11 max-w-full px-0 whitespace-normal text-start [overflow-wrap:anywhere]',
              })}
              to="/library/history"
              search={{ year: address.year, returnTo }}
            >
              {m.library_diary_period_return_year({ year: address.year! })}
            </Link>
          ) : null}
          {!allTimeSelected ? (
            <Link
              className={buttonVariants({
                variant: 'link',
                className: 'h-auto min-h-11 max-w-full px-0 whitespace-normal text-start [overflow-wrap:anywhere]',
              })}
              to="/library/history"
              search={{ returnTo }}
            >
              {m.library_diary_all_time()}
            </Link>
          ) : null}
        </nav>
      </div>

      {!allTimeSelected ? <p className="text-sm text-muted-foreground">{m.library_diary_period_membership()}</p> : null}
      {allTimeSelected ? (
        allTime.kind === 'ready' ? (
          <SummaryReading summary={allTime.value} counts={allTime.value}>
            {(presentation) => (
              <>
                <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.coverageMeaning}</p>
                <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">
                  {presentation.unknownProfile.label}: {presentation.unknownProfile.value}
                </p>
                <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.coverageScope}</p>
                <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.precisionUnavailable}</p>
                <p className="h-auto min-w-0 text-sm [overflow-wrap:anywhere]">{presentation.unknownHistory}</p>
              </>
            )}
          </SummaryReading>
        ) : allTime.kind === 'denied' || allTime.kind === 'closed' ? (
          <p role="status" className="h-auto min-w-0 [overflow-wrap:anywhere]">
            {allTime.kind === 'closed' ? m.platform_closed_message() : m.ctxw_denied()}
          </p>
        ) : (
          <div aria-live="polite" className="min-w-0">
            <p role="status" className="h-auto [overflow-wrap:anywhere]">
              {m.library_diary_statistics_unavailable()}
            </p>
            <Button
              type="button"
              variant="outline"
              className="h-auto min-h-7 mt-2 max-w-full [overflow-wrap:anywhere]"
              onClick={retry}
            >
              {m.library_selection_retry()}
            </Button>
          </div>
        )
      ) : (
        <YearBucket address={address} result={reportedYear} />
      )}
    </section>
  );
}

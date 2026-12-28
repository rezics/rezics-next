import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { monthName, monthLink, ReportedMonths } from '../../reported-months';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { Link } from '@tanstack/react-router';
import type { DiaryAddress } from './address';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { ConsumptionSummary, DiaryReadFailure, ReportedYearRead, ReportedYearSummary } from './native';
import { reportPresentation } from './presentation';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';

type AllTimeRead = { kind: 'ready'; value: ConsumptionSummary } | DiaryReadFailure | { kind: 'not-selected' };
function SummaryReading({
  summary,
  counts,
}: {
  summary: ConsumptionSummary | ReportedYearSummary;
  counts: ConsumptionSummary | ReportedYearSummary['monthUnallocated'];
}) {
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const allTime = !('year' in summary);
  const presentation = reportPresentation(summary, counts, getLocale());
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <dl
        id={id + '-counts'}
        className={`${allTime && !expanded ? 'hidden @min-[50rem]/diary:grid' : 'grid'} grid-cols-3 items-end gap-x-3 text-sm`}
      >
        {Object.values(presentation.counts).map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-all text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <Button
        variant="ghost"
        type="button"
        className={`ui-control w-full whitespace-normal text-start justify-start gap-2 rounded-none border-y px-0 text-sm font-medium ${allTime ? 'order-first @min-[50rem]/diary:order-none' : ''}`}
        aria-expanded={expanded}
        aria-controls={allTime ? `${id}-counts ${id}` : id}
        onClick={() => setExpanded(!expanded)}
      >
        {allTime ? (
          <>
            <span className="me-auto @min-[50rem]/diary:hidden">{m.library_diary_all_time_counts()}</span>
            <span className="hidden @min-[50rem]/diary:inline">{m.rw_progress_about_counts()}</span>
          </>
        ) : (
          m.rw_progress_about_counts()
        )}
        <ChevronDown aria-hidden="true" className={expanded ? 'rotate-180' : ''} />
      </Button>
      <div id={id} hidden={!expanded} className="min-w-0 space-y-2 pb-3 text-sm">
        <p>
          {presentation.finishPrecision
            ? `${presentation.finishPrecision.label}: ${presentation.finishPrecision.value}`
            : presentation.precisionUnavailable}
        </p>
        <p>
          {presentation.unknownProfile.label}: {presentation.unknownProfile.value}
        </p>
        <p>{presentation.coverageMeaning}</p>
        <p>{presentation.coverageScope}</p>
        {presentation.ownerCoverage ? (
          <>
            <p>{presentation.ownerCoverage}</p>
            <p>{presentation.ownerScope}</p>
          </>
        ) : null}
        <p>{presentation.unknownHistory}</p>
        <p className="text-xs text-muted-foreground">
          {presentation.snapshot.label} · <bdi dir="ltr">{presentation.snapshot.revision}</bdi>
        </p>
      </div>
    </div>
  );
}

export function diaryPeriodTitle(address: Pick<DiaryAddress, 'year' | 'month'>) {
  const { year, month } = address;
  if (year === undefined) return m.library_diary_period_all_time();
  if (month === undefined) return m.library_diary_period_year({ year });
  if (month === 'unallocated') return m.library_diary_period_unallocated({ year });
  // Chinese year-month labels supply their own month suffix and use digits alongside the year.
  return m.library_diary_period_month({ month: getLocale().startsWith('zh') ? String(month) : monthName(month), year });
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
  retry: (() => void) | undefined;
}) {
  const allTimeSelected = address.year === undefined;
  const month = address.month;
  const result = allTimeSelected ? allTime : reportedYear;
  const yearSummary =
    !allTimeSelected && reportedYear?.kind === 'ready' && reportedYear.value.year === address.year
      ? reportedYear.value
      : null;
  const summary = allTimeSelected && allTime.kind === 'ready' ? allTime.value : yearSummary;
  const counts =
    yearSummary && month !== undefined
      ? month === 'unallocated'
        ? yearSummary.monthUnallocated
        : yearSummary.months.find((bucket) => bucket.month === month)
      : summary;
  const title = diaryPeriodTitle(address);

  return (
    <section aria-labelledby="library-diary-active-period" className="min-w-0 space-y-4">
      <div
        className={`${allTimeSelected && summary ? 'sr-only @min-[50rem]/diary:not-sr-only' : ''} flex min-w-0 flex-wrap items-center justify-between gap-x-3`}
      >
        <div className="min-w-0">
          <h2 id="library-diary-active-period" className="h-auto text-lg font-semibold [overflow-wrap:anywhere]">
            {title}
          </h2>
        </div>
        <nav aria-label={m.library_diary_period_navigation()} className="flex min-w-0 flex-wrap gap-x-4">
          {address.year !== undefined && typeof month === 'number' ? (
            <Link
              className={monthLink}
              to="/library/insights"
              search={{ year: String(address.year), month: String(month) }}
            >
              {m.library_insights_title()}
            </Link>
          ) : null}
          {!allTimeSelected && month !== undefined ? (
            <Link
              className={buttonVariants({
                variant: 'link',
                className: 'ui-control px-0 text-start',
              })}
              to="/library/history"
              search={{ year: address.year?.toString(), returnTo }}
            >
              {m.library_diary_period_return_year({ year: address.year! })}
            </Link>
          ) : null}
          {!allTimeSelected ? (
            <Link
              className={buttonVariants({
                variant: 'link',
                className: 'ui-control px-0 text-start',
              })}
              to="/library/history"
              search={{ returnTo }}
            >
              {m.library_diary_all_time()}
            </Link>
          ) : null}
        </nav>
      </div>

      {summary && counts ? (
        <>
          {!allTimeSelected ? (
            <p className="text-sm text-muted-foreground">{m.library_diary_period_membership()}</p>
          ) : null}
          <SummaryReading key={title} summary={summary} counts={counts} />
          {yearSummary ? (
            <details key={yearSummary.year} className="min-w-0">
              <LibraryDisclosureSummary className="text-sm font-medium text-primary">
                {m.rw_progress_compare_months()}
              </LibraryDisclosureSummary>
              <ReportedMonths
                summary={yearSummary}
                unallocated={m.library_diary_year_unallocated()}
                link={(value, label) => (
                  <Link
                    to="/library/history"
                    search={{ year: String(yearSummary.year), month: String(value), returnTo }}
                    aria-current={month === value ? 'page' : undefined}
                    className={monthLink}
                  >
                    {label}
                  </Link>
                )}
              />
            </details>
          ) : null}
        </>
      ) : result?.kind === 'denied' || result?.kind === 'closed' ? (
        <p role="status">{result.kind === 'closed' ? m.platform_closed_message() : m.ctxw_denied()}</p>
      ) : (
        <div className="min-w-0 space-y-2">
          <p role="status">
            {allTimeSelected ? m.library_diary_statistics_unavailable() : m.library_diary_year_unavailable()}
          </p>
          {retry ? (
            <Button className="ui-control" type="button" variant="outline" onClick={retry}>
              {m.library_progress_retry()}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

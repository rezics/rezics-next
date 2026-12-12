import type { ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { LibraryDisclosureSummary } from './disclosure-summary';
import type { ReportedYearSummary } from './private-diary/native';
import { reportPresentation } from './private-diary/presentation';

export function monthName(month: number) {
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2000, month - 1, 1)),
  );
}

export const monthLink =
  'inline-flex min-h-11 max-w-full items-center rounded-sm py-1 text-start font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-[current=page]:underline';

/** The bars compare the twelve supplied months. Year-only dates have no place on that scale. */
export function ReportedMonths({
  summary,
  unallocated,
  link,
}: {
  summary: Pick<ReportedYearSummary, 'year' | 'months' | 'monthUnallocated' | 'coverage' | 'currentness'>;
  unallocated: string;
  link: (month: number | 'unallocated', label: string) => ReactNode;
}) {
  const rows = [
    ...summary.months.map((row) => ({ month: row.month, label: monthName(row.month), row })),
    { month: 'unallocated' as const, label: unallocated, row: summary.monthUnallocated },
  ];
  // Only decorative lengths use floating point. Keep the supplied counts intact in every cell.
  const peak = Math.max(...summary.months.map((row) => Number(row.completedOccurrences)));
  const digits = Math.max(3, ...summary.months.map((row) => row.completedOccurrences.length));
  const cell = 'min-w-0 py-1 ps-3 text-end tabular-nums';
  const extra = cell + ' hidden w-[17%] @min-[36rem]/months:table-cell';
  return (
    <div className="@container/months min-w-0 [overflow-wrap:anywhere]">
      <table data-reported-months="" className="w-full table-fixed border-collapse text-sm">
        <caption className="sr-only">{m.library_insights_reported_year({ year: summary.year })}</caption>
        <thead className="text-muted-foreground">
          <tr className="[&_th]:pb-2 [&_th]:align-bottom [&_th]:font-medium">
            <th scope="col" className="w-[39%] text-start @min-[36rem]/months:w-1/4">
              {m.library_insights_month()}
            </th>
            <th scope="col" className={cell}>
              {m.library_insights_completed()}
            </th>
            <th scope="col" className={extra}>
              {m.library_insights_distinct()}
            </th>
            <th scope="col" className={extra}>
              {m.library_insights_repeats()}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ row, label, month }) => (
            <tr
              key={month}
              className="border-t border-border focus-within:bg-muted/40 hover:bg-muted/40 last:border-t-2"
            >
              <th scope="row" className="text-start font-normal">
                {link(month, label)}
              </th>
              <td className={cell}>
                <div className="flex min-w-0 items-center justify-end gap-3">
                  {month !== 'unallocated' && Number.isFinite(peak) && peak > 0 ? (
                    <span aria-hidden="true" className="h-1.5 min-w-4 flex-1 rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full bg-primary"
                        style={{ width: (Number(row.completedOccurrences) / peak) * 100 + '%' }}
                      />
                    </span>
                  ) : null}
                  <span
                    className="max-w-[60%] font-semibold"
                    style={{ width: month === 'unallocated' ? 'auto' : digits + 'ch' }}
                  >
                    {row.completedOccurrences}
                  </span>
                </div>
              </td>
              <td className={extra}>{row.distinctCompletedSubjects}</td>
              <td className={extra}>{row.repeatOccurrences}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="border-y text-sm">
        <LibraryDisclosureSummary className="font-medium">{m.rw_progress_month_details()}</LibraryDisclosureSummary>
        <dl className="divide-y">
          {rows.map(({ month, label, row }) => {
            const { counts, unknownProfile, finishPrecision } = reportPresentation(summary, row, getLocale());
            return (
              <div key={month} className="grid gap-1 py-3 tabular-nums @min-[36rem]/months:grid-cols-[1fr_3fr]">
                <dt className="font-medium">{label}</dt>
                <dd className="min-w-0 space-y-1">
                  <p className="@min-[36rem]/months:hidden">
                    {counts.distinct.label} · {counts.distinct.value} / {counts.repeats.label} · {counts.repeats.value}
                  </p>
                  <p>
                    {unknownProfile.label} · {unknownProfile.value}
                  </p>
                  <p className="text-muted-foreground">{finishPrecision?.value}</p>
                </dd>
              </div>
            );
          })}
        </dl>
      </details>
    </div>
  );
}

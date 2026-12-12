import { ReportedMonths, monthLink } from '../reported-months';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import { Link } from '@tanstack/react-router';
import type { DiaryAddress } from './address';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { ReportedYearRead } from './native';
import { reportPresentation, type ReportPresentation } from './presentation';
import { Button } from '@rezics/ui/shadcn/button';

function CountsView({ presentation }: { presentation: ReportPresentation }) {
  return (
    <dl className="grid grid-cols-2 gap-3">
      {[
        presentation.counts.completed,
        presentation.counts.distinct,
        presentation.counts.repeats,
        presentation.unknownProfile,
      ].map(({ label, value }) => (
        <div key={label} className="h-auto min-w-0 [overflow-wrap:anywhere]">
          <dt className="text-sm">{label}</dt>
          <dd className="text-xl font-semibold">{value}</dd>
        </div>
      ))}
      {presentation.finishPrecision ? (
        <div className="h-auto col-span-2 min-w-0 text-sm [overflow-wrap:anywhere]">
          <dt>{presentation.finishPrecision.label}</dt>
          <dd>{presentation.finishPrecision.value}</dd>
        </div>
      ) : null}
    </dl>
  );
}

/** Counts and bucket membership share the native reported finish-date contract. */
export function ReportedYearPanel({
  year,
  result,
  retry,
  address = { year },
}: {
  year: number;
  result: ReportedYearRead;
  retry: () => void;
  address?: DiaryAddress;
}) {
  const summary = result.kind === 'ready' && result.value.year === year ? result.value : null;
  const locale = getLocale();
  const presentation = summary ? reportPresentation(summary, summary, locale) : null;
  return (
    <section aria-labelledby="library-diary-year-summary" className="space-y-4">
      <h2 id="library-diary-year-summary" className="text-lg font-semibold">
        {m.library_diary_year_heading({ year })}
      </h2>
      {summary && presentation ? (
        <>
          {address.month === undefined ? <p className="text-sm">{presentation.yearHelp}</p> : null}
          <ReportedMonths
            summary={summary}
            unallocated={m.library_diary_year_unallocated()}
            link={(month, label) => (
              <Link
                to="/library/history"
                search={{ year, month, returnTo: address.returnTo }}
                aria-current={address.month === month ? 'page' : undefined}
                className={monthLink}
              >
                {label}
              </Link>
            )}
          />
          <details className="space-y-2 text-sm">
            <LibraryDisclosureSummary>{m.library_diary_year_heading({ year })}</LibraryDisclosureSummary>
            <CountsView presentation={presentation} />
            <p>{presentation.coverageMeaning}</p>
            {address.month === undefined ? <p>{presentation.coverageScope}</p> : null}
            <p>{presentation.ownerScope}</p>
            <p>{presentation.unknownHistory}</p>
            {presentation.ownerCoverage ? <p>{presentation.ownerCoverage}</p> : null}
            <p>
              {presentation.snapshot.label} · <bdi dir="ltr">{presentation.snapshot.revision}</bdi>
            </p>
          </details>
        </>
      ) : result.kind === 'denied' || result.kind === 'closed' ? (
        <p role="status">{result.kind === 'closed' ? m.platform_closed_message() : m.ctxw_denied()}</p>
      ) : (
        <>
          <p role="status">{m.library_diary_year_unavailable()}</p>
          <Button type="button" variant="outline" onClick={retry}>
            {m.library_selection_retry()}
          </Button>
        </>
      )}
    </section>
  );
}

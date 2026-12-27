import { Link } from '@tanstack/react-router';
import type { MouseEventHandler } from 'react';
import type { DiaryOccurrence, DiaryPage } from '@rezics/client';
import { formatJournalDate } from '@rezics/progress';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { LibraryDisclosureSummary } from '../../disclosure-summary';
import { diaryReturnContext, type DiaryAddress } from './address';
import { recordedDay, recordedDayLabel } from './timeline';

/** Group once, using retained work identities. Titles, current redirects and versions are not grouping keys. */
export function filmViewings(page: DiaryPage | null) {
  const groups = new Map<string, DiaryOccurrence[]>();
  for (const row of page?.occurrences ?? []) {
    if (!row.subject?.film || row.state !== 'completed') continue;
    const group = groups.get(row.subjectId);
    if (group) group.push(row);
    else groups.set(row.subjectId, [row]);
  }
  return groups;
}

export function filmVersion(row: DiaryOccurrence) {
  if (!row.versionSubjectId) return m.library_diary_film_none();
  return row.versionSubject?.label || m.library_diary_film_unavailable();
}

export function viewingDate(row: DiaryOccurrence) {
  const dates = row.reportedDates;
  if (dates.availability !== 'available') return m.library_diary_reported_unavailable();
  return dates.finishDate ? formatJournalDate(dates.finishDate) : m.library_diary_reported_not_reported();
}

export function FilmComparison({
  rows,
  address,
  returnTo,
  canOpenSession,
  onOpen,
}: {
  rows: DiaryOccurrence[];
  address: DiaryAddress;
  returnTo: string;
  canOpenSession: boolean;
  onOpen: MouseEventHandler<HTMLAnchorElement>;
}) {
  const locale = getLocale();
  const time = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', timeStyle: 'medium' });
  return (
    <details className="min-w-0 text-sm">
      <LibraryDisclosureSummary className="font-medium text-primary">
        {m.library_diary_film_compare({ count: new Intl.NumberFormat(locale).format(rows.length) })}
      </LibraryDisclosureSummary>
      <ol className="divide-y">
        {rows.map((row) => {
          const content = (
            <>
              <span className="font-medium tabular-nums">{viewingDate(row)}</span>
              <bdi lang={row.versionSubject?.language ?? undefined}>{filmVersion(row)}</bdi>
              <span className="col-span-full text-xs text-muted-foreground">
                {m.library_diary_recorded_start()} ·{' '}
                <time dateTime={row.recordedStartedAt}>
                  {recordedDayLabel(recordedDay(row.recordedStartedAt), locale)} ·{' '}
                  {time.format(new Date(row.recordedStartedAt))} UTC
                </time>
              </span>
            </>
          );
          const layout = 'grid min-w-0 gap-x-4 gap-y-1 py-2 @min-[26rem]/viewings:grid-cols-[9rem_1fr]';
          return (
            <li key={row.id} className="@container/viewings">
              {canOpenSession ? (
                <Link
                  className={
                    layout +
                    ' rounded-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring [&>bdi]:underline [&>bdi]:underline-offset-4'
                  }
                  data-history-return-key={row.id}
                  onClick={onOpen}
                  preload={false}
                  to="/library/progress/$id"
                  params={{ id: row.id }}
                  search={{ history: diaryReturnContext({ ...address, focus: row.id, returnTo }) }}
                >
                  {content}
                </Link>
              ) : (
                <div className={layout}>{content}</div>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

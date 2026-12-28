import { useId } from 'react';
import { type BookSelection, type BookOutcome, type BookConsent } from '@rezics/client/book-transfer';
import { ImportCheck } from '../../../features/import-review/controls';
import { insightsHref } from '../../activity/statistics/reading-insights/address';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ShellPathLink } from '../../../shell/path-link';
import { needsCheck } from './row';

export const noExtras: BookConsent = { completions: false, ratings: false, reviews: false, labels: false };
export const allExtras: BookConsent = { completions: true, ratings: true, reviews: true, labels: true };

export function Consent({
  available,
  consent,
  onChange,
  history,
  labels,
}: {
  history: boolean;
  labels: boolean;
  available: BookSelection[];
  consent: BookConsent;
  onChange: (value: BookConsent) => void;
}) {
  const id = useId();
  const options = [
    ['completions', m.book_transfer_dates, available.filter((row) => row.journal).length, history],
    ['ratings', m.book_transfer_ratings, available.filter((row) => row.journal?.units != null).length, history],
    ['reviews', m.book_transfer_reviews, available.filter((row) => row.journal?.reflection != null).length, history],
    ['labels', m.book_transfer_labels, available.reduce((count, row) => count + row.labels.length, 0), labels],
  ] as const;
  return (
    <div className="grid min-w-0 gap-3">
      <p>{m.book_transfer_skip()}</p>
      {available.length > 100 && <p className="max-w-prose text-sm text-muted-foreground">{m.book_transfer_large()}</p>}
      {options.map(([key, label, count, allowed]) =>
        count > 0 && allowed ? (
          <ImportCheck
            key={key}
            id={id + key}
            checked={consent[key]}
            label={label({ count })}
            onToggle={(checked) => onChange({ ...consent, [key]: checked })}
          />
        ) : null,
      )}
      <p className="max-w-prose text-sm text-muted-foreground">{m.book_transfer_history()}</p>
    </div>
  );
}

export function Results({
  outcomes,
  selections,
  total,
  sourceIssues,
  history,
}: {
  history: boolean;
  outcomes: Map<number, BookOutcome>;
  selections: BookSelection[];
  total: number;
  sourceIssues: Set<number>;
}) {
  let added = 0,
    kept = 0,
    dates = 0,
    ratings = 0,
    reviews = 0,
    labels = 0,
    check = 0;
  const years = new Set<number>();
  let held = false;
  for (const { lookup, journal } of selections) {
    const result = outcomes.get(lookup.ordinal);
    if (!result) continue;
    if (needsCheck(result)) held = true;
    if (needsCheck(result) || sourceIssues.has(lookup.ordinal)) check++;
    if (result.entry === 'added') added++;
    if (result.entry === 'kept') kept++;
    if (result.history?.outcome === 'verified' || result.history?.outcome === 'present') {
      if (journal?.finishDate) {
        dates++;
        years.add(journal.finishDate.year);
      }
      if (journal?.units != null) ratings++;
      if (journal?.reflection != null) reviews++;
    }
    if (result.labels) labels += result.labels.assigned.length + result.labels.existing.length;
  }
  const locale = getLocale();
  const ordered = [...years].sort((a, b) => b - a);
  return (
    <div className="space-y-2 tabular-nums">
      <p className="font-semibold">
        {m.book_transfer_report({ added, kept, skipped: total - selections.length, check })}
      </p>
      <p>{m.book_transfer_scores({ dates, ratings, reviews, labels })}</p>
      {held && <p>{m.book_transfer_hold()}</p>}
      {history && (
        <div className="flex flex-wrap gap-4">
          <ShellPathLink
            className="ui-control underline"
            href={ordered[0] ? insightsHref(ordered[0], locale) : `/${locale}/library/insights`}
          >
            {m.library_insights_title()} {ordered[0]}
          </ShellPathLink>
          <ShellPathLink className="ui-control underline" href={`/${locale}/library/history`}>
            {m.library_diary_heading()}
          </ShellPathLink>
        </div>
      )}
    </div>
  );
}

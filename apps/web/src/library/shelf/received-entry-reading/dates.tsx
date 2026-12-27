import { LibraryDisclosureSummary } from '../../disclosure-summary';
import type { Locale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { chapterInstant } from './chapter-time';
import type { PersonalLibraryEntry } from '../entries-read';

export function ReceivedEntryDates({
  entry,
  locale,
  isCurrent,
}: {
  entry: PersonalLibraryEntry;
  locale: string;
  isCurrent: () => boolean;
}) {
  const options = { locale: locale as Locale };
  const dates = [
    [m.library_entry_reading_created({}, options), entry.createdAt],
    [m.library_entry_reading_updated({}, options), entry.updatedAt],
    [m.library_entry_reading_last_activity({}, options), entry.lastActivityAt],
    [m.library_entry_reading_finished({}, options), entry.finishedAt],
  ] as const;
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  const date = (value: string) => {
    const instant = chapterInstant(value) ?? value;
    if (!Number.isFinite(Date.parse(instant))) return <bdi>{value}</bdi>;
    return <time dateTime={instant}>{format.format(new Date(instant))}</time>;
  };
  return (
    <section aria-labelledby="received-entry-dates" className="min-w-0 space-y-2 py-4">
      <h3 id="received-entry-dates" className="font-medium">
        {m.library_entry_reading_dates_heading({}, options)}
      </h3>
      <dl className="space-y-2 text-sm">
        {dates.map(([name, value]) => (
          <div key={name} className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-3 wrap-anywhere">
            <dt className="text-muted-foreground">{name}</dt>
            <dd>
              {value === undefined
                ? m.library_entry_reading_date_not_supplied({}, options)
                : value === null
                  ? m.library_entry_reading_date_empty({}, options)
                  : date(value)}
            </dd>
          </div>
        ))}
      </dl>
      <details
        data-entry-reading-exact-date=""
        onToggle={(event) => {
          if (!isCurrent() && event.currentTarget.open) event.currentTarget.open = false;
        }}
      >
        <LibraryDisclosureSummary
          className="w-fit text-sm text-muted-foreground underline-offset-2 hover:underline"
          onClick={(event) => {
            if (!isCurrent()) event.preventDefault();
          }}
        >
          {m.library_entry_reading_exact_value({}, options)}
        </LibraryDisclosureSummary>
        <dl className="space-y-2 rounded-lg bg-muted p-3 text-sm">
          {dates.map(([name, value]) =>
            value == null ? null : (
              <div key={name}>
                <dt>{name}</dt>
                <dd>
                  <code dir="ltr" className="break-all text-xs">
                    {value}
                  </code>
                </dd>
              </div>
            ),
          )}
        </dl>
        <p className="mt-2 text-sm text-muted-foreground">{m.library_entry_reading_dates_meaning({}, options)}</p>
      </details>
    </section>
  );
}

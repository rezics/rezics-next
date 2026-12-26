import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResourceIdentifier } from '../resource-identifier';
import {
  BOOK_EDITORIAL_LIMITS,
  platformRegistry,
  walkStructuralContent,
  type BookEditorialEntry,
  type BookEditorialSection,
  type ZoneLanguage,
} from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useState } from 'react';
import { isRecord, pageText } from '../features/pages/shared';
import { calendarDayDate, CalendarDayField } from '../library/calendar-day-field';
import { m } from '../paraglide/messages.js';

/** All nested daily blocks on this draft page share the same UTC calendar. */
export function otherEditorialDays(content: unknown, active: string): Set<string> {
  const days = new Set<string>();
  for (const { type, props } of walkStructuralContent(platformRegistry, content)) {
    if (type !== 'BookEditorial' || props.id === active || props.section !== 'daily' || !Array.isArray(props.entries))
      continue;
    for (const entry of props.entries)
      if (isRecord(entry) && typeof entry.day === 'string' && entry.day) days.add(entry.day);
  }
  return days;
}

type Plan = { entries: BookEditorialEntry[]; locale: ZoneLanguage };

/** A private draft summary uses only the choices and notes the editor already holds. */
export function BookEditorialPlan({
  section,
  title,
  locale,
  entries,
}: Plan & { section: BookEditorialSection; title: string }) {
  const options = { locale };
  const rows = section === 'daily' ? [...entries].sort((a, b) => (a.day ?? '').localeCompare(b.day ?? '')) : entries;
  return (
    <section className="min-w-0 space-y-3 rounded-lg border border-dashed border-border p-4 text-sm">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="wrap-anywhere">{title}</strong>
        <span className="text-xs text-muted-foreground">
          {m.curation_draft({}, options)} · {entries.length}/{BOOK_EDITORIAL_LIMITS[section]}
        </span>
      </header>
      {rows.length ? (
        <ol className="max-h-80 divide-y overflow-y-auto">
          {rows.map((entry) => {
            const note = pageText(entry.note, locale);
            return (
              <li key={entry.id} className="min-w-0 space-y-1 py-2 wrap-anywhere">
                {section === 'daily' && (
                  <p className="font-medium tabular-nums">
                    {entry.day ? (
                      <time dateTime={entry.day}>{entry.day} UTC</time>
                    ) : (
                      m.bd_desk_date_missing({}, options)
                    )}
                  </p>
                )}
                <p className="line-clamp-3" dir="auto" lang={note.lang}>
                  {note.text.trim() || m.bd_desk_note_missing({}, options)}
                </p>
                <NativeDisclosure label={m.bd_names_ids({}, options)} className="text-muted-foreground">
                  <dl className="flex flex-wrap gap-x-4 text-xs">
                    {(
                      [
                        [m.subject_work({}, options), entry.workId],
                        [m.bulk_operation_collection({}, options), entry.collectionId],
                        [m.studio_book_catalogue({}, options), entry.catalogueId],
                        [m.book_reader_chapter({}, options), entry.chapterId],
                      ] as const
                    ).map(([name, id], index) =>
                      id ? (
                        <div key={index}>
                          <dt>{name}</dt>
                          <dd>
                            <ResourceIdentifier value={id} label={name} locale={locale} />
                          </dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                </NativeDisclosure>
              </li>
            );
          })}
        </ol>
      ) : null}
      <p className="text-xs text-muted-foreground">{m.bd_desk_private({}, options)}</p>
    </section>
  );
}

export function BookScheduleDay({
  locale,
  entries,
  occupied,
  onAdd,
  onEdit,
}: Plan & {
  occupied?: ReadonlySet<string> | undefined;
  onAdd: (day: string) => void;
  onEdit: (id: string) => void;
}) {
  const id = useId();
  const [day, setDay] = useState('');
  const options = { locale };
  const matches = entries.filter((entry) => entry.day === day);
  const taken = occupied?.has(day);
  const full = entries.length >= BOOK_EDITORIAL_LIMITS.daily;
  return (
    <div className="min-w-0 space-y-2 rounded-md border border-border p-3">
      <CalendarDayField id={id} label={m.bd_desk_day({}, options)} value={day} onChange={setDay} />
      {calendarDayDate(day) && (
        <>
          <p role="status" className="text-sm wrap-anywhere">
            {taken
              ? m.bd_desk_other({}, options)
              : matches.length > 1
                ? m.book_curate_duplicate_day({}, options)
                : matches[0]
                  ? pageText(matches[0].note, locale).text.trim() || m.bd_desk_note_missing({}, options)
                  : full
                    ? m.bd_desk_full({ limit: BOOK_EDITORIAL_LIMITS.daily }, options)
                    : m.bd_desk_free({}, options)}
          </p>
          {matches.map((entry) => (
            <Button
              className="ui-control-sm"
              key={entry.id}
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onEdit(entry.id)}
            >
              {m.bd_desk_edit({ position: entries.indexOf(entry) + 1 }, options)}
            </Button>
          ))}
          {!taken && !matches.length && !full && (
            <Button type="button" size="sm" variant="outline" className="ui-control-sm" onClick={() => onAdd(day)}>
              {m.bd_desk_add({}, options)}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

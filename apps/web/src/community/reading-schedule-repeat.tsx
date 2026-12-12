import { Button } from '@rezics/ui/shadcn/button';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { isPublicationScopeId } from '../threads/publication-scope';
import { maxReadingMeetings } from './reading-schedule';

type Meeting = { date: string; edition: { id: string } | null };

type Props = {
  locale: string;
  date: string;
  editionId: string;
  rows: readonly Meeting[];
  remaining: number;
  onAdd: (dates: string[]) => void;
};

// Advance calendar components in UTC so the browser's time zone cannot move a meeting across a day.
function nextDates(date: string, interval: 7 | 14, count: number, occupied: Set<string>) {
  const cursor = new Date(date + 'T00:00:00Z');
  const dates: string[] = [];
  const skipped: string[] = [];
  while (dates.length < count) {
    cursor.setUTCDate(cursor.getUTCDate() + interval);
    if (cursor.getUTCFullYear() > 9999) break;
    const next = cursor.toISOString().slice(0, 10);
    if (occupied.has(next)) skipped.push(next);
    else dates.push(next);
  }
  return { dates, skipped };
}

export function RepeatMeetings(props: Props) {
  const { date, editionId, remaining } = props;
  const id = useId();
  const [open, setOpen] = useState(false);
  if (!isPublicationScopeId(editionId) || remaining < 1 || remaining >= maxReadingMeetings) return null;
  const start = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(start.getTime()) || start.getUTCFullYear() < 1 || start.toISOString().slice(0, 10) !== date)
    return null;

  return (
    <div className="min-w-0 space-y-3 sm:col-span-2">
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 max-w-full whitespace-normal"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {m.rm_edit_repeat()}
      </Button>
      <div id={id} hidden={!open}>
        {open && (
          <RepeatPreview
            {...props}
            onAdd={(dates) => {
              props.onAdd(dates);
              setOpen(false);
            }}
          />
        )}
      </div>
    </div>
  );
}

function RepeatPreview({ locale, date, editionId, rows, remaining, onAdd }: Props) {
  const [interval, setIntervalDays] = useState<7 | 14>(7);
  const [requested, setRequested] = useState(1);
  // Include pending removals so restoring one cannot duplicate a generated meeting.
  const occupied = new Set(rows.filter((row) => row.edition?.id === editionId).map((row) => row.date));
  const count = Math.min(requested, remaining);
  const { dates, skipped } = nextDates(date, interval, count, occupied);
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' });
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-3">
        <label className="grid min-w-0 gap-1">
          {m.rm_edit_repeat_interval()}
          <NativeSelect value={interval} onChange={(event) => setIntervalDays(event.target.value === '14' ? 14 : 7)}>
            <NativeSelectOption value={7}>{m.rm_edit_repeat_weekly()}</NativeSelectOption>
            <NativeSelectOption value={14}>{m.rm_edit_repeat_fortnightly()}</NativeSelectOption>
          </NativeSelect>
        </label>
        <label className="grid min-w-0 gap-1">
          {m.rm_edit_repeat_count()}
          <NativeSelect value={count} onChange={(event) => setRequested(Number(event.target.value))}>
            {Array.from({ length: remaining }, (_, index) => (
              <NativeSelectOption key={index} value={index + 1}>
                {index + 1}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </div>
      <div role="status" aria-atomic="true" className="space-y-1">
        {skipped.length > 0 && (
          <p className="text-muted-foreground">
            {m.rm_edit_repeat_skipped({ dates: skipped.map((day) => format.format(new Date(day))).join(' · ') })}
          </p>
        )}
        {dates.length < count ? (
          <p>{m.rm_edit_repeat_range()}</p>
        ) : (
          <ul className="flex flex-wrap gap-x-4 gap-y-1">
            {dates.map((day) => (
              <li key={day}>
                <time dateTime={day}>{format.format(new Date(day))}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Button
        type="button"
        className="h-auto min-h-11 max-w-full whitespace-normal"
        disabled={dates.length !== count}
        onClick={() => {
          if (dates.length === count) onAdd(dates);
        }}
      >
        {m.rm_edit_repeat_add()}
      </Button>
    </div>
  );
}

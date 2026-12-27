import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { downloadLocalBlob } from '../shell/local-download';
import { displayDay } from './calendar-day-field';
import { loanCalendarCopy } from './loan-calendar-copy';
import { loanCalendarFile } from './loan-calendar-export';
import type { LoansOrigin } from './loan-intent';
import type { LoanItem } from './loan-reading';
import { loanCalendarDay } from './loans-query';

export const eventRef = (id: string) => '#' + id.slice(-8);
export function eventTitle({ loan }: LoanItem) {
  const direction = loan.direction === 'lent' ? m.library_loans_lent() : m.library_loans_borrowed();
  return `${m.library_loans_calendar_summary()} · ${direction} ${eventRef(loan.id)}`;
}

type EventDraft = { item: LoanItem; title: string };
type Outcome = 'busy' | 'failed' | 'ready' | Map<string, string | undefined>;

export function useLoanCalendarDownload(origin: LoansOrigin) {
  const [outcome, setOutcome] = useState<Outcome>();
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => request.current?.abort(), [origin.isCurrent]);
  const copy = loanCalendarCopy(getLocale());
  async function download(form: HTMLFormElement, events: EventDraft[], includeLink = false) {
    if (request.current || !events.length || !origin.viewer || !origin.isCurrent('copy.list')) return;
    const current = new AbortController();
    request.current = current;
    const active = () =>
      !current.signal.aborted && form.isConnected && !form.closest('[hidden]') && origin.isCurrent('copy.list');
    setOutcome('busy');
    try {
      const { readLoanCalendar } = await import('./loans-actions');
      if (!active()) return;
      const copyIds = events.map(({ item }) => item.loan.copyId);
      const answer = await readLoanCalendar({ data: { copyIds }, signal: current.signal });
      if (!active()) return;
      if (answer?.sessionSubject !== origin.viewer) return setOutcome('failed');
      const open = new Map(answer.open.map((row) => [row.copyId, row]));
      const changed = new Map<string, string | undefined>();
      for (const {
        item: { loan, copy },
      } of events) {
        const row = open.get(loan.copyId);
        if (
          !row ||
          row.id !== loan.id ||
          row.copyRevision !== copy.revision ||
          row.direction !== loan.direction ||
          row.revision !== loan.revision ||
          row.dueOn !== loan.dueOn ||
          (row.state !== 'due' && row.state !== 'overdue')
        ) {
          changed.set(
            loan.id,
            row?.id === loan.id && row.dueOn !== loan.dueOn ? loanCalendarDay(row.dueOn) : undefined,
          );
        }
      }
      if (changed.size) return setOutcome(changed);
      if (open.size !== events.length || answer.open.length !== events.length) return setOutcome('failed');
      const file = loanCalendarFile(
        events.map(({ item, title }) => ({ loan: item.loan, title })),
        new Date(),
        includeLink ? { origin: window.location.origin, locale: getLocale() } : undefined,
      );
      if (!file) return setOutcome('failed');
      downloadLocalBlob(new Blob([file], { type: 'text/calendar;charset=utf-8' }), 'loan-due.ics');
      setOutcome('ready');
    } catch {
      if (active()) setOutcome('failed');
    } finally {
      request.current = null;
      if (!current.signal.aborted && !active()) setOutcome(undefined);
    }
  }
  const changed = outcome instanceof Map ? outcome : undefined;
  const message =
    outcome === 'busy'
      ? m.candidate_loading()
      : outcome === 'ready'
        ? copy.manual
        : outcome === 'failed'
          ? copy.retry
          : changed
            ? copy.failed
            : null;
  return { busy: outcome === 'busy', changed, download, reset: () => setOutcome(undefined), message };
}

export function CalendarCorrection({ day, next, id }: { day: string; next?: string | undefined; id: string }) {
  const copy = loanCalendarCopy(getLocale());
  return (
    <p className="text-sm">
      <strong className="block tabular-nums">
        {eventRef(id)} · <time dateTime={day}>{day}</time>
        {next && (
          <>
            {' '}
            → <time dateTime={next}>{next}</time>
          </>
        )}
      </strong>{' '}
      {next ? copy.move : copy.remove}
    </p>
  );
}

export function LoanEvent({
  item,
  origin,
  disabled,
  onRefresh,
}: {
  item: LoanItem;
  origin: LoansOrigin;
  disabled: boolean;
  onRefresh?: ((trigger: HTMLButtonElement) => void) | undefined;
}) {
  const id = useId();
  const { loan } = item;
  const locale = getLocale();
  const copy = loanCalendarCopy(locale);
  const { download, busy, changed, message, reset } = useLoanCalendarDownload(origin);
  const next = changed?.get(loan.id);
  if (!loan.dueOn) return null;
  return (
    <form
      data-slot="loan-calendar-form"
      className="grid min-w-0 max-w-prose justify-items-start gap-3 border-t border-border pt-4"
      onChange={() => !changed && reset()}
      onSubmit={(event) => {
        event.preventDefault();
        if (disabled || busy || changed || event.currentTarget.closest('[hidden]')) return;
        const values = new FormData(event.currentTarget);
        const title = values.get('title');
        if (typeof title === 'string' && title.trim())
          void download(event.currentTarget, [{ item, title }], values.get('includeLoanLink') === 'yes');
      }}
    >
      <div className="space-y-1">
        <p className="font-medium">
          {m.library_loans_calendar_day()} · <time dateTime={loan.dueOn}>{displayDay(loan.dueOn, locale)}</time>
        </p>
        <p id={id} className="text-sm text-muted-foreground">
          {copy.privacy} {m.library_loans_calendar_manual()}
        </p>
      </div>
      <label className="grid w-full min-w-0 gap-1">
        <span className="text-sm">{m.library_loans_calendar_title()}</span>
        <Input
          name="title"
          defaultValue={eventTitle(item)}
          required
          pattern=".*\S.*"
          maxLength={120}
          disabled={disabled || busy}
        />
      </label>
      <div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="includeLoanLink"
            value="yes"
            disabled={disabled || busy}
            aria-describedby={id + '-link'}
          />
          {m.library_loans_calendar_include_link()}
        </label>
        <p id={id + '-link'} className="text-sm text-muted-foreground">
          {m.library_loans_calendar_link_help()}
        </p>
      </div>
      {!changed && (
        <Button
          type="submit"
          aria-describedby={id}
          variant="outline"
          className="ui-control h-auto whitespace-normal"
          aria-disabled={busy}
          disabled={disabled}
        >
          {m.library_loans_calendar_download()}
        </Button>
      )}
      {message && (
        <p role="status" className="text-sm">
          {changed ? copy.changed : message} {next && <time dateTime={next}>{next}</time>}
        </p>
      )}
      {changed && onRefresh && (
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={disabled}
          onClick={(event) => origin.isCurrent('copy.list') && onRefresh(event.currentTarget)}
        >
          {m.library_loans_refresh()}
        </Button>
      )}
    </form>
  );
}

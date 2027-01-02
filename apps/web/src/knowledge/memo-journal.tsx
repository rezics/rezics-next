import { ResourceDetailsDialog } from '../resource-details';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt, type MemoPage } from './memo';
import { firstDate, MemoMonth, monthOf, nextMonth } from './memo-month';
import { day, midnight, shiftDay } from './memo-days';
import type { MemoPosition } from './memo-return';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export function MemoJournal({
  position,
  locale,
  choose,
  review,
  dayPage,
  revision,
  refresh,
  operations,
}: {
  position: MemoPosition;
  locale: string;
  choose: (date: string) => void;
  review?: ReactNode;
  dayPage: MemoPage | undefined;
  revision: number;
  refresh: () => void;
  operations: Pick<MemoOperations, 'read' | 'current'>;
}) {
  const date = day(position.filters.from);
  const today = day(new Date().toISOString());
  const calendar = useRef<HTMLButtonElement>(null);
  const [month, setMonth] = useState<string>();
  const [jump, setJump] = useState(date);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    setBusy(false);
    setNotice('');
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [revision, month, position]);
  const end = shiftDay(date, 3) > today ? today : shiftDay(date, 3);
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const number = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' });
  function go(value: string) {
    if (!operations.current()) return;
    if (value < firstDate || value > day(new Date().toISOString()) || midnight(value) >= midnight(value, true)) {
      setNotice(m.notes_daily_invalid());
      return;
    }
    request.current?.abort();
    request.current = null;
    setBusy(false);
    setNotice('');
    setJump(value);
    if (month) setMonth(undefined);
    if (value !== date) choose(value);
  }

  // Seek past the entire visible interval, including every page we have not visited.
  async function seek(later: boolean) {
    if (request.current || !operations.current()) return;
    const visit = new AbortController();
    request.current = visit;
    setBusy(true);
    setNotice('');
    const from = month ?? date;
    const result = await readWithin(
      (signal) =>
        operations.read(
          {
            kind: 'search',
            limit: 1,
            filters: later
              ? { from: month ? midnight(nextMonth(month)) : midnight(date, true), order: 'oldest' }
              : { until: midnight(from < firstDate ? firstDate : from) },
          },
          signal,
        ),
      visit.signal,
      20_000,
    ).catch(() => ({ state: 'unavailable' as const }));
    if (visit !== request.current || !operations.current()) return;
    request.current = null;
    setBusy(false);
    const first = result.state === 'page' && result.page.items[0];
    if (first && 'memoId' in first) {
      const found = day(memoCapturedAt(first));
      if (month) setMonth(monthOf(found));
      else go(found);
    } else if (result.state !== 'page' || result.page.next) setNotice(m.knowledge_private_unavailable());
    else setNotice(later ? m.notes_daily_no_later() : m.notes_daily_no_earlier());
  }

  const status = (busy || notice) && (
    <p role="status" className="px-2 py-1 text-sm text-muted-foreground">
      {busy ? m.knowledge_navigation_preparing() : notice}
    </p>
  );
  function navigation(byMonth: boolean) {
    return (
      <div
        className={
          !byMonth && review ? 'grid grid-cols-[1fr_auto_1fr] items-center gap-1' : 'flex flex-wrap justify-between'
        }
      >
        <Button
          type="button"
          className={knowledgeControl + ' min-w-0 px-1'}
          variant="ghost"
          aria-disabled={busy}
          onClick={() => void seek(false)}
        >
          <ChevronLeft aria-hidden /> {byMonth ? m.notes_month_earlier() : m.notes_daily_earlier()}
        </Button>
        {!byMonth && review}
        <Button
          type="button"
          className={knowledgeControl + ' min-w-0 px-1'}
          variant="ghost"
          aria-disabled={busy}
          onClick={() => void seek(true)}
        >
          {byMonth ? m.notes_month_later() : m.notes_daily_later()} <ChevronRight aria-hidden />
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-1">
      <span className="sr-only" role="status">
        {full.format(new Date(date))}
      </span>
      <form
        className="flex flex-wrap items-center gap-1"
        onSubmit={(event) => {
          event.preventDefault();
          go(jump);
        }}
      >
        <Input
          className="ui-touch-target min-w-28 w-auto flex-1"
          aria-label={m.notes_daily_date()}
          type="date"
          required
          min={firstDate}
          max={today}
          value={jump}
          onChange={(event) => setJump(event.target.value)}
        />
        {jump !== date && (
          <Button
            type="submit"
            size="icon"
            className="ui-touch-target"
            aria-label={m.notes_daily_go()}
            title={m.notes_daily_go()}
          >
            <ArrowRight aria-hidden />
          </Button>
        )}
        <Button
          type="button"
          className={knowledgeControl}
          variant="ghost"
          onClick={() => go(day(new Date().toISOString()))}
        >
          {m.notes_daily_today()}
        </Button>
        <Button
          type="button"
          className={knowledgeControl + ' px-2'}
          aria-haspopup="dialog"
          ref={calendar}
          aria-expanded={!!month}
          variant="ghost"
          onClick={() => setMonth(month ? undefined : monthOf(date))}
        >
          <CalendarDays aria-hidden /> {m.notes_month_open()}
        </Button>
      </form>
      <ResourceDetailsDialog
        label={m.notes_month_open()}
        triggerRef={calendar}
        open={!!month}
        onOpenChange={(next) => {
          if (!next) setMonth(undefined);
        }}
      >
        {month && (
          <MemoMonth
            month={month}
            browse={setMonth}
            date={date}
            today={today}
            locale={locale}
            choose={go}
            operations={operations}
            dayPage={dayPage}
            unfilteredStart={!position.cursor && !position.filters.q}
            revision={revision}
            refresh={refresh}
          />
        )}
        {navigation(true)}
        {status}
      </ResourceDetailsDialog>
      <div className="grid grid-cols-7" role="group" aria-label={full.format(new Date(date))}>
        {Array.from({ length: 7 }, (_, i) => {
          const label = shiftDay(end, i - 6);
          if (label < firstDate || midnight(label) >= midnight(label, true)) return <span key={i} />;
          const value = new Date(label);
          return (
            <Button
              key={label}
              type="button"
              variant={label === date ? 'default' : 'ghost'}
              className="h-auto min-h-14 min-w-0 flex-col gap-0 rounded-xl px-0 py-1 tabular-nums"
              aria-pressed={label === date}
              aria-label={full.format(value)}
              title={full.format(value)}
              onClick={() => go(label)}
            >
              <span className="max-w-full truncate text-xs">{weekday.format(value)}</span>
              <span className="text-base font-semibold">{number.format(value)}</span>
            </Button>
          );
        })}
      </div>
      {navigation(false)}
      {!month && status}
    </div>
  );
}

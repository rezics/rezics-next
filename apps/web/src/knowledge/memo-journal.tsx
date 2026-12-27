import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { memoCapturedAt } from './memo';
import { day, midnight, shiftDay } from './memo-days';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export function MemoJournal({
  date,
  locale,
  choose,
  review,
  operations,
}: {
  date: string;
  locale: string;
  choose: (date: string) => void;
  review?: ReactNode;
  operations: Pick<MemoOperations, 'read' | 'current'>;
}) {
  const today = day(new Date().toISOString());
  const [jump, setJump] = useState(date);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  useLayoutEffect(() => {
    return () => {
      request.current++;
    };
  }, []);
  const start = '0001-01-02';
  const end = shiftDay(date, 3) > today ? today : shiftDay(date, 3);
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const number = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' });
  function go(value: string) {
    if (!operations.current()) return;
    if (value < start || value > day(new Date().toISOString()) || midnight(value) >= midnight(value, true)) {
      setNotice(m.notes_daily_invalid());
      return;
    }
    request.current++;
    setBusy(false);
    setNotice('');
    setJump(value);
    choose(value);
  }

  // Seek past the whole day, including every page we haven't visited. No month scan or speculative reads.
  async function seek(later: boolean) {
    if (busy || !operations.current()) return;
    const visit = ++request.current;
    setBusy(true);
    setNotice('');
    const result = await operations.read({
      kind: 'search',
      limit: 1,
      filters: later ? { from: midnight(date, true), order: 'oldest' } : { until: midnight(date) },
    });
    if (visit !== request.current || !operations.current()) return;
    setBusy(false);
    const first = result.state === 'page' && result.page.items[0];
    if (first && 'memoId' in first) go(day(memoCapturedAt(first)));
    else if (result.state !== 'page' || result.page.next) setNotice(m.knowledge_private_unavailable());
    else setNotice(later ? m.notes_daily_no_later() : m.notes_daily_no_earlier());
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
          className="ui-touch-target w-auto flex-1"
          aria-label={m.notes_daily_date()}
          type="date"
          required
          min={start}
          max={today}
          value={jump}
          onChange={(event) => setJump(event.target.value)}
        />
        <Button
          type="submit"
          variant={jump === date ? 'ghost' : 'default'}
          size="icon"
          className="ui-touch-target"
          aria-label={m.notes_daily_go()}
          title={m.notes_daily_go()}
        >
          <ArrowRight aria-hidden />
        </Button>
        <Button
          type="button"
          className={knowledgeControl}
          variant="ghost"
          onClick={() => go(day(new Date().toISOString()))}
        >
          {m.notes_daily_today()}
        </Button>
      </form>
      <div className="grid grid-cols-7" role="group" aria-label={full.format(new Date(date))}>
        {Array.from({ length: 7 }, (_, i) => {
          const label = shiftDay(end, i - 6);
          if (label < start || midnight(label) >= midnight(label, true)) return <span key={i} />;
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
      <div className={review ? 'grid grid-cols-[1fr_auto_1fr] items-center gap-1' : 'flex flex-wrap justify-between'}>
        <Button
          type="button"
          className={knowledgeControl + ' min-w-0 px-1'}
          variant="ghost"
          aria-disabled={busy}
          onClick={() => void seek(false)}
        >
          <ChevronLeft aria-hidden /> {m.notes_daily_earlier()}
        </Button>
        {review}
        <Button
          type="button"
          className={knowledgeControl + ' min-w-0 px-1'}
          variant="ghost"
          aria-disabled={busy}
          onClick={() => void seek(true)}
        >
          {m.notes_daily_later()} <ChevronRight aria-hidden />
        </Button>
      </div>
      {(busy || notice) && (
        <p role="status" className="px-2 py-1 text-sm text-muted-foreground">
          {busy ? m.knowledge_navigation_preparing() : notice}
        </p>
      )}
    </div>
  );
}

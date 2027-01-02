import { createContext, useContext, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { Button } from '@rezics/ui/shadcn/button';
import { Calendar, CalendarDayButton } from '@rezics/ui/shadcn/calendar';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { midnight, shiftDay } from './memo-days';
import type { MemoPage } from './memo';
import type { MemoOperations } from './memo-workspace';
import { knowledgeControl } from './workspace';

export const firstDate = '0001-01-02';

export function monthOf(date: string) {
  return date.slice(0, 7) + '-01';
}

export function nextMonth(first: string) {
  return monthOf(shiftDay(first, 31));
}

// The calendar uses UTC for *labels*, even when a local date never happened.
// Only the interval endpoints use the device's local zone.
function label(value: Date) {
  return value.toISOString().slice(0, 10);
}

function intervals(month: string, today: string) {
  const dates: string[] = [];
  const dayBounds: string[] = [];
  const end = nextMonth(month);
  for (let date = month; date < end && date <= today; date = shiftDay(date, 1)) {
    if (date < firstDate || midnight(date) >= midnight(date, true)) continue;
    dates.push(date);
    dayBounds.push(midnight(date));
  }
  dayBounds.push(midnight(dates.at(-1)!, true));
  return { dates, dayBounds };
}

const Counts = createContext(new Map<string, number>());

function countText(count: number) {
  return count === 21 ? '20+' : String(count);
}

function CountedDay({ children, ...props }: ComponentProps<typeof CalendarDayButton>) {
  const count = useContext(Counts).get(label(props.day.date));
  return (
    <CalendarDayButton {...props} className={props.className + (count ? ' bg-muted font-semibold' : '')}>
      {children}
      {!!count && <strong className="text-xs leading-none">{countText(count)}</strong>}
    </CalendarDayButton>
  );
}

export function MemoMonth({
  month,
  date,
  today,
  locale,
  browse,
  choose,
  operations,
  dayPage,
  unfilteredStart,
  refresh,
  revision,
}: {
  month: string;
  date: string;
  today: string;
  locale: string;
  browse: (month: string) => void;
  choose: (date: string) => void;
  operations: Pick<MemoOperations, 'read' | 'current'>;
  dayPage: MemoPage | undefined;
  unfilteredStart: boolean;
  refresh: () => void;
  revision: number;
}) {
  const [retry, setRetry] = useState(0);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const range = useMemo(() => intervals(month, today), [month, today, zone, revision, retry]);
  const [renew, setRenew] = useState<typeof range>();
  const checking = renew === range;
  const [result, setResult] = useState<{
    range: typeof range;
    checking: boolean;
    counts: number[] | null | 'changed';
  }>();
  useEffect(() => {
    const visit = new AbortController();
    const current = () => !visit.signal.aborted && operations.current();
    async function read() {
      if (checking) await nextVisibleRead(visit.signal);
      if (!current()) return;
      const value = await readWithin(
        (signal) => operations.read({ kind: 'days', dayBounds: range.dayBounds }, signal),
        visit.signal,
        20_000,
      );
      if (current()) setResult({ range, checking, counts: value.state === 'days' ? value.counts : null });
    }
    void read().catch(() => {
      if (current()) setResult({ range, checking, counts: null });
    });
    return () => visit.abort();
  }, [range, checking, operations]);

  const counts = result?.range === range && result.checking === checking ? result.counts : undefined;
  const values = new Map<string, number>();
  if (Array.isArray(counts)) {
    counts.forEach((count, index) => values.set(range.dates[index]!, count));
    const selected = values.get(date);
    // A later page or text match can disprove zero, but cannot establish a total.
    // Retire the snapshot permanently, including after selecting another day.
    if (dayPage && selected !== undefined) {
      const size = dayPage.items.length;
      const conflict = unfilteredStart ? (dayPage.next ? selected !== 21 : selected !== size) : selected < size;
      if (conflict) {
        if (checking) setResult({ range, checking, counts: 'changed' });
        else setRenew(range);
      }
    }
  }
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const caption = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const title = (value: Date) => {
    const count = values.get(label(value));
    return [full.format(value), count === undefined ? '' : m.notes_month_count({ count: countText(count) })]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <div>
      <div
        role="status"
        className="flex items-center justify-between gap-1 px-1 py-1 text-sm text-muted-foreground [&_button]:text-foreground"
      >
        {counts === 'changed' ? (
          <>
            {m.notes_month_changed()}
            <Button variant="outline" className={knowledgeControl} onClick={refresh}>
              {m.notes_workspace_refresh()}
            </Button>
          </>
        ) : counts === null ? (
          <>
            {m.notes_month_error()}
            <Button variant="outline" className={knowledgeControl} onClick={() => setRetry((n) => n + 1)}>
              {m.knowledge_navigation_retry()}
            </Button>
          </>
        ) : counts ? (
          counts.some(Boolean) ? (
            m.notes_month_scope({ zone })
          ) : (
            m.notes_month_empty({ zone })
          )
        ) : (
          m.knowledge_navigation_preparing()
        )}
      </div>
      <Counts.Provider value={values}>
        <Calendar
          lang={locale}
          mode="single"
          required
          timeZone="UTC"
          today={new Date(today)}
          weekStartsOn={['de', 'fr', 'es', 'zh-Hans'].includes(locale) ? 1 : 0}
          showOutsideDays={false}
          startMonth={new Date(firstDate)}
          endMonth={new Date(today)}
          month={new Date(month)}
          selected={new Date(date)}
          onMonthChange={(value) => browse(monthOf(label(value)))}
          onSelect={(value) => choose(label(value))}
          disabled={(value) => !range.dates.includes(label(value))}
          labels={{
            labelPrevious: () => m.notes_month_previous(),
            labelNext: () => m.notes_month_next(),
            labelDayButton: title,
            labelWeekday: (value) => weekday.format(value),
            labelGrid: (value) => caption.format(value),
          }}
          formatters={{
            formatCaption: (value) => caption.format(value),
            formatWeekdayName: (value) => weekday.format(value),
          }}
          className="w-full p-0 [--cell-size:--spacing(11)]"
          components={{ DayButton: CountedDay }}
          classNames={{
            month: 'flex w-full flex-col gap-1',
            week: 'mt-0.5 flex w-full gap-0.5',
            day: 'group/day flex-1 min-w-0 p-0',
            day_button: 'min-w-0 h-11 aspect-auto gap-0.5 rounded-xl tabular-nums',
            today: 'rounded-xl ring-1 ring-inset ring-ring',
          }}
        />
      </Counts.Provider>
    </div>
  );
}

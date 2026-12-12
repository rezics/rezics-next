import { Button } from '@rezics/ui/shadcn/button';
import { useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { dailyActivity, Series } from './activity';
import { count } from './format';

type Day = ReturnType<typeof dailyActivity>[number];

function seriesLabel(key: Series) {
  return {
    release: m.rw_insights_releases,
    withdrawal: m.rw_insights_withdrawals,
    unclassified: m.rw_insights_unchecked,
    filing: m.rw_insights_filed,
    resolution: m.rw_insights_resolved,
  }[key]();
}

function seriesStyle(key: Series) {
  switch (key) {
    case 'release':
    case 'filing':
      return 'bg-foreground';
    case 'withdrawal':
    case 'resolution':
      return 'bg-[repeating-linear-gradient(135deg,currentColor_0_3px,transparent_3px_5px)] text-brand';
    case 'unclassified':
      return 'bg-muted-foreground/50 outline-1 -outline-offset-1 outline-dashed outline-muted-foreground';
  }
}

export function EventMark({ name }: { name: Series }) {
  return <span aria-hidden className={'inline-block size-3 shrink-0 rounded-xs ' + seriesStyle(name)} />;
}

type Props = {
  days: Day[];
  peak: number;
  book: boolean;
  partial: boolean;
  selected: Day | undefined;
  onSelect: (from: number | null) => void;
  listId: string;
};

export function Timeline({ days, peak, book, partial, selected, onSelect, listId }: Props) {
  const titleId = useId();
  const [focus, setFocus] = useState(
    () => selected?.from ?? days.find((day) => day.events.length)?.from ?? days[0]!.from,
  );
  const locale = getLocale();
  const full = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const dayNumber = new Intl.DateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' });
  const series: Series[] = book ? ['release', 'withdrawal'] : ['filing', 'resolution'];
  if (days.some(({ segments }) => segments.has('unclassified'))) series.push('unclassified');
  const compact = days.length > 7;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <h3 id={titleId} className="font-semibold">
          {m.rw_insights_daily()}
        </h3>
        <Button
          type="button"
          variant="ghost"
          className="min-h-10 gap-2 text-sm aria-pressed:bg-secondary pointer-coarse:min-h-11"
          aria-pressed={!selected}
          aria-controls={listId}
          onClick={() => onSelect(null)}
        >
          {m.rw_insights_all_dates()}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {m.rw_insights_filter_hint()}
        {partial && ' ' + m.rw_insights_bounds()}
      </p>
      <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {series.map((name) => (
          <span key={name} className="inline-flex items-center gap-2">
            <EventMark name={name} />
            {seriesLabel(name)}
          </span>
        ))}
      </div>
      <div
        role="toolbar"
        aria-labelledby={titleId}
        className={'grid grid-cols-7 gap-y-3 tabular-nums ' + (compact ? 'md:grid-cols-14' : '')}
      >
        {days.map((day, index) => {
          const total = day.events.length;
          const number = total.toLocaleString(locale);
          const label = [
            full.format(day.from) + ' UTC',
            ...series
              .filter((key) => day.segments.has(key))
              .map(
                (key) =>
                  seriesLabel(key) +
                  ' ' +
                  count({
                    value: day.segments.get(key)!,
                    partial: partial || (key !== 'unclassified' && day.segments.has('unclassified')),
                  }),
              ),
          ];
          if (!total) label.push(partial ? m.rw_insights_unknown() : m.rw_insights_empty());
          return (
            <Button
              key={day.from}
              type="button"
              variant="ghost"
              className="h-auto min-w-0 scroll-mt-32 scroll-mb-28 flex-col gap-0 rounded-md border-0 px-0 py-1 text-sm aria-pressed:bg-muted aria-pressed:ring-2 aria-pressed:ring-foreground aria-pressed:ring-inset focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring"
              aria-controls={listId}
              aria-pressed={selected === day}
              aria-label={label.join(' · ')}
              title={label.join(' · ')}
              tabIndex={focus === day.from ? 0 : -1}
              onFocus={() => setFocus(day.from)}
              onClick={() => onSelect(selected === day ? null : day.from)}
              onKeyDown={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey) return;
                const row = event.currentTarget.parentElement;
                if (!row) return;
                const columns =
                  event.key === 'ArrowUp' || event.key === 'ArrowDown'
                    ? getComputedStyle(row).gridTemplateColumns.split(' ').length
                    : 0;
                const moves: Record<string, number> = {
                  ArrowLeft: -1,
                  ArrowRight: 1,
                  ArrowUp: -columns,
                  ArrowDown: columns,
                  Home: -index,
                  End: days.length - 1 - index,
                };
                const step = moves[event.key];
                if (step === undefined) return;
                event.preventDefault();
                const target = Math.max(0, Math.min(days.length - 1, index + step));
                row.querySelectorAll('button')[target]?.focus();
              }}
            >
              <span
                aria-hidden
                className={
                  'flex w-full flex-col items-center justify-end border-b border-muted-foreground/50 ' +
                  (compact ? 'h-16' : 'h-28')
                }
              >
                <span className={total ? 'font-semibold' : 'font-normal text-muted-foreground'}>
                  {partial ? (total ? '≥' + number : '?') : number}
                </span>
                <span
                  className="flex w-3/5 max-w-12 flex-col-reverse overflow-hidden rounded-t-sm"
                  style={{ height: (total / peak) * (compact ? 40 : 88) }}
                >
                  {series.map((key) =>
                    day.segments.has(key) ? (
                      <span key={key} className={seriesStyle(key)} style={{ flex: day.segments.get(key) }} />
                    ) : null,
                  )}
                </span>
              </span>
              <span aria-hidden className="mt-1 block text-xs font-normal text-muted-foreground">
                {weekday.format(day.from)}
              </span>
              <span aria-hidden>{dayNumber.format(day.from)}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}

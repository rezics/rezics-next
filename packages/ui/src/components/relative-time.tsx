import { useState, useSyncExternalStore } from 'react';

const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;
const units = [
  ['year', 365 * day],
  ['month', 30 * day],
  ['day', day],
  ['hour', hour],
  ['minute', minute],
  ['second', 1_000],
] as const;

/** Elapsed units, independent of midnight, sorting or the surrounding posts. */
export function compactAge(instant: number, now: number | null, locale: string): string {
  const age = now === null ? NaN : now - instant;
  // A scheduled release is a date, never a positive age.
  if (!Number.isFinite(age) || age < 0)
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(instant);
  const [unit, size] = units.find(([, size]) => age >= size) ?? units[units.length - 1]!;
  // Several locales use the same narrow “m” for minutes and months.
  const amount = Math.floor(age / size);
  if (unit === 'month' && (locale === 'en' || locale.startsWith('en-'))) return amount + 'mo';
  const unitDisplay = unit === 'month' ? 'short' : 'narrow';
  const text = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay }).format(amount);
  return locale.startsWith('zh') ? text.replace(/\s/g, '') : text;
}

export function fullDateTime(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long', timeZone: 'UTC' }).format(
    new Date(value),
  );
}

// Feeds without a server clock share one minute tick, even across continuous pages.
let tick: ReturnType<typeof setInterval> | undefined;
let current: number | null = null;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!tick) {
    current = Date.now();
    tick = setInterval(() => {
      current = Date.now();
      for (const notify of listeners) notify();
    }, minute);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(tick);
      tick = undefined;
      current = null;
    }
  };
}
const snapshot = () => current;
const serverTime = () => null;
const fixedTime = () => () => {};

function useActivityClock(now: number | undefined) {
  const clock = useSyncExternalStore(now === undefined ? subscribe : fixedTime, snapshot, serverTime);
  return now ?? clock;
}

/** Use inspect outside links and disclosure triggers to make the exact instant available on touch. */
export function ActivityTime({
  value,
  locale,
  now,
  inspect,
  className,
  ...attributes
}: {
  value: string;
  locale: string;
  now?: string | undefined;
  inspect?: boolean;
  className?: string;
}) {
  const clock = useActivityClock(now === undefined ? undefined : Date.parse(now));
  const [expanded, setExpanded] = useState(false);
  const instant = Date.parse(value);
  if (!Number.isFinite(instant)) return null;
  const exact = fullDateTime(value, locale);
  const text = compactAge(instant, clock, locale);
  return (
    <time {...attributes} dateTime={value} title={exact} aria-label={exact} className={className}>
      {inspect ? (
        <button
          type="button"
          aria-label={expanded ? exact : `${text} · ${exact}`}
          aria-expanded={expanded}
          className="ui-touch-target min-h-6 max-w-full rounded-sm text-start underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
          onClick={() => setExpanded(!expanded)}
          onBlur={() => setExpanded(false)}
          onKeyDown={(event) => {
            if (expanded && event.key === 'Escape') {
              event.stopPropagation();
              setExpanded(false);
            }
          }}
        >
          {expanded ? exact : text}
        </button>
      ) : (
        text
      )}
    </time>
  );
}

/** Older shelf rows keep a calendar date so nearby entries can still be compared. */
export function RelativeTime({
  value,
  locale,
  now,
  timeZone,
}: {
  value: string | Date;
  locale: string;
  now?: Date;
  timeZone?: string;
}) {
  const date = new Date(value);
  const clock = useActivityClock(now?.getTime());
  const instant = date.getTime();
  if (!Number.isFinite(instant)) return null;
  const exact = new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeStyle: 'long', timeZone }).format(date);
  const text =
    clock !== null && instant <= clock && clock - instant < 7 * day
      ? compactAge(instant, clock, locale)
      : new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeZone }).format(date);
  return (
    <time dateTime={date.toISOString()} title={exact} aria-label={exact}>
      {text}
    </time>
  );
}

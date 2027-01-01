import {
  calendarInterval,
  calendarRangeBounds,
  isCalendarDate,
  readNativeCalendarDate,
  type CalendarDate,
  type CalendarInterval,
} from './calendar-date.ts';
import {
  EVENT_LIMITS,
  EVENT_PERIODS,
  type CalendarEventDate,
  type EventCard,
  type EventCriteria,
  type EventDate,
  type EventInstant,
  type StoryEventDate,
} from './event-search.ts';
import { uuidPattern } from './input.ts';

function record(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input);
}

function magnitude(input: unknown): input is number {
  return typeof input === 'number' && Number.isSafeInteger(input) && input >= 0;
}

export function isStoryDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[0-9]{2}-[0-9]{2}$/.test(value) || value.length !== 5) return false;
  // Without a year a leap day remains possible.
  return isCalendarDate({ year: 2000, month: Number(value.slice(0, 2)), day: Number(value.slice(3)) });
}

/** Shift by whole units at the asserted precision without iterating a user-controlled number of days. */
function shift(date: CalendarDate, amount: number): CalendarDate {
  if (!amount) return date;
  const n = BigInt(amount);
  const year = BigInt(date.year);
  if (date.month === undefined) return { year: Number(year + n) };
  if (date.day === undefined) {
    const index = BigInt(date.month - 1) + n;
    const remainder = ((index % 12n) + 12n) % 12n;
    return { year: Number(year + (index - remainder) / 12n), month: Number(remainder) + 1 };
  }
  // The proleptic Gregorian calendar repeats every 400 years. Only one cycle on either side
  // of a positive reference year ever enters Date, including for BCE and extended years.
  const anchor = 2000 + (date.year % 400);
  const shifted = new Date(Date.UTC(anchor, date.month - 1, date.day + Number(n % 146097n)));
  return {
    year: Number(year + BigInt(shifted.getUTCFullYear() - anchor) + (n / 146097n) * 400n),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function instantInterval(value: unknown): CalendarInterval | undefined {
  if (!record(value) || !isCalendarDate(value)) return;
  if (Object.keys(value).some((key) => !['year', 'month', 'day', 'approximate', 'before', 'after'].includes(key)))
    return;
  if (value.approximate !== undefined && typeof value.approximate !== 'boolean') return;
  if (value.before !== undefined && !magnitude(value.before)) return;
  if (value.after !== undefined && !magnitude(value.after)) return;
  const first = shift(value, -(value.before ?? 0));
  const last = shift(value, value.after ?? 0);
  if (!isCalendarDate(first) || !isCalendarDate(last)) return;
  return { lower: calendarInterval(first).lower, upper: calendarInterval(last).upper };
}

/** Preserve uncertainty separately from precision. A bare circa qualifier never invents a numerical radius. */
export function readEventInstant(content: unknown, approximate = false): EventInstant | undefined {
  if (!record(content)) return;
  const { before = 0, after = 0, ...point } = content;
  if (!magnitude(before) || !magnitude(after)) return;
  const date = readNativeCalendarDate(point);
  if (!date) return;
  const result = {
    ...date,
    ...(approximate ? { approximate } : {}),
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
  };
  return instantInterval(result) ? result : undefined;
}

export function eventInterval(date: CalendarEventDate): CalendarInterval | undefined {
  const start = instantInterval(date.start);
  if (!start || date.end === undefined) return start;
  const end = instantInterval(date.end);
  if (!end || start.lower > end.upper) return;
  return { lower: start.lower, upper: end.upper };
}

function progress(value: unknown): boolean {
  return magnitude(value) && value >= 1 && value <= EVENT_LIMITS.progress;
}

export function isEventDate(input: unknown): input is EventDate {
  if (input === null) return true;
  if (!record(input)) return false;
  if (input.axis === 'calendar') {
    if (Object.keys(input).some((key) => !['axis', 'start', 'end'].includes(key))) return false;
    return Boolean(eventInterval(input as CalendarEventDate));
  }
  if (
    input.axis !== 'story' ||
    typeof input.work !== 'string' ||
    uuidPattern.exec(input.work)?.[0] !== input.work ||
    !progress(input.revealAt) ||
    (input.position !== undefined && !progress(input.position)) ||
    (input.date !== undefined && !isStoryDate(input.date)) ||
    (input.period !== undefined && (!input.date || !EVENT_PERIODS.some((p) => p === input.period)))
  )
    return false;
  return Object.keys(input).every((key) => ['axis', 'work', 'revealAt', 'position', 'date', 'period'].includes(key));
}

export function eventIsApproximate(date: CalendarEventDate): boolean {
  return [date.start, date.end].some((value) => value?.approximate || value?.before || value?.after);
}

/** Call on already visible current facts. A calendar without a range also lists undated events. */
export function eventDateMatches(date: EventDate, criteria: EventCriteria): boolean {
  if (!isEventDate(date)) return false;
  if (criteria.axis === 'story') {
    return date?.axis === 'story' && date.work === criteria.work && date.revealAt <= criteria.through;
  }
  if (!date) return criteria.range === undefined;
  if (date.axis !== 'calendar') return false;
  if (criteria.range === undefined) return true;
  if (!criteria.includeApproximate && eventIsApproximate(date)) return false;
  const range = calendarRangeBounds(criteria.range);
  const interval = eventInterval(date);
  return Boolean(
    range &&
    interval &&
    (!range.lower || range.lower <= interval.upper) &&
    (!range.upper || range.upper >= interval.lower),
  );
}

function chronology(date: StoryEventDate): string | null {
  if (date.position !== undefined) return 'p' + String(date.position).padStart(10, '0');
  if (!date.date) return null;
  return 'd' + date.date + '-' + (date.period ? EVENT_PERIODS.indexOf(date.period) + 1 : 0);
}

/** Compare keys within one axis and work. Unknown keys sort last in either direction, then ID ascending. */
export function eventOrderKey(date: EventDate, order: 'chronology' | 'reveal' = 'chronology'): string | null {
  if (!date || !isEventDate(date)) return null;
  if (date.axis === 'calendar') return calendarInterval(date.start).lower;
  const key = chronology(date);
  return order === 'reveal' ? String(date.revealAt).padStart(10, '0') + '-' + (key ?? 'z') : key;
}

export function compareEvents(
  left: Pick<EventCard, 'id' | 'date'>,
  right: Pick<EventCard, 'id' | 'date'>,
  criteria: EventCriteria,
): number {
  const order = criteria.axis === 'story' ? criteria.order : undefined;
  const a = eventOrderKey(left.date, order);
  const b = eventOrderKey(right.date, order);
  if (a === b) return left.id === right.id ? 0 : left.id < right.id ? -1 : 1;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a < b ? -1 : 1) * (criteria.direction === 'desc' ? -1 : 1);
}

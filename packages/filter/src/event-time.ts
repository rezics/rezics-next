import {
  calendarInterval,
  calendarRangeBounds,
  isCalendarDate,
  eventInterval,
  type CalendarEventDate,
} from './calendar-date.ts';
import {
  EVENT_LIMITS,
  EVENT_PERIODS,
  type EventCard,
  type EventCriteria,
  type EventDate,
  type StoryEventDate,
} from './event-search.ts';
import { uuidPattern } from './input.ts';

function record(input: unknown): input is Record<string, unknown> {
  return input !== null && typeof input === 'object' && !Array.isArray(input);
}

export function isStoryDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^[0-9]{2}-[0-9]{2}$/.test(value) || value.length !== 5) return false;
  // Without a year a leap day remains possible.
  return isCalendarDate({ year: 2000, month: Number(value.slice(0, 2)), day: Number(value.slice(3)) });
}

function progress(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= EVENT_LIMITS.progress;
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

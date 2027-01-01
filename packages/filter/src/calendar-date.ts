/** A Gregorian date at its represented precision, using astronomical year numbering. */
export type CalendarDate = { year: number; month?: number; day?: number };
export type CalendarInterval = { lower: string; upper: string };
export type CalendarRange = { gte?: string; lte?: string };

/** Dates use the astronomical year convention of CalendarRange. Uncertainty is in units of reported precision. */
export type EventInstant = CalendarDate & { approximate?: boolean; before?: number; after?: number };
export type CalendarEventDate = { axis: 'calendar'; start: EventInstant; end?: EventInstant };

const GREGORIAN = 'http://www.wikidata.org/entity/Q1985727';
const YEAR_BIAS = 10_000_000_000_000_000n;

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function daysInMonth(year: number, month: number): number {
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]!;
}

/** A missing component is precision, never an implicit January or first day. */
export function isCalendarDate(value: unknown): value is CalendarDate {
  if (!object(value) || typeof value.year !== 'number' || !Number.isSafeInteger(value.year)) return false;
  if (value.month === undefined) return value.day === undefined;
  if (typeof value.month !== 'number' || !Number.isInteger(value.month) || value.month < 1 || value.month > 12)
    return false;
  return (
    value.day === undefined ||
    (typeof value.day === 'number' &&
      Number.isInteger(value.day) &&
      value.day >= 1 &&
      value.day <= daysInMonth(value.year, value.month))
  );
}

/** Project the stored Wikibase historical year onto the astronomical calendar used by Search. */
export function readNativeCalendarDate(content: unknown): CalendarDate | undefined {
  if (!object(content) || content.calendarmodel !== GREGORIAN || typeof content.time !== 'string') return;
  if ([content.timezone, content.before, content.after].some((value) => value !== undefined && value !== 0)) return;
  const match = /^([+-][0-9]{4,})-([0-9]{2})-([0-9]{2})T00:00:00Z$/.exec(content.time);
  if (!match) return;
  const historicalYear = Number(match[1]);
  if (!Number.isSafeInteger(historicalYear) || historicalYear === 0) return;
  // Normalize before checking Gregorian leap days. In Wikibase, -0001 is 1 BCE.
  const year = historicalYear < 0 ? historicalYear + 1 : historicalYear;
  const month = Number(match[2]);
  const day = Number(match[3]);
  let date: CalendarDate;
  if (content.precision === 9 && month === 0 && day === 0) date = { year };
  else if (content.precision === 10 && day === 0) date = { year, month };
  else if (content.precision === 11 && month !== 0 && day !== 0) date = { year, month, day };
  else return;
  return isCalendarDate(date) ? date : undefined;
}

/** User endpoints: YYYY, YYYY-MM or YYYY-MM-DD; signed extended years are supported. */
export function readCalendarDate(value: unknown): CalendarDate | undefined {
  if (typeof value !== 'string') return;
  // A safe integer year has at most 16 digits; bound input before converting it.
  const match = /^([+-]?[0-9]{4,16})(?:-([0-9]{2})(?:-([0-9]{2}))?)?$/.exec(value);
  if (!match) return;
  const date: CalendarDate = {
    year: Number(match[1]),
    ...(match[2] === undefined ? {} : { month: Number(match[2]) }),
    ...(match[3] === undefined ? {} : { day: Number(match[3]) }),
  };
  return isCalendarDate(date) ? date : undefined;
}

function key(year: number, month: number, day: number): string {
  // Lexical keys avoid timestamps, timezone conversion and overflow in year * days.
  return `${(BigInt(year) + YEAR_BIAS).toString().padStart(17, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Interval edges describe uncertainty; neither edge is asserted to be the recorded date. */
export function calendarInterval(date: CalendarDate): CalendarInterval {
  if (!isCalendarDate(date)) throw new RangeError('Invalid Gregorian date');
  const firstMonth = date.month ?? 1;
  const lastMonth = date.month ?? 12;
  return {
    lower: key(date.year, firstMonth, date.day ?? 1),
    upper: key(date.year, lastMonth, date.day ?? daysInMonth(date.year, lastMonth)),
  };
}

/** Inclusive, open-ended range; undefined denotes a malformed, empty or reversed range. */
export function calendarRangeBounds(range: CalendarRange): Partial<CalendarInterval> | undefined {
  if (range.gte === undefined && range.lte === undefined) return;
  const start = range.gte === undefined ? undefined : readCalendarDate(range.gte);
  const end = range.lte === undefined ? undefined : readCalendarDate(range.lte);
  if ((range.gte !== undefined && !start) || (range.lte !== undefined && !end)) return;
  const lower = start && calendarInterval(start).lower;
  const upper = end && calendarInterval(end).upper;
  if (lower !== undefined && upper !== undefined && lower > upper) return;
  return { ...(lower === undefined ? {} : { lower }), ...(upper === undefined ? {} : { upper }) };
}

/** Possible overlap of represented intervals; missing dates never match a positive range. */
export function calendarRangeMatches(date: CalendarDate | undefined, range: CalendarRange): boolean {
  const bounds = calendarRangeBounds(range);
  if (!date || !isCalendarDate(date) || !bounds) return false;
  const interval = calendarInterval(date);
  return (
    (bounds.lower === undefined || interval.upper >= bounds.lower) &&
    (bounds.upper === undefined || interval.lower <= bounds.upper)
  );
}

function magnitude(input: unknown): input is number {
  return typeof input === 'number' && Number.isSafeInteger(input) && input >= 0;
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
  if (!object(value)) return;
  const { approximate, before = 0, after = 0 } = value;
  if (!isCalendarDate(value)) return;
  if (Object.keys(value).some((key) => !['year', 'month', 'day', 'approximate', 'before', 'after'].includes(key)))
    return;
  if (approximate !== undefined && typeof approximate !== 'boolean') return;
  if (!magnitude(before) || !magnitude(after)) return;
  const first = shift(value, -before);
  const last = shift(value, after);
  if (!isCalendarDate(first) || !isCalendarDate(last)) return;
  return { lower: calendarInterval(first).lower, upper: calendarInterval(last).upper };
}

/** Preserve uncertainty separately from precision. A bare circa qualifier never invents a numerical radius. */
export function readEventInstant(content: unknown, approximate = false): EventInstant | undefined {
  if (!object(content)) return;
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

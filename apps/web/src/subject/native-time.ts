export const GREGORIAN_CALENDAR = 'http://www.wikidata.org/entity/Q1985727';
export const JULIAN_CALENDAR = 'http://www.wikidata.org/entity/Q1985786';

type TimePrecision = 9 | 10 | 11;
export type UnsupportedReason = 'calendar' | 'precision' | 'timezone' | 'uncertainty' | 'value';

export type TimePresentation =
  | {
      state: 'supported';
      text: string;
      date: string;
      precision: TimePrecision;
      calendar: 'gregorian' | 'julian';
      structuredDate?: string;
    }
  | { state: 'unsupported'; reason: UnsupportedReason; text: string }
  | { state: 'somevalue' | 'novalue'; text: string };

type Calendar = typeof GREGORIAN_CALENDAR | typeof JULIAN_CALENDAR;
type TimeValue = Record<string, unknown> & {
  time: string;
  precision: TimePrecision;
  calendarmodel: Calendar;
  timezone?: number;
  before?: number;
  after?: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

function leapYear(year: string, calendar: Calendar): boolean {
  const value = Number(year.slice(-4));
  return calendar === JULIAN_CALENDAR ? value % 4 === 0 : value % 4 === 0 && (value % 100 !== 0 || value % 400 === 0);
}

function validDate(year: string, month: string, day: string, precision: TimePrecision, calendar: Calendar): boolean {
  const monthNumber = Number(month);
  const dayNumber = Number(day);
  if (precision === 9) return monthNumber === 0 && dayNumber === 0;
  if (monthNumber < 1 || monthNumber > 12) return false;
  if (precision === 10) return dayNumber === 0;
  const monthDays = [31, leapYear(year, calendar) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return dayNumber >= 1 && dayNumber <= monthDays[monthNumber - 1]!;
}

function structuredDate(
  year: string,
  month: string,
  day: string,
  precision: TimePrecision,
  calendar: Calendar,
  value: TimeValue,
): string | undefined {
  if (
    calendar !== GREGORIAN_CALENDAR ||
    year.startsWith('-') ||
    (value.timezone !== undefined && value.timezone !== 0) ||
    (value.before !== undefined && value.before !== 0) ||
    (value.after !== undefined && value.after !== 0)
  )
    return;
  const digits = year.slice(1).replace(/^0+/, '') || '0';
  if (digits === '0') return;
  const structuredYear = digits.length > 4 ? `+${digits}` : digits.padStart(4, '0');
  if (precision === 9) return structuredYear;
  if (precision === 10) return `${structuredYear}-${month}`;
  return `${structuredYear}-${month}-${day}`;
}

type SupportedTime = Extract<TimePresentation, { state: 'supported' }>;
type NativeTime =
  | (Omit<SupportedTime, 'text'> & { value: TimeValue })
  | { state: 'unsupported'; reason: UnsupportedReason; value?: unknown }
  | { state: 'somevalue' | 'novalue' };

function unsupported(reason: UnsupportedReason, value?: unknown): NativeTime {
  return { state: 'unsupported', reason, value };
}

/** Validate native precision, calendar and metadata without converting or filling positions. */
export function nativeTime(input: unknown): NativeTime {
  if (isRecord(input) && (input.type === 'somevalue' || input.type === 'novalue')) return { state: input.type };
  if (isRecord(input) && input.type === 'value') {
    if (!Object.hasOwn(input, 'content')) return unsupported('value');
    input = input.content;
  }
  if (!isRecord(input)) return unsupported('value');
  const value = input;
  if (
    Object.keys(value).some(
      (key) => !['time', 'precision', 'calendarmodel', 'timezone', 'before', 'after'].includes(key),
    )
  )
    return unsupported('value');
  if (!Number.isInteger(value.precision) || ![9, 10, 11].includes(value.precision as number))
    return unsupported('precision', value.precision);
  if (value.calendarmodel !== GREGORIAN_CALENDAR && value.calendarmodel !== JULIAN_CALENDAR)
    return unsupported('calendar', value.calendarmodel);
  if (Object.hasOwn(value, 'timezone') && (typeof value.timezone !== 'number' || !Number.isSafeInteger(value.timezone)))
    return unsupported('timezone');
  for (const key of ['before', 'after'] as const) {
    const uncertainty = value[key];
    if (
      Object.hasOwn(value, key) &&
      (typeof uncertainty !== 'number' || !Number.isSafeInteger(uncertainty) || uncertainty < 0)
    )
      return unsupported('uncertainty');
  }
  if (typeof value.time !== 'string' || value.time.length > 33) return unsupported('value');
  const match = /^([+-][0-9]{4,16})-([0-9]{2})-([0-9]{2})T00:00:00Z$/.exec(value.time);
  if (!match || !/[1-9]/.test(match[1]!.slice(1))) return unsupported('value');
  const precision = value.precision as TimePrecision;
  const calendar = value.calendarmodel as Calendar;
  const year = match[1]!;
  const month = match[2]!;
  const day = match[3]!;
  if (!validDate(year.slice(1), month, day, precision, calendar)) return unsupported('value');

  const date = precision === 9 ? year : precision === 10 ? `${year}-${month}` : `${year}-${month}-${day}`;
  const jsonLdDate = structuredDate(year, month, day, precision, calendar, value as TimeValue);
  return {
    state: 'supported',
    value: value as TimeValue,
    date,
    precision,
    calendar: calendar === GREGORIAN_CALENDAR ? 'gregorian' : 'julian',
    ...(jsonLdDate ? { structuredDate: jsonLdDate } : {}),
  };
}

type TimeLabels = {
  year: string;
  month: string;
  day: string;
  gregorian: string;
  julian: string;
  missing: string;
  timezone: (minutes: string) => string;
  uncertainty: (before: string, after: string) => string;
  time: (parts: { date: string; precision: string; calendar: string; metadata: string }) => string;
};

export function describeTime(
  { value, ...time }: Extract<NativeTime, { state: 'supported' }>,
  labels: TimeLabels,
): SupportedTime {
  const metadata: string[] = [];
  if (Object.hasOwn(value, 'timezone')) metadata.push(labels.timezone(String(value.timezone)));
  if (Object.hasOwn(value, 'before') || Object.hasOwn(value, 'after'))
    metadata.push(
      labels.uncertainty(
        Object.hasOwn(value, 'before') ? String(value.before) : labels.missing,
        Object.hasOwn(value, 'after') ? String(value.after) : labels.missing,
      ),
    );
  const text = labels.time({
    date: time.date,
    precision: time.precision === 9 ? labels.year : time.precision === 10 ? labels.month : labels.day,
    calendar: labels[time.calendar],
    metadata: metadata.length ? ` · ${metadata.join(' · ')}` : '',
  });
  return { ...time, text };
}

/** Preserve the stated date precision without printing the storage calendar alongside each title. */
export function readingDateText(presentation: SupportedTime, locale: string) {
  if (!presentation.structuredDate) return presentation.text;
  const [yearText, monthText, dayText] = presentation.structuredDate.split('-');
  const year = Number(yearText);
  // Intl's calendar range cannot represent the native reader's arbitrarily long signed years.
  if (year < 1 || year > 9999) return presentation.text;
  const anchor = new Date(0);
  anchor.setUTCFullYear(year, Number(monthText ?? 1) - 1, Number(dayText ?? 1));
  return new Intl.DateTimeFormat(locale, {
    calendar: 'gregory',
    timeZone: 'UTC',
    year: 'numeric',
    ...(presentation.precision >= 10 ? { month: 'long' as const } : {}),
    ...(presentation.precision === 11 ? { day: 'numeric' as const } : {}),
  }).format(anchor);
}

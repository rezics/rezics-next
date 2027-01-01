import {
  eventIsApproximate,
  type EventDate,
  type EventPeriod,
  type EventInstant,
  type EventScope,
} from '@rezics/filter';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';

export function eventLocale(language: string) {
  return { locale: locales.find((value) => value === language) ?? 'en' };
}

export function unitLabel(scope: EventScope, number: number, locale: string) {
  const options = eventLocale(locale);
  if (scope.axis === 'story' && scope.unit === 'chapter') return m.event_chapter({ number }, options);
  if (scope.axis === 'story' && scope.unit === 'part') return m.event_part({ number }, options);
  return m.event_episode({ number }, options);
}

function instant(value: EventInstant, locale: string) {
  const { year, month, day } = value;
  // Use the pattern for the given precision. Substituting the year keeps extended dates and BCE exact.
  const pattern = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    ...(year < 1 ? { era: 'short' as const } : {}),
    ...(month ? { month: 'short' as const } : {}),
    ...(day ? { day: 'numeric' as const } : {}),
    calendar: 'gregory',
    timeZone: 'UTC',
  });
  const anchor = new Date(Date.UTC(year < 1 ? -400 : 2000, (month ?? 1) - 1, day ?? 1));
  const number = new Intl.NumberFormat(locale, { useGrouping: false }).format(year < 1 ? 1 - year : year);
  return pattern
    .formatToParts(anchor)
    .map((part) => (part.type === 'year' ? number : part.value))
    .join('');
}

/** Distinguish a source's numeric uncertainty from a duration or a date with missing precision. */
export function dateEvidence(date: EventDate, locale: string) {
  if (date?.axis !== 'calendar') return [];
  const details: string[] = [];
  for (const bound of [date.start, date.end]) {
    if (!bound || (!bound.before && !bound.after)) continue;
    const unit = bound.day ? 'day' : bound.month ? 'month' : 'year';
    const format = new Intl.NumberFormat(locale, { style: 'unit', unit, unitDisplay: 'long' });
    const precision = m.time_uncertainty(
      {
        before: format.format(bound.before ?? 0),
        after: format.format(bound.after ?? 0),
      },
      eventLocale(locale),
    );
    details.push([instant(bound, locale), precision].join(' · '));
  }
  return details;
}

export function dateLabel(date: EventDate, locale: string) {
  const options = eventLocale(locale);
  if (!date) return m.event_unknown({}, options);
  if (date.axis === 'calendar') {
    function label(start: EventInstant) {
      const text = instant(start, locale);
      return eventIsApproximate({ axis: 'calendar', start }) ? m.event_circa({ date: text }, options) : text;
    }
    return [label(date.start), date.end && label(date.end)].filter(Boolean).join(' – ');
  }
  if (!date.date)
    return date.position !== undefined
      ? m.event_position({ number: date.position }, options)
      : m.event_unknown({}, options);
  const day = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    Date.UTC(2000, Number(date.date.slice(0, 2)) - 1, Number(date.date.slice(3))),
  );
  if (!date.period) return day;
  return day + ' · ' + eventPeriodLabel(date.period, locale);
}

export function eventPeriodLabel(value: EventPeriod, locale: string) {
  const period = {
    morning: m.event_morning,
    day: m.event_day,
    evening: m.event_evening,
    night: m.event_night,
  }[value];
  return period({}, eventLocale(locale));
}

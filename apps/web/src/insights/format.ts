import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import type { Count, Period } from './activity';

export const dayLabel = (days: number) =>
  new Intl.NumberFormat(getLocale(), { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(days);

export function timestamp(instant: string) {
  return (
    new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(
      new Date(instant),
    ) + ' UTC'
  );
}

export function dates({ from, until }: Period, locale = getLocale()) {
  // Range formatting can force two full slash dates together even with a long month.
  if (locale === 'zh-Hans' || locale === 'zh-Hant' || locale === 'ja') {
    const start = new Date(from);
    const end = new Date(until - 1);
    const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
    const sameMonth = sameYear && start.getUTCMonth() === end.getUTCMonth();
    const full: Intl.DateTimeFormatOptions = { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' };
    const first = new Intl.DateTimeFormat(locale, full).format(start);
    if (sameMonth && start.getUTCDate() === end.getUTCDate()) return first;
    const last = { ...full };
    if (sameYear) delete last.year;
    if (sameMonth) delete last.month;
    const separator = locale === 'ja' ? '～' : '–';
    return first + ' ' + separator + '\u00a0' + new Intl.DateTimeFormat(locale, last).format(end);
  }
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatRange(from, until - 1);
}

export function count({ value, partial }: Count) {
  const number = value.toLocaleString(getLocale());
  if (!partial) return number;
  return value ? m.rw_insights_at_least({ count: number }) : m.rw_insights_unknown();
}

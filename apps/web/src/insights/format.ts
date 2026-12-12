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

export function dates({ from, until }: Period) {
  return new Intl.DateTimeFormat(getLocale(), {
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

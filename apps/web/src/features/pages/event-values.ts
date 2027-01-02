import { isEventDate, readEventInstant } from '@rezics/filter';
import { m } from '../../paraglide/messages.js';
import { dateLabel, eventLocale } from '../../subject/event-time';
import type { Stmt } from './reading-values';

const civil = ['wdt:P585', 'schema:startDate', 'schema:endDate'];
export const eventStart = civil.slice(0, 2);

function qualifier(statement: Stmt, key: string) {
  const parts = statement.qualifiers.filter(({ property }) => property.id === key);
  const value = parts.length === 1 && parts[0]!.value;
  return value && value.type === 'value' ? value.content : undefined;
}

export function eventDateLabel(statement: Stmt, locale: string) {
  if (!civil.includes(statement.property.id) || statement.value.type !== 'value') return;
  const start = readEventInstant(statement.value.content, qualifier(statement, 'rezics:approximate') === 'circa');
  if (start) return dateLabel({ axis: 'calendar', start }, locale);
}

/** Disclosure, occurrence and work are meaningful only together on the same selected assertion. */
export function storySummary(statement: Stmt, locale: string, label: string) {
  if (statement.property.id !== 'rezics:storyWork' || statement.value.type !== 'value') return;
  const work = statement.value.content;
  function ordinal(key: string) {
    const content = qualifier(statement, key);
    if (
      content &&
      typeof content === 'object' &&
      'unit' in content &&
      content.unit === '1' &&
      'amount' in content &&
      typeof content.amount === 'string' &&
      /^\+[1-9]\d{0,9}$/.test(content.amount)
    )
      return Number(content.amount);
  }
  const revealAt = ordinal('rezics:revealAt');
  if (!revealAt) return;
  const position = ordinal('rezics:storyPosition');
  const date = qualifier(statement, 'rezics:storyDate');
  const period = qualifier(statement, 'rezics:storyPeriod');
  const occurrence = {
    axis: 'story' as const,
    work,
    revealAt,
    ...(position !== undefined && { position }),
    ...(date !== undefined && { date }),
    ...(period !== undefined && { period }),
  };
  if (!isEventDate(occurrence) || occurrence.axis !== 'story') return;
  return [
    label && label + ' ' + new Intl.NumberFormat(locale).format(revealAt),
    position && m.event_position({ number: position }, eventLocale(locale)),
    occurrence.date && dateLabel(occurrence, locale),
  ]
    .filter(Boolean)
    .join(' · ');
}

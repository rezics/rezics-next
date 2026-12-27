import { readNativeCalendarDate } from '@rezics/filter';
import type { Statement } from './item.ts';

/** Preserve the represented precision of an unqualified, exact Gregorian publication date. */
export function publicationDate(
  statement: Pick<Statement, 'value'> & { qualifiers?: readonly unknown[] },
): string | undefined {
  if (statement.qualifiers?.length || statement.value.type !== 'value') return;
  const date = readNativeCalendarDate(statement.value.content);
  if (!date || date.year <= 0) return;
  return [
    String(date.year).padStart(4, '0'),
    ...(date.month === undefined ? [] : [String(date.month).padStart(2, '0')]),
    ...(date.day === undefined ? [] : [String(date.day).padStart(2, '0')]),
  ].join('-');
}

import { eventInterval, readEventInstant } from '@rezics/filter/calendar';
import type { Violation } from './validate.ts';

type Report = (pointer: string, code: Violation['code']) => void;
const story = 'rezics:storyWork';
const point = 'wdt:P585';
const start = 'schema:startDate';
const end = 'schema:endDate';
const timed = new Set([point, start, end]);

function object(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value as Record<string, unknown>;
}

function content(raw: unknown): unknown {
  const value = object(object(raw)?.value);
  return value?.type === 'value' ? value.content : undefined;
}

/** A creation presents one complete occurrence. Later editorial selections are checked again when read. */
export function checkEventCreation(statements: Record<string, unknown>, add: Report): void {
  function first(id: string) {
    const entries = statements[id];
    return Array.isArray(entries) ? entries[0] : undefined;
  }
  if (first(story) && (first(point) || first(start) || first(end))) add('/statements/rezics:storyWork', 'unsupported');
  if (first(point) && (first(start) || first(end))) add('/statements/wdt:P585', 'unsupported');
  if (!first(end)) return;
  if (!first(start)) return add('/statements/schema:startDate', 'required');
  // Keep native calendars intact. Only comparable dates can establish that the span runs backwards.
  const from = readEventInstant(content(first(start)));
  const through = readEventInstant(content(first(end)));
  if (from && through && !eventInterval({ axis: 'calendar', start: from, end: through }))
    add('/statements/schema:endDate/0/value/content', 'out_of_range');
}

/** The work, reader progress and fictional chronology have a single citation and selection boundary. */
export function checkEventStatement(
  id: string,
  statement: Record<string, unknown>,
  pointer: string,
  add: Report,
): void {
  if (id !== story && id !== 'wdt:P710' && !timed.has(id)) return;
  if (id === story && typeof content(statement) !== 'string') add(`${pointer}/value`, 'required');
  const qualifiers = Array.isArray(statement.qualifiers) ? statement.qualifiers : [];
  const seen = new Set<string>();
  qualifiers.forEach((raw, index) => {
    const key = object(object(raw)?.property)?.id;
    if (typeof key !== 'string') return;
    const path = `${pointer}/qualifiers/${index}`;
    if (seen.has(key)) add(`${path}/property/id`, 'out_of_range');
    seen.add(key);
    const value = content(raw);
    if (value === undefined) return add(`${path}/value`, 'required');
  });
  if (
    id === story &&
    (!seen.has('rezics:revealAt') || (seen.has('rezics:storyPeriod') && !seen.has('rezics:storyDate')))
  )
    add(`${pointer}/qualifiers`, 'required');
}

import {
  canonicalQuantityDecimal,
  EVENT_TEMPORAL_PROPERTIES,
  eventInterval,
  eventIsApproximate,
  eventOrderKey,
  isEventDate,
  readEventInstant,
  type EventDate,
} from '@rezics/filter';
import type { IndexedStatement } from './source.ts';

export const STORY_WORK = 'rezics:storyWork';

type Value = Readonly<{ property: string; content: unknown }>;
export type EventAssertion = Value & Readonly<{ qualifiers: readonly Value[] }>;

function pointQuantity(input: unknown) {
  if (!input || typeof input !== 'object' || !('unit' in input) || input.unit !== '1' || !('amount' in input)) return;
  const amount = canonicalQuantityDecimal(input.amount);
  if (amount === undefined || !/^[1-9][0-9]{0,9}$/.test(amount)) return;
  if ('lowerBound' in input && canonicalQuantityDecimal(input.lowerBound) !== amount) return;
  if ('upperBound' in input && canonicalQuantityDecimal(input.upperBound) !== amount) return;
  return Number(amount);
}

function singleton(rows: readonly Value[], property: string) {
  const values = rows.filter((row) => row.property === property);
  return values.length > 1 ? null : values[0];
}

/** A clock and reveal point belong to the same assertion as the work. Any ambiguity withholds the event. */
function storyDate({ content, qualifiers }: EventAssertion): EventDate | undefined {
  const reveal = singleton(qualifiers, 'rezics:revealAt');
  const position = singleton(qualifiers, 'rezics:storyPosition');
  const date = singleton(qualifiers, 'rezics:storyDate');
  const period = singleton(qualifiers, 'rezics:storyPeriod');
  if (!reveal || position === null || date === null || period === null) return;
  const order = position && pointQuantity(position.content);
  if ((position && !order) || (date && !date.content) || (period && !period.content)) return;
  const result = {
    axis: 'story',
    work: content,
    revealAt: pointQuantity(reveal.content),
    ...(position && { position: order }),
    ...(date && { date: date.content }),
    ...(period && { period: period.content }),
  };
  if (isEventDate(result)) return result;
}

function instant(row: EventAssertion) {
  const circa = singleton(row.qualifiers, 'rezics:approximate');
  if (circa === null || (circa && circa.content !== 'circa')) return;
  return readEventInstant(row.content, !!circa);
}

/** Null is an undated real event. Undefined is ambiguous or invalid evidence, never an undated story. */
export function resolveEventDate(rows: readonly EventAssertion[]): EventDate | undefined {
  const story = rows.filter((row) => row.property === STORY_WORK);
  if (story.length) return story.length === 1 && rows.length === 1 ? storyDate(story[0]!) : undefined;
  const point = rows.filter((row) => row.property === 'wdt:P585');
  const starts = rows.filter((row) => row.property === 'schema:startDate');
  const ends = rows.filter((row) => row.property === 'schema:endDate');
  if (!point.length && !starts.length && !ends.length) return null;
  if (point.length + starts.length !== 1 || ends.length > 1 || (point.length && ends.length)) return;
  const start = instant((point[0] ?? starts[0])!);
  const end = ends[0] && instant(ends[0]);
  if (!start || (ends.length && !end)) return;
  const result = { axis: 'calendar' as const, start, ...(end && { end }) };
  if (eventInterval(result)) return result;
}

export type EventProjection = {
  order?: string;
  reveal_order?: string;
  lower?: string;
  upper?: string;
  approximate?: boolean;
  work?: string;
  reveal_at?: number;
};

/** A single-valued projection preserves endpoint correlation and same-work disclosure. */
export function projectEventTime(statements: readonly IndexedStatement[]): EventProjection | undefined {
  const rows: EventAssertion[] = [];
  for (const statement of statements) {
    if (!EVENT_TEMPORAL_PROPERTIES.some((key) => key === statement.property)) continue;
    rows.push({
      property: statement.property,
      content: statement.property === STORY_WORK ? statement.value : statement.eventTime,
      qualifiers: (statement.qualifiers ?? []).map(({ property, value, facet }) => ({
        property,
        content: facet?.kind === 'quantity' ? facet : value,
      })),
    });
  }
  if (!rows.length) return;
  const date = resolveEventDate(rows);
  if (!date) return;
  const order = eventOrderKey(date);
  if (date.axis === 'calendar') return { order: order!, ...eventInterval(date), approximate: eventIsApproximate(date) };
  return {
    work: date.work,
    reveal_at: date.revealAt,
    ...(order && { order }),
    reveal_order: eventOrderKey(date, 'reveal')!,
  };
}

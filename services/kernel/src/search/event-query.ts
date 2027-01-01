import {
  calendarRangeBounds,
  eventOrderKey,
  type EventCriteria,
  type EventDate,
  type FilterDocument,
} from '@rezics/filter';
import { EVENT_INDEX_RELATIONS } from './catalogue-properties.ts';
import type { EventPlan } from './event-admission.ts';
import { compileFilter } from './filter.ts';
import type { EventHitPlan } from './query.ts';
import { compileText } from './text.ts';

export function orderKey(date: EventDate, criteria: EventCriteria) {
  return eventOrderKey(date, criteria.axis === 'story' ? criteria.order : undefined);
}

/** This exact dependency set is checked against the generation before a chronological seek.
 * Qualifier roles and all other properties are resolved solely by the live selection. */
export function eventIndexRelations({ relations }: EventCriteria) {
  return (relations ?? []).filter(({ property }) => EVENT_INDEX_RELATIONS.some((key) => key === property));
}

/** PostgreSQL sorts retained key bytes ascending before the native UUID. Complement the key including
 * its terminator to reverse prefixes and keep the separate missing marker last in either direction. */
export function eventOrderBytes(date: EventDate, criteria: EventCriteria) {
  const key = orderKey(date, criteria);
  if (key === null) return Buffer.from([1]);
  const value = Buffer.from('\0' + key + '\0');
  if (criteria.direction === 'desc') for (let i = 1; i < value.length; i++) value[i] = 255 - value[i]!;
  return value;
}

/** Only the Global view may narrow by the indexed dates, text or relationships. Editorial selections
 * can replace every one of those fields. Their candidate stream is the complete Event type family. */
export function eventHitPlan(
  plan: EventPlan,
  generation: number,
  size: number,
  after?: readonly [string | null, string],
): EventHitPlan {
  const { types, text, criteria } = plan;
  const clauses: Record<string, unknown>[] = [{ terms: { type: [...types] } }];
  if (criteria.axis === 'story') {
    clauses.push(
      { term: { 'event.work': criteria.work } },
      { range: { 'event.reveal_at': { lte: criteria.through } } },
    );
  } else if (criteria.range) {
    const bounds = calendarRangeBounds(criteria.range)!;
    if (bounds.lower) clauses.push({ range: { 'event.upper': { gte: bounds.lower } } });
    if (bounds.upper) clauses.push({ range: { 'event.lower': { lte: bounds.upper } } });
    if (!criteria.includeApproximate) clauses.push({ term: { 'event.approximate': false } });
  } else clauses.push({ bool: { must_not: [{ exists: { field: 'event.work' } }] } });
  const indexed = eventIndexRelations(criteria);
  if (indexed.length) {
    const filter: FilterDocument = {
      and: indexed.map(({ property, in: values, concept }) => ({
        statement: {
          property,
          in: values,
          ...(concept && { concept }),
        },
      })),
    };
    clauses.push(compileFilter(filter, { prefix: 'event', relationOverflow: true }).query);
  }
  // A withheld term in the index must never exclude a row that matches the reader's selected text.
  const compiled = text && compileText(text, { field: 'search_text', prefix: 't' });
  return {
    sort: criteria.direction === 'desc' ? 'event-desc' : 'event-asc',
    orderField: criteria.axis === 'story' && criteria.order === 'reveal' ? 'event.reveal_order' : 'event.order',
    filter: { bool: { filter: clauses } },
    ...(compiled && !compiled.leaves.some((leaf) => leaf.negated) && { query: compiled.query }),
    generation,
    size,
    ...(after && { after }),
  };
}

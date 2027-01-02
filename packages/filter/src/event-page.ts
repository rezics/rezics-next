import {
  EVENT_LIMITS,
  type EventCard,
  type EventCriteria,
  type EventSearchPage,
  type EventTarget,
} from './event-search.ts';
import { compareEvents, eventDateMatches, isEventDate } from './event-time.ts';
import { uuidPattern } from './input.ts';

function fields(input: unknown, keys: readonly string[]): input is Record<string, unknown> {
  return (
    input !== null &&
    typeof input === 'object' &&
    !Array.isArray(input) &&
    Object.keys(input).every((key) => keys.includes(key))
  );
}

function id(input: unknown): input is string {
  return typeof input === 'string' && uuidPattern.exec(input)?.[0] === input;
}

function text(input: unknown, max: number = EVENT_LIMITS.label): input is string {
  return typeof input === 'string' && input.length <= max && input.trim().length > 0;
}

function target(value: Record<string, unknown>): value is Record<string, unknown> & EventTarget {
  return id(value.subjectId) && text(value.name);
}

export function isEventSourceUrl(value: unknown): value is string {
  if (!text(value, EVENT_LIMITS.url) || !/^https?:\/\//i.test(value) || /[\s\\]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

function card(input: unknown, criteria: EventCriteria): input is EventCard {
  if (
    !fields(input, ['id', 'type', 'name', 'description', 'date', 'relations', 'sources']) ||
    !id(input.id) ||
    !text(input.type, 256) ||
    !text(input.name) ||
    (input.description !== undefined && !text(input.description, EVENT_LIMITS.description)) ||
    !isEventDate(input.date) ||
    !eventDateMatches(input.date, criteria) ||
    !Array.isArray(input.relations) ||
    input.relations.length > EVENT_LIMITS.cardRelations ||
    !Array.isArray(input.sources) ||
    input.sources.length > EVENT_LIMITS.sources
  )
    return false;
  for (const relation of input.relations) {
    if (
      !fields(relation, ['property', 'subjectId', 'name', 'role', 'propertyLabel']) ||
      !target(relation) ||
      !text(relation.property, 128) ||
      (relation.propertyLabel !== undefined && !text(relation.propertyLabel)) ||
      (relation.role !== undefined && (!fields(relation.role, ['subjectId', 'name']) || !target(relation.role)))
    )
      return false;
  }
  for (const source of input.sources) {
    if (
      !fields(source, ['label', 'property', 'url', 'subjectId']) ||
      !text(source.label) ||
      (source.url !== undefined && !isEventSourceUrl(source.url)) ||
      (source.subjectId !== undefined && !id(source.subjectId)) ||
      (source.property !== undefined && !text(source.property, 128))
    )
      return false;
  }
  return true;
}

/** Refuse an entire mismatched page, including its cursor. A consumer cannot repair it by dropping rows. */
export function isEventSearchPage(
  input: unknown,
  criteria: EventCriteria,
  limit: number = EVENT_LIMITS.page,
  cursor?: string,
): input is EventSearchPage {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > EVENT_LIMITS.page ||
    !fields(input, ['representation', 'state', 'next', 'events', 'as_of']) ||
    input.representation !== 'events-v1' ||
    (input.next !== null && (!text(input.next, EVENT_LIMITS.cursor) || input.next === cursor || /\s/u.test(input.next)))
  )
    return false;
  if (input.state === 'preparing')
    return input.next !== null && !Object.hasOwn(input, 'events') && !Object.hasOwn(input, 'as_of');
  if (
    input.state !== 'ready' ||
    !text(input.as_of, 64) ||
    !/^\d{4}-\d{2}-\d{2}T/.test(input.as_of) ||
    !Number.isFinite(Date.parse(input.as_of)) ||
    !Array.isArray(input.events) ||
    input.events.length > limit
  )
    return false;
  const ids = new Set<string>();
  let previous: EventCard | undefined;
  for (const item of input.events) {
    if (!card(item, criteria) || ids.has(item.id) || (previous && compareEvents(previous, item, criteria) >= 0))
      return false;
    ids.add(item.id);
    previous = item;
  }
  return true;
}

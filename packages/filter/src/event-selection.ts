import { calendarRangeBounds, type CalendarRange } from './calendar-date.ts';
import {
  EVENT_LIMITS,
  type EventCriteria,
  type EventRelationFilter,
  type EventScope,
  type EventSelection,
} from './event-search.ts';
import {
  appendPointer,
  array,
  fail,
  ownValue,
  parseConceptSelection,
  record,
  requiredValue,
  stringValue,
  uuidPattern,
} from './input.ts';

function uuid(value: unknown, path: string): string {
  if (typeof value !== 'string') fail(path, 'invalid_type');
  if (uuidPattern.exec(value)?.[0] !== value) fail(path, 'invalid_format');
  return value;
}

function dateRange(value: unknown, path: string): CalendarRange {
  const fields = record(value, path);
  const range: CalendarRange = {};
  for (const key of Object.getOwnPropertyNames(fields)) {
    const at = appendPointer(path, key);
    if (key !== 'gte' && key !== 'lte') fail(at, 'unknown_field');
    range[key] = stringValue(ownValue(fields, key, at), at, false);
  }
  if (!calendarRangeBounds(range)) fail(path, 'invalid_format');
  return range;
}

function list<T>(value: unknown, pointer: string, limit: number, parse: (value: unknown, path: string) => T): T[] {
  const items = array(value, pointer, limit);
  const result: T[] = [];
  for (let i = 0; i < items.length; i++) {
    const path = appendPointer(pointer, i);
    result.push(parse(ownValue(items, i, path), path));
  }
  return result;
}

function relation(input: unknown, path: string): EventRelationFilter {
  const fields = record(input, path);
  const raw = requiredValue(fields, 'property', path + '/property');
  // Context local names may contain a hyphen. Global properties retain the catalogue grammar.
  const property =
    typeof raw === 'string' && /^c[0-9a-f]{32}:[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.exec(raw)?.[0] === raw
      ? raw
      : stringValue(raw, path + '/property', true);
  const result: EventRelationFilter = {
    property,
    in: list(requiredValue(fields, 'in', path + '/in'), path + '/in', EVENT_LIMITS.targets, uuid),
  };
  if (new Set(result.in).size !== result.in.length) fail(path + '/in', 'invalid_format');
  for (const key of Object.getOwnPropertyNames(fields)) {
    if (key === 'property' || key === 'in') continue;
    const at = appendPointer(path, key);
    const value = ownValue(fields, key, at);
    if (key === 'concept') result.concept = parseConceptSelection(value, at);
    else if (key === 'role') {
      if (property !== 'wdt:P710') fail(at, 'unsupported', 'unsupported_query');
      result.role = uuid(value, at);
    } else fail(at, 'unknown_field');
  }
  if (result.concept && result.role) fail(path + '/concept', 'unsupported', 'unsupported_query');
  return result;
}

function progress(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) fail(path, 'invalid_type');
  if (value < 1 || value > EVENT_LIMITS.progress) fail(path, 'out_of_range');
  return value;
}

function selectionField(result: EventSelection, key: string, value: unknown, at: string) {
  switch (key) {
    case 'direction':
      if (value !== 'asc' && value !== 'desc') fail(at, 'invalid_format');
      result.direction = value;
      break;
    case 'relations':
      result.relations = list(value, at, EVENT_LIMITS.relations, relation);
      break;
    case 'range':
      result.range = dateRange(value, at);
      break;
    case 'includeApproximate':
      if (typeof value !== 'boolean') fail(at, 'invalid_type');
      result.includeApproximate = value;
      break;
    case 'through':
      result.through = progress(value, at);
      break;
    case 'order':
      if (value !== 'chronology' && value !== 'reveal') fail(at, 'invalid_format');
      result.order = value;
      break;
    default:
      fail(at, 'unknown_field');
  }
}

/** Field admission only. The selected release, Context, operands and reader must still be authorized. */
export function parseEventSelection(input: unknown, pointer = '/selection/events'): EventSelection {
  const fields = record(input, pointer);
  const result: EventSelection = {};
  for (const key of Object.getOwnPropertyNames(fields)) {
    const at = appendPointer(pointer, key);
    const value = ownValue(fields, key, at);
    if (key === 'text') {
      if (typeof value !== 'string') fail(at, 'invalid_type');
      if (
        !value.trim() ||
        value.length > 512 ||
        new TextEncoder().encode(value).byteLength > 512 ||
        /[\u0000-\u001f\u007f-\u009f]/.test(value)
      )
        fail(at, 'invalid_format');
      result.text = value;
    } else selectionField(result, key, value, at);
  }
  return result;
}

export function parseEventCriteria(input: unknown, pointer = '/events'): EventCriteria {
  const fields = record(input, pointer);
  const axis = requiredValue(fields, 'axis', pointer + '/axis');
  if (axis !== 'calendar' && axis !== 'story') fail(pointer + '/axis', 'invalid_format');
  const result: EventSelection & { contextId?: string } = {};
  for (const key of Object.getOwnPropertyNames(fields)) {
    if (key === 'axis' || (key === 'work' && axis === 'story')) continue;
    const at = appendPointer(pointer, key);
    if (
      (axis === 'story' && (key === 'range' || key === 'includeApproximate')) ||
      (axis === 'calendar' && (key === 'through' || key === 'order'))
    )
      fail(at, 'unknown_field');
    const value = ownValue(fields, key, at);
    if (key === 'contextId') result.contextId = uuid(value, at);
    else selectionField(result, key, value, at);
  }
  if (axis === 'calendar') return { axis, ...result };
  const work = uuid(requiredValue(fields, 'work', pointer + '/work'), pointer + '/work');
  if (result.through === undefined) fail(pointer + '/through', 'required');
  return { axis, work, ...result, through: result.through };
}

/** The page owner supplies the axis and source. A visitor can only narrow the admitted scope. */
export function eventCriteriaFor(scope: EventScope, selection: EventSelection): EventCriteria {
  const { text: _text, ...criteria } = parseEventSelection(selection);
  const pointer = '/selection/events';
  if (scope.relations !== undefined) {
    const fixed = list(scope.relations, '/scope/relations', EVENT_LIMITS.scopeRelations, relation);
    criteria.relations = [...fixed, ...(criteria.relations ?? [])];
  }
  const shared = scope.contextId === undefined ? criteria : { ...criteria, contextId: scope.contextId };
  if (scope.axis === 'calendar') return parseEventCriteria({ ...shared, axis: 'calendar' }, pointer);
  if (scope.axis !== 'story') fail('/scope/axis', 'invalid_format');
  const through = criteria.through ?? 1;
  if (through > progress(scope.maxThrough, '/scope/maxThrough')) fail(pointer + '/through', 'out_of_range');
  return parseEventCriteria({ ...shared, axis: 'story', work: scope.work, through }, pointer);
}

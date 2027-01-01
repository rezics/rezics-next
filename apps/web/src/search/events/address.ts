import {
  EVENT_LIMITS,
  eventCriteriaFor,
  parseEventSelection,
  parseSubjectFilter,
  type EventScope,
  type EventSelection,
} from '@rezics/filter';
import { literalText } from '../../../../../packages/search-text/src/index.ts';
import { periodDraft, readPeriod } from './bounds';

export type EventSourceSelection = { scope: EventScope; collectionId?: string };
export type EventAddress = EventSourceSelection & { selection: EventSelection; cursor?: string };
const fields = new Set([
  'text',
  'year',
  'century',
  'from',
  'to',
  'estimates',
  'direction',
  'context',
  'collection',
  'relations',
  'work',
  'unit',
  'through',
  'order',
  'cursor',
]);
export const eventAddressLimit = 65536;
const number = /^[1-9][0-9]{0,9}$/;

/** One invalid operand rejects the entire visit. Never widen a malformed work or Collection link. */
export function eventAddress(raw: string): EventAddress | undefined {
  if (raw.length > eventAddressLimit) return;
  const params = new URLSearchParams(raw);
  const input: Record<string, string> = {};
  for (const [key, value] of params) {
    if (!fields.has(key) || Object.hasOwn(input, key) || !value.trim() || value.length > 16384) return;
    input[key] = value;
  }
  const {
    year,
    century,
    from,
    to,
    estimates,
    direction,
    text,
    relations,
    context,
    collection,
    work,
    through,
    order,
    unit,
    cursor,
  } = input;
  if (cursor && (cursor.length > EVENT_LIMITS.cursor || !/^[a-zA-Z0-9_-]+$/.test(cursor))) return;
  if (through && !number.test(through)) return;
  if (unit && unit !== 'part' && unit !== 'episode' && unit !== 'chapter') return;
  if ((work && !through) || (!work && (through || unit || order))) return;
  const periods = [!!year, !!century, !!(from || to)].filter(Boolean).length;
  if (periods > 1 || (estimates && (estimates !== '1' || !periods))) return;
  const dates = readPeriod({
    mode: year ? 'year' : century ? 'century' : periods ? 'range' : 'all',
    from: year ?? century ?? from ?? '',
    to: to ?? '',
  });
  if (dates.error) return;
  try {
    if (collection) parseSubjectFilter({ collection: { id: collection } });
    const shared = context ? { contextId: context } : {};
    const scope: EventScope = work
      ? { axis: 'story', work, maxThrough: EVENT_LIMITS.progress, unit: unit ?? 'episode', ...shared }
      : { axis: 'calendar', ...shared };
    const selection = parseEventSelection({
      ...(text && { text }),
      ...(direction && { direction }),
      ...(relations && { relations: JSON.parse(relations) }),
      ...(dates.range && { range: dates.range }),
      ...(estimates && { includeApproximate: true }),
      ...(through && { through: Number(through) }),
      ...(order && { order }),
    });
    if (selection.text) literalText(selection.text);
    eventCriteriaFor(scope, selection);
    return { scope, selection, ...(collection && { collectionId: collection }), ...(cursor && { cursor }) };
  } catch {
    return;
  }
}

export function eventHref(
  locale: string,
  source: EventSourceSelection,
  selection: EventSelection = {},
  cursor?: string,
) {
  const { scope, collectionId } = source;
  const query = new URLSearchParams();
  if (scope.contextId) query.set('context', scope.contextId);
  if (collectionId) query.set('collection', collectionId);
  if (scope.axis === 'story') {
    query.set('work', scope.work);
    query.set('through', String(selection.through ?? 1));
    if (scope.unit && scope.unit !== 'episode') query.set('unit', scope.unit);
    if (selection.order) query.set('order', selection.order);
  } else if (selection.range) {
    const draft = periodDraft(selection.range);
    if (draft.mode === 'year' || draft.mode === 'century') query.set(draft.mode, draft.from);
    else {
      if (draft.from) query.set('from', draft.from);
      if (draft.to) query.set('to', draft.to);
    }
    if (selection.includeApproximate) query.set('estimates', '1');
  }
  if (selection.text) query.set('text', selection.text);
  if (selection.direction) query.set('direction', selection.direction);
  if (selection.relations?.length) query.set('relations', JSON.stringify(selection.relations));
  if (cursor) query.set('cursor', cursor);
  return '/' + encodeURIComponent(locale) + '/search/events' + (query.size ? '?' + query : '');
}

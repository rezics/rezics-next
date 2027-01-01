import {
  compareEvents,
  eventCriteriaFor,
  eventDateMatches,
  type EventSearchPage,
  type EventSelection,
} from '@rezics/filter';
import { literalText, type TextNode } from '../../../../../../../packages/search-text/src/index.ts';
import { eventCard, languageIndex, type Timeline, type Copy, type Entry } from './catalogue';

const names: Record<string, Copy> = {
  'wdt:P710': ['Participant', '参与者'],
  'wdt:P921': ['Topic', '主题'],
  'rezics:eventKind': ['Event kind', '事件类型'],
  'rezics:eventWork': ['Work', '相关作品'],
  'schema:location': ['Location', '地点'],
  'schema:superEvent': ['Part of', '所属事件'],
  'rezics:previousEvent': ['Previous event', '前序事件'],
  'wdt:P1542': ['Effect', '后续影响'],
};

function matches(node: TextNode, fields: string[]): boolean {
  switch (node.kind) {
    case 'and':
      return node.children.every((part) => matches(part, fields));
    case 'or':
      return node.children.some((part) => matches(part, fields));
    case 'not':
      return !matches(node.child, fields);
    default:
      return fields.some((text) => text.includes(node.value.normalize('NFKC').toLowerCase()));
  }
}

export const pageSize = 8;

/** Only this finite example can inspect its whole source. Readers never re-sort an API window. */
export function exampleWindow(
  timeline: Pick<Timeline, 'entries' | 'scope'>,
  selection: EventSelection,
  locale: string,
  cursor?: string,
  limit = pageSize,
): EventSearchPage {
  const criteria = eventCriteriaFor(timeline.scope, selection);
  const language = languageIndex(locale);
  const text = selection.text && literalText(selection.text);
  // A calendar bound limits primary matches. A story cut also governs linked events.
  const gate = criteria.axis === 'story' ? criteria : { axis: 'calendar' as const };
  const local = new Set(criteria.relations?.map((item) => item.property));
  const released = timeline.entries
    .filter((row) => eventDateMatches(row.date, gate))
    .map((row) => ({
      ...row,
      facts: row.facts.filter((link) => !link.propertyLabel || (criteria.contextId && local.has(link.property))),
    }));
  const visible = new Set(released.map((row) => row.id));
  for (const row of released) for (const fact of row.facts) if (!('date' in fact.target)) visible.add(fact.target.id);
  function admits(row: Entry) {
    if (!eventDateMatches(row.date, criteria)) return false;
    if (
      text &&
      !matches(
        text,
        [...row.labels, ...row.description].map((v) => v.normalize('NFKC').toLowerCase()),
      )
    )
      return false;
    return (
      criteria.relations?.every((r) =>
        row.facts.some(
          (fact) =>
            fact.property === r.property &&
            visible.has(fact.target.id) &&
            r.in.includes(fact.target.id) &&
            (!r.role || r.role === fact.role?.id),
        ),
      ) ?? true
    );
  }
  const rows = released.filter(admits).sort((a, b) => compareEvents(a, b, criteria));
  const start = cursor ? rows.findIndex((row) => row.id === cursor) + 1 : 0;
  if (cursor && !start) throw new Error('Unknown example position');
  const events = rows.slice(start, start + limit).map((row) => {
    const card = eventCard(row, locale, visible);
    for (const relation of card.relations)
      relation.propertyLabel ??= names[relation.property]?.[language] ?? relation.property;
    return card;
  });
  return {
    representation: 'events-v1',
    state: 'ready',
    events,
    next: start + limit < rows.length ? events.at(-1)!.id : null,
    as_of: '2026-12-01T00:00:00Z',
  };
}

import { expect, test } from 'bun:test';
import {
  compareEvents,
  eventCriteriaFor,
  eventDateMatches,
  eventInterval,
  FilterError,
  isEventDate,
  parseEventCriteria,
  parseEventSelection,
  readEventInstant,
  type CalendarEventDate,
  type StoryEventDate,
} from '../src/index.ts';

const work = '019238b8-a3c0-77ed-8ee4-7c0f57d74741';
const contextId = '019238b8-a3c0-77ed-8ee4-7c0f57d74742';

test('a span crosses either year boundary and unknown dates stay last in either direction', () => {
  const span: CalendarEventDate = { axis: 'calendar', start: { year: 1665 }, end: { year: 1666 } };
  const range = { gte: '1666-12', lte: '1666-12-31' };
  expect(eventDateMatches(span, { axis: 'calendar', range })).toBe(true);
  expect(eventDateMatches(null, { axis: 'calendar', range })).toBe(false);
  expect(eventInterval({ ...span, end: { year: 1664 } })).toBeUndefined();
  for (const direction of ['asc', 'desc'] as const) {
    const items = [
      { id: 'a', date: null },
      { id: 'c', date: span },
      { id: 'b', date: span },
    ];
    items.sort((a, b) => compareEvents(a, b, { axis: 'calendar', direction }));
    expect(items.map((row) => row.id)).toEqual(['b', 'c', 'a']);
  }
});

test('native uncertainty uses the recorded units and never changes the asserted year', () => {
  const date = {
    time: '-0300-00-00T00:00:00Z',
    precision: 9,
    calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
  };
  const start = readEventInstant(date, true)!;
  expect(start).toEqual({ year: -299, approximate: true });
  const estimated = { axis: 'calendar', start } as const;
  const range = { gte: '-0299', lte: '-0299' };
  expect(eventDateMatches(estimated, { axis: 'calendar' })).toBe(true);
  expect(eventDateMatches(estimated, { axis: 'calendar', range })).toBe(false);
  expect(eventDateMatches(estimated, { axis: 'calendar', range, includeApproximate: true })).toBe(true);
  const possible = {
    axis: 'calendar',
    range: { gte: '0000-12-31', lte: '0000-12-31' },
    includeApproximate: true,
  } as const;
  for (const instant of [
    { year: 1, before: 1 },
    { year: 1, month: 1, before: 1 },
    { year: 1, month: 1, day: 1, before: 1 },
    { year: -400, month: 12, day: 31, after: 146097 },
  ])
    expect(eventDateMatches({ axis: 'calendar', start: instant }, possible)).toBe(true);
  expect(eventDateMatches({ axis: 'calendar', start: { year: 1, month: 1, day: 2, before: 1 } }, possible)).toBe(false);
  expect(readEventInstant({ ...date, after: -1 })).toBeUndefined();
});

test('progress gates the selected work before chronology or reveal order', () => {
  const earlier: StoryEventDate = { axis: 'story', work, date: '08-30', period: 'night', revealAt: 19 };
  const later: StoryEventDate = { ...earlier, date: '08-31', period: 'morning', revealAt: 18 };
  const scope = { axis: 'story', work, maxThrough: 20 } as const;
  const cut = eventCriteriaFor(scope, { through: 18 });
  expect(eventDateMatches(earlier, cut)).toBe(false);
  expect(eventDateMatches(later, cut)).toBe(true);
  expect(eventDateMatches(later, { axis: 'calendar' })).toBe(false);
  expect(eventDateMatches({ ...later, work: contextId }, cut)).toBe(false);
  expect(isEventDate({ ...later, date: '02-30' })).toBe(false);
  expect(isEventDate({ ...later, revealAt: 0 })).toBe(false);
  const a = { id: 'a', date: earlier };
  const b = { id: 'b', date: later };
  expect(compareEvents(a, b, eventCriteriaFor(scope, { through: 19 }))).toBe(-1);
  expect(compareEvents(a, b, eventCriteriaFor(scope, { through: 19, order: 'reveal' }))).toBe(1);
  for (const attempt of [{ through: 21 }, { range: { gte: '2025' } }, { work: contextId, through: 2 }])
    expect(() => eventCriteriaFor(scope, attempt)).toThrow(FilterError);
});

test('a visitor cannot replace scope, split a role off its participant or inject a sparse operand', () => {
  const relations = [
    { property: 'wdt:P710', in: [work], role: contextId },
    { property: 'c' + contextId.replaceAll('-', '') + ':local-topic', in: [work] },
  ];
  const selection = parseEventSelection({ relations });
  const criteria = eventCriteriaFor({ axis: 'calendar', contextId }, selection);
  expect(criteria).toEqual({ axis: 'calendar', contextId, relations });
  const pinned = { property: 'wdt:P921', in: [contextId] };
  const scope = { axis: 'calendar' as const, contextId, relations: [pinned] };
  expect(eventCriteriaFor(scope, selection).relations).toEqual([pinned, ...relations]);
  expect(eventCriteriaFor(scope, {}).relations).toEqual([pinned]);
  expect(() => eventCriteriaFor(scope, { relations: Array(12).fill(pinned) })).toThrow(FilterError);
  expect(() => eventCriteriaFor({ ...scope, relations: Array(7).fill(pinned) }, {})).toThrow(FilterError);
  for (const input of [
    { contextId },
    { relations: [{ ...relations[0], property: 'wdt:P921' }] },
    { relations: new Array(1) },
    { relations: [{ property: 'wdt:P710', in: [work, work] }] },
  ])
    expect(() => parseEventSelection(input)).toThrow(FilterError);
  expect(() => parseEventCriteria({ axis: 'story', work })).toThrow(FilterError);
  expect(() => parseEventCriteria({ axis: 'calendar', range: { gte: '0200', lte: '0100' } })).toThrow(FilterError);
});

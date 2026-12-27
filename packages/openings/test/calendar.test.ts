import { expect, test } from 'bun:test';
import { planOpeningCalendar } from '../src/calendar.ts';
import { OPENING_REQUEST_LIMIT, type OpeningDefinition } from '../src/index.ts';
import type { OpeningRequest } from '../src/planner.ts';

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const [a, b, first, second, third] = [id(1), id(2), id(3), id(4), id(5)] as const;
const now = Date.UTC(2027, 10, 28);
const hour = 3_600_000;

function venue(): OpeningDefinition {
  return {
    title: 'Late screenings',
    venue: 'Harbour',
    description: '',
    timezone: 'Asia/Shanghai',
    currency: 'CNY',
    exponent: 2,
    resources: [],
    activities: [
      { id: a, title: 'Film', version: '70mm', room: '1', price: 100, cost: 40, min: 1, capacity: 2, requirements: [] },
      { id: b, title: 'Film', version: '4K', room: '2', price: 70, cost: 30, min: 1, capacity: 2, requirements: [] },
    ],
    windows: [first, second, third].map((id, i) => {
      const start = now + (i + 1) * 24 * hour;
      return { id, start, end: start + 2 * hour, available: true, cost: [70, 50, 60][i]!, activityIds: [a, b] };
    }),
  };
}

function guest(n: number, activityIds: string[], availableWindowIds: string[]): OpeningRequest {
  return { id: id(n + 10), intent: { activityIds, seats: 1, ceiling: 200, noticeHours: 24 }, availableWindowIds };
}

test('a flexible bid funds one bundle, leaving a break-even date and a closed date', () => {
  const flexible = guest(1, [a, b], [first, second, third]);
  flexible.intent.bid = 180;
  const party = guest(2, [b], [second]);
  party.intent.seats = 2;
  const early = guest(3, [a], [first]);
  early.intent.bid = 110;
  const requests = [early, flexible, party, structuredClone(flexible)];
  const calendar = planOpeningCalendar(venue(), requests, now + hour, now);
  expect(calendar).toMatchObject({
    seats: 4,
    net: 200,
    closed: [{ windowId: third, reason: 'no-plan' }],
    openings: [
      { windowId: first, feasible: true, activityIds: [a], seats: 1, revenue: 110, net: 0 },
      { windowId: second, feasible: true, activityIds: [a, b], seats: 3, revenue: 320, net: 200 },
    ],
  });
  for (const opening of calendar.openings) expect(opening).not.toHaveProperty('assignments');
  expect(planOpeningCalendar(venue(), requests.reverse(), now + hour, now)).toEqual(calendar);
});

test('touching shifts can both open but a better individual shift between them can displace both', () => {
  const definition = venue();
  const requests = definition.windows.map((window, i) => {
    window.start = now + (24 + i) * hour;
    window.end = window.start + 2 * hour;
    window.cost = 10 + 10 * i;
    return guest(i, [a], [window.id]);
  });
  const pair = planOpeningCalendar(definition, requests, now);
  expect(pair.openings.map((p) => p.windowId)).toEqual([first, third]);
  expect(pair.closed).toEqual([{ windowId: second, reason: 'overlap' }]);
  expect(pair.net).toBe(80);

  definition.windows[1]!.cost = 0;
  const middle = planOpeningCalendar(definition, requests, now);
  expect(middle.openings.map((p) => p.windowId)).toEqual([second]);
  expect(middle.net).toBe(60);
  expect(middle.optimal).toBe(false);
});

test('neither a matching title nor a higher ceiling authorizes another version or date', () => {
  const definition = venue();
  definition.windows[0]!.activityIds = [b];
  const request = guest(1, [a], [first, second]);
  request.excludedWindowIds = [second];
  const result = planOpeningCalendar(definition, [request], now);
  expect(result.openings).toEqual([]);
  expect(result.closed.map((c) => c.windowId)).toEqual([first, second, third]);
  expect(result.net).toBe(0);
  expect(() => planOpeningCalendar(definition, [request, guest(1, [b], [first])], now)).toThrow();
  expect(() => planOpeningCalendar(definition, Array(OPENING_REQUEST_LIMIT + 1).fill(request), now)).toThrow();
});

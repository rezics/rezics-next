import { expect, test } from 'bun:test';
import { OPENING_REQUEST_LIMIT, type OpeningDefinition } from '../src/index.ts';
import {
  confirmOpening,
  eligibleOpeningActivities,
  openingEligibility,
  openingPlanSummary,
  planOpenings,
  planOpeningSelection,
  type OpeningRequest,
} from '../src/planner.ts';

const id = (n: number) => '00000000-0000-4000-8000-' + n.toString().padStart(12, '0');
const a = id(1),
  b = id(2),
  shift = id(3),
  first = id(4),
  second = id(5);
const now = Date.UTC(2027, 10, 28);
const hour = 3_600_000;
const start = now + 14 * 24 * hour;
const end = start + 3 * hour;
const bundle = { windowId: first, activityIds: [a, b] };

function cinema(): OpeningDefinition {
  const base = { version: '70mm', requirements: [{ resourceId: shift, units: 1 }] };
  return {
    title: 'Late screenings',
    venue: 'Harbour',
    description: '',
    timezone: 'Asia/Shanghai',
    currency: 'CNY',
    exponent: 2,
    windows: [{ id: first, start, end, cost: 100_000, available: true, activityIds: [a, b] }],
    resources: [{ id: shift, name: 'Front of house', capacity: 2, cost: 200_000, available: true }],
    activities: [
      { ...base, id: a, room: '1', title: 'A', min: 35, capacity: 80, price: 12_000, cost: 510_000 },
      { ...base, id: b, room: '2', title: 'B', min: 30, capacity: 65, price: 8_000, cost: 250_000 },
    ],
  };
}

function party(n: number, activityIds = [a, b], seats = 1): OpeningRequest {
  return { id: id(100 + n), intent: { activityIds, seats, ceiling: 15_000, noticeHours: 14 * 24 } };
}

function smallRooms(capacity: number) {
  const venue = cinema();
  venue.windows[0]!.cost = 0;
  venue.resources[0]!.cost = 0;
  for (const activity of venue.activities) {
    activity.min = activity.capacity = capacity;
    activity.cost = 0;
  }
  return venue;
}

test('the shared shift breaks even only with the final explicit acceptance', () => {
  const venue = cinema();
  const pool = Array.from({ length: 168 }, (_, i) => {
    const request = party(i, i < 66 ? [a] : [b]);
    if (i >= 120) request.intent.ceiling = 7_999;
    return request;
  });
  const estimate = planOpenings(venue, pool, now);
  expect(estimate.best).toMatchObject({ seats: 120, revenue: 1_224_000, net: 164_000 });
  const replied = pool.map((request, i) => ({
    ...request,
    availableWindowIds: (i >= 60 && i < 66) || i >= 116 ? [] : [first],
  }));
  const available = planOpenings(venue, replied, now + hour, now);
  expect(available.windows[0]!.singles.map((s) => s.net)).toEqual([-90_000, -150_000]);
  expect(available.best).toMatchObject({ seats: 110, resourceIds: [shift], resourceCost: 200_000, net: 60_000 });
  const accepted = available.best!.assignments.filter(({ intentId }) => intentId >= id(106));
  const standby = party(169, [a]);
  const requests = [...replied, standby];
  const gap = confirmOpening(venue, requests, now + hour, { ...bundle, assignments: accepted }, now);
  expect(gap).toMatchObject({
    feasible: false,
    seats: 104,
    net: -12_000,
    blockers: [{ kind: 'shortfall', missing: 12_000 }],
  });
  const assignments = [...accepted, { intentId: standby.id, activityId: a }];
  const filled = confirmOpening(venue, requests, now + hour, { ...bundle, assignments }, now);
  expect(filled).toMatchObject({ feasible: true, seats: 105, revenue: 1_060_000, net: 0 });
  expect(openingPlanSummary(filled)).not.toHaveProperty('assignments');
  expect(() =>
    confirmOpening(venue, requests, now, { ...bundle, assignments: [...assignments, assignments[0]!] }),
  ).toThrow();
});

test('a late single-choice party frees a flexible party for the second room', () => {
  const venue = smallRooms(2);
  const pool = Array.from({ length: OPENING_REQUEST_LIMIT }, (_, i) => {
    const request = party(i, i ? [a] : [a, b], 2);
    if (i && i < OPENING_REQUEST_LIMIT - 1) request.intent.ceiling = 0;
    return request;
  });
  const plan = planOpenings(venue, pool, now).best!;
  expect(plan).toMatchObject({ feasible: true, optimal: true, seats: 4 });
  expect(plan.assignments).toContainEqual({ intentId: pool.at(-1)!.id, activityId: a });
  expect(plan.assignments).toContainEqual({ intentId: pool[0]!.id, activityId: b });
  expect(planOpenings(venue, [...pool].reverse(), now).best).toEqual(plan);
  expect(() => planOpenings(venue, [...pool, party(5000)], now)).toThrow();
  expect(planOpeningSelection(venue, pool, now, { windowId: first, activityIds: [a] }).seats).toBe(2);
});

test('a scarce or unavailable dependency cannot be supplied by revenue', () => {
  const venue = smallRooms(1);
  const pool = [party(1, [a]), party(2, [b])];
  const evaluate = () => planOpeningSelection(venue, pool, now, bundle);
  venue.resources[0]!.capacity = 1;
  expect(evaluate().blockers).toContainEqual({ kind: 'capacity', resourceId: shift, missing: 1 });
  venue.resources[0]!.capacity = 2;
  venue.activities[1]!.room = ' １ ';
  expect(evaluate().blockers).toContainEqual({ kind: 'room', activityId: b });
  venue.resources[0]!.available = false;
  expect(evaluate().blockers).toContainEqual({ kind: 'resource', resourceId: shift });
  expect(planOpenings(venue, pool, now).best).toBeNull();
});

test('the complete interval, poll origin and date-specific exclusions survive reranking', () => {
  const venue = smallRooms(1);
  const early = venue.windows[0]!;
  early.cost = 1;
  venue.windows.push({ ...early, id: second, cost: 0, start: start + 24 * hour, end: end + 24 * hour });
  const request = party(1, [a]);
  request.intent.from = start;
  expect(planOpenings(venue, [request], now).best?.windowId).toBe(second);
  const available = { ...request, availableWindowIds: [first] };
  expect(planOpenings(venue, [available], now + 1).best).toBeNull();
  expect(planOpenings(venue, [available], now + 1, now).best?.windowId).toBe(first);
  expect(planOpenings(venue, [{ ...request, excludedWindowIds: [second] }], now).best?.windowId).toBe(first);
  request.intent.until = end - 1;
  expect(eligibleOpeningActivities(venue, request, early, now)).toEqual([]);
  request.intent.until = end;
  expect(eligibleOpeningActivities(venue, request, early, now)).toEqual([a]);
  expect(eligibleOpeningActivities(venue, request, early, start, now)).toEqual([]);
});

test('competing screens preserve an independent exact party packing', () => {
  const venue = smallRooms(6);
  const c = id(6);
  venue.activities[1]!.capacity = venue.activities[1]!.min = 1;
  venue.activities.push({ ...venue.activities[1]!, id: c, title: 'C', room: '3' });
  venue.windows[0]!.activityIds.push(c);
  venue.resources[0]!.capacity = 3;
  const independent = [party(1, [a], 4), party(2, [a], 3), party(3, [a], 3)];
  const result = planOpenings(venue, [...independent, party(4, [b, c]), party(5, [b])], now).best!;
  expect(result).toMatchObject({ optimal: true, seats: 8, activityIds: [a, b, c] });
  expect(result.assignments.filter((p) => p.activityId === a).map((p) => p.intentId)).toEqual([id(102), id(103)]);
});

test('competing mixed parties never split to meet a relaxed bound', () => {
  const mixed = [party(1, [a, b], 3), party(2, [a, b], 3), party(3, [a, b], 2)];
  const exact = planOpeningSelection(smallRooms(4), mixed, now, bundle);
  expect(exact).toMatchObject({ feasible: false, optimal: true, seats: 6 });
  const many = Array.from({ length: 400 }, (_, i) => party(4 + i, [a, b], 3));
  const choice = planOpeningSelection(smallRooms(4), [...mixed, ...many], now, bundle);
  expect(choice).toMatchObject({ feasible: false, optimal: false, seats: 6 });
  expect(choice.lines.map((l) => l.seats)).toEqual([3, 3]);
});

test('a flexible bid can earn more in the cheaper room without monetizing a private ceiling', () => {
  const venue = smallRooms(1);
  const flexible = party(1);
  flexible.intent.bid = 14_000;
  const posted = party(2, [a]);
  posted.intent.ceiling = 500_000;
  const other = party(3);
  other.intent.bid = 9_000;
  const requests = [flexible, posted, other];
  expect(openingEligibility(venue, now)(other, venue.windows[0]!)).toEqual([b]);
  const plans = planOpenings(venue, requests, now);
  expect(plans.windows[0]!.singles.map((s) => s.revenue)).toEqual([14_000, 14_000]);
  expect(plans.best).toMatchObject({ optimal: true, revenue: 26_000, seats: 2 });
  expect(plans.best!.assignments).toEqual([
    { intentId: posted.id, activityId: a },
    { intentId: flexible.id, activityId: b },
  ]);
  const accepted = { ...bundle, assignments: [{ intentId: flexible.id, activityId: b }] };
  const confirmed = confirmOpening(venue, requests, now, accepted);
  expect(confirmed).toMatchObject({ feasible: false, revenue: 14_000, seats: 1 });
  expect(confirmed.lines.map((l) => l.revenue)).toEqual([0, 14_000]);
  venue.activities[1]!.price = 14_000;
  expect(confirmOpening(venue, requests, now, accepted).revenue).toBe(14_000);
  venue.activities[1]!.price++;
  expect(eligibleOpeningActivities(venue, flexible, venue.windows[0]!, now)).toEqual([a]);
  expect(() => confirmOpening(venue, requests, now, accepted)).toThrow();
  flexible.intent.ceiling = 13_999;
  expect(eligibleOpeningActivities(venue, flexible, venue.windows[0]!, now)).toEqual([]);
});

test('an indivisible offer may outweigh more seats only once the minimum is covered', () => {
  const venue = smallRooms(6);
  const high = party(1, [a], 4);
  high.intent.ceiling = 50_000;
  high.intent.bid = 30_000;
  const requests = [high, party(2, [a], 3), party(3, [a], 3)];
  expect(planOpenings(venue, requests, now).best).toMatchObject({ seats: 6, revenue: 72_000, optimal: true });
  venue.activities[0]!.min = 3;
  const best = planOpenings(venue, requests, now).best!;
  expect(best).toMatchObject({ seats: 4, revenue: 120_000, optimal: true });
  expect(confirmOpening(venue, requests, now, best).revenue).toBe(120_000);
});

test('same-size pools on different dates keep their own bids and activation costs', () => {
  const venue = smallRooms(1);
  const early = venue.windows[0]!;
  const third = id(6);
  venue.windows.push(
    { ...early, id: second, start: start + 24 * hour, end: end + 24 * hour },
    { ...early, id: third, start: start + 48 * hour, end: end + 48 * hour, cost: 2_000 },
  );
  const high = party(1);
  high.intent.bid = 15_000;
  high.availableWindowIds = [second, third];
  const low = party(2);
  low.availableWindowIds = [first];
  const plans = planOpenings(venue, [high, low], now);
  expect(plans.windows.map((row) => row.best?.net)).toEqual([12_000, 15_000, 13_000]);
  expect(plans.best?.windowId).toBe(second);
  expect(plans.best?.assignments).toEqual([{ intentId: high.id, activityId: a }]);
});

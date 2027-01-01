import { afterAll, beforeAll, expect, test } from 'bun:test';
import {
  isOpeningPage,
  type OpeningCommand,
  type OpeningDefinition,
  type OpeningPage,
  type OpeningQuery,
  type OpeningReceipt,
} from '@rezics/openings';
import { createProfileEntryFixture, type NativeProfileFixture } from '../library/support/profile-entry-fixture.ts';
import { evaluateOpenings } from '../../src/openings/work.ts';

const path = '/v1/openings';
let fixture: NativeProfileFixture;
let host: string;
let guest: string;
let standby: string;
let now = Date.now();
const hour = 3_600_000;

async function member() {
  const person = await fixture.identity(['opening:read', 'opening:write']);
  await fixture.grantAccountActions(person.actor.accountId, ['gate:openings']);
  return person.bearer;
}

beforeAll(async () => {
  fixture = await createProfileEntryFixture({ projectLinks: false, clock: () => new Date(now) });
  host = await member();
  guest = await member();
  standby = await member();
}, 120000);
afterAll(async () => {
  await fixture?.close();
});

function listing(venue: string): OpeningDefinition {
  return {
    title: 'Directors cut',
    venue,
    description: 'Private planning',
    currency: 'CNY',
    exponent: 2,
    timezone: 'Asia/Shanghai',
    resources: [],
    windows: [],
    activities: [
      {
        id: crypto.randomUUID(),
        title: 'First screening',
        room: 'Red',
        version: '35 mm',
        min: 1,
        capacity: 1,
        price: 12000,
        cost: 10000,
        requirements: [],
      },
    ],
  };
}

async function send(who: string, body: OpeningCommand, status = 200, key?: string): Promise<OpeningReceipt> {
  const response = await fixture.send(who, 'POST', path, body, key);
  const value = await response.json();
  expect({ status: response.status, value }).toMatchObject({ status });
  return value as OpeningReceipt;
}

async function read(who: string, query: OpeningQuery): Promise<OpeningPage> {
  const response = await fixture.send(who, 'GET', path + '?' + new URLSearchParams(query));
  const value = await response.json();
  expect({ status: response.status, value }).toMatchObject({ status: 200 });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  if (!isOpeningPage(value, query)) throw new Error('Opening page did not match its query');
  return value;
}
async function detail(who: string, id: string) {
  return (await read(who, { id })).detail!;
}

async function request(who: string, head: OpeningReceipt, activityId: string) {
  await send(who, {
    kind: 'request',
    ...head,
    intentId: null,
    intent: { activityIds: [activityId], ceiling: 14567, seats: 1, noticeHours: 1 },
  });
  return (await detail(who, head.id)).mine!.intentId;
}

function dated(source: OpeningDefinition, start = now + 24 * hour): OpeningDefinition {
  return {
    ...source,
    windows: [
      {
        id: crypto.randomUUID(),
        start,
        end: start + hour,
        cost: 2000,
        available: true,
        activityIds: source.activities.map((a) => a.id),
      },
    ],
  };
}

async function invite(head: OpeningReceipt, definition: OpeningDefinition, intentId: string, operator = host) {
  const { id } = head;
  const poll = await send(operator, { kind: 'poll', ...head, deadline: now + hour });
  const { roundId } = (await detail(guest, id)).round!;
  const { id: windowId, activityIds } = definition.windows[0]!;
  await send(guest, { kind: 'respond', id, roundId, intentId, windowIds: [windowId] });
  const selected = await send(operator, {
    kind: 'invite',
    ...poll,
    roundId,
    windowId,
    activityIds,
    deadline: now + 2 * hour,
  });
  return { ...selected, roundId };
}

test('a request precedes dates, survives a failed round and only an explicit standby can replace a refusal', async () => {
  const source = listing('Riverside');
  const activityId = source.activities[0]!.id;
  const created = await send(host, { kind: 'create', definition: source, visibility: 'listed' });
  const { id } = created;
  const intentId = await request(guest, created, activityId);
  const before = await detail(standby, id);
  expect(before.mine).toBeUndefined();
  expect(before.organizer).toBeUndefined();
  expect(before.activities[0]).not.toHaveProperty('cost');
  const operator = await detail(host, id);
  expect(JSON.stringify(operator)).not.toContain(intentId);
  expect(JSON.stringify(operator)).not.toContain('14567');
  expect(operator.organizer).toMatchObject({ requestCount: 1, best: null, windows: [] });

  const definition = dated(source);
  await send(guest, { kind: 'revise', ...created, definition, visibility: 'listed' }, 404);
  const scheduled = await send(host, { kind: 'revise', ...created, definition, visibility: 'listed' });
  await send(host, { kind: 'poll', ...scheduled, deadline: definition.windows[0]!.start }, 400);
  const first = await invite(scheduled, definition, intentId);
  const released = await send(host, { kind: 'release', ...first });
  const second = await invite(released, definition, intentId);
  const reply = { kind: 'confirm', id, roundId: first.roundId, intentId, activityId, accept: true } as const;
  await send(guest, reply, 409);
  await send(guest, { ...reply, roundId: second.roundId });
  const reviewed = { kind: 'book' as const, ...second, lines: (await detail(host, id)).organizer!.best!.lines };
  await send(guest, { ...reply, roundId: second.roundId, accept: false });
  await send(host, reviewed, 409);
  const intent = { activityIds: [activityId], ceiling: 14567, bid: 11000, seats: 1, noticeHours: 1 };
  const join = { kind: 'request', id, version: second.version, intentId: null, intent } as const;
  await send(standby, join);
  const waiting = (await detail(standby, id)).mine!;
  expect(waiting.standbyActivityIds).toEqual([]);
  await send(standby, { kind: 'standby', id, roundId: second.roundId, intentId: waiting.intentId, activityId }, 409);
  await send(standby, { ...join, intentId: waiting.intentId, intent: { ...intent, bid: 13001 } });
  const replacement = (await detail(standby, id)).mine!.intentId;
  expect((await detail(standby, id)).mine!.standbyActivityIds).toEqual([activityId]);
  await send(host, reviewed, 409);
  await send(standby, { kind: 'standby', id, roundId: second.roundId, intentId: replacement, activityId });

  // This replacement still fills the seat but brings a different bid.
  await send(host, reviewed, 409);
  const key = crypto.randomUUID();
  const command = { ...reviewed, lines: (await detail(host, id)).organizer!.best!.lines };
  const booked = await send(host, command, 200, key);
  expect(await send(host, command, 200, key)).toEqual(booked);
  const history = await read(standby, { id, view: 'history' });
  expect(history.history).toHaveLength(2);
  expect(history.history![0]).toMatchObject({ status: 'booked', mine: { activityId, seats: 1, unitPrice: 13001 } });
  expect(history.history![0]).not.toHaveProperty('plan');
  const ledger = (await read(host, { id, view: 'history' })).history![0]!;
  expect(ledger.plan).toMatchObject({ seats: 1, net: 1001 });
  expect(ledger.mine).toBeUndefined();
  expect((await read(guest, { id, view: 'history' })).history![0]).not.toHaveProperty('mine');
  expect((await detail(guest, id)).mine).toMatchObject({ intentId, eligibleWindowIds: [] });
  await send(host, { kind: 'fulfill', ...booked, roundId: second.roundId }, 409);
  const restored = await send(host, { kind: 'cancel', ...booked, roundId: second.roundId });
  expect((await detail(standby, id)).mine).toMatchObject({
    intentId: replacement,
    eligibleWindowIds: [definition.windows[0]!.id],
  });
  expect((await detail(guest, id)).mine!.eligibleWindowIds).toEqual([]);
  const updated = { ...definition, activities: definition.activities.map((a) => ({ ...a, price: 12500 })) };
  await send(host, { kind: 'revise', ...restored, definition: updated, visibility: 'unlisted' });
  const original = (await read(standby, { id, view: 'history' })).history![0]!;
  expect(original.status).toBe('cancelled');
  expect(original.activities[0]!.price).toBe(12000);
  expect(original.mine?.unitPrice).toBe(13001);
}, 60000);

test('an explicit offer funds a whole party only where it meets the posted floor', async () => {
  const definition = dated(listing('Lantern'), now + 48 * hour);
  const first = definition.activities[0]!;
  first.capacity = 2;
  first.min = 2;
  first.cost = 24002;
  const second = { ...first, id: crypto.randomUUID(), title: 'Second screening', price: 14000 };
  definition.activities.push(second);
  const window = definition.windows[0]!;
  definition.windows.push({
    ...window,
    id: crypto.randomUUID(),
    start: window.start + 2 * hour,
    end: window.end + 2 * hour,
    activityIds: [second.id],
  });
  const created = await send(host, { kind: 'create', definition, visibility: 'listed' });
  const { id } = created;
  const intent = { activityIds: [first.id, second.id], seats: 2, ceiling: 14567, bid: 13001, noticeHours: 1 };
  await send(guest, { kind: 'request', ...created, intentId: null, intent: { ...intent, bid: 14568 } }, 400);
  await send(guest, { kind: 'request', ...created, intentId: null, intent: { ...intent, until: now + hour } }, 400);
  await send(guest, { kind: 'request', ...created, intentId: null, intent });
  const mine = (await detail(guest, id)).mine!;
  expect(mine.eligibleWindowIds).toEqual([window.id]);
  const invitation = await invite(created, definition, mine.intentId);
  await send(guest, {
    kind: 'confirm',
    id,
    roundId: invitation.roundId,
    intentId: mine.intentId,
    activityId: first.id,
    accept: true,
  });
  const operator = await detail(host, id);
  expect(operator.organizer?.best).toMatchObject({ seats: 2, revenue: 26002, net: 0, feasible: true });
  expect(JSON.stringify(operator)).not.toContain('"bid"');
  await send(host, { kind: 'book', ...invitation, lines: operator.organizer!.best!.lines });
  const booked = (await read(guest, { id, view: 'history' })).history![0]!;
  expect(booked.mine).toEqual({ activityId: first.id, seats: 2, unitPrice: 13001 });
  expect(booked.activities[0]!.price).toBe(12000);
}, 60000);

test('a private target survives a stale transfer and moves to exactly one venue after explicit review', async () => {
  const unadmitted = await fixture.identity(['opening:read', 'opening:write']);
  expect((await fixture.send(unadmitted.bearer, 'GET', path)).status).toBe(403);
  const subjectId = fixture.baselineSubject;
  const preferences = {
    subjectId,
    region: 'Shanghai, CN',
    experienceVersion: '35 mm',
    currency: 'CNY',
    exponent: 2,
    timezone: 'Asia/Shanghai',
    ceiling: 14011,
    seats: 1,
    noticeHours: 2,
  };
  const saved = await send(guest, { kind: 'saveStanding', preferences });
  const collision = await send(guest, { kind: 'saveStanding', preferences: { ...preferences, region: ' SHANGHAI, CN ' } }, 409);
  expect(collision).toMatchObject({ code: 'conflict', duplicateStandingId: saved.id });
  expect(collision).not.toHaveProperty('preferences');
  const another = await send(guest, { kind: 'saveStanding', preferences: { ...preferences, experienceVersion: 'Digital' } });
  const change = { kind: 'saveStanding', preferences, standingId: another.id, revision: another.version } as const;
  expect(await send(guest, change, 409)).toMatchObject({ duplicateStandingId: saved.id });
  expect(await send(guest, { ...change, revision: another.version + 1 }, 409)).not.toHaveProperty('duplicateStandingId');
  await send(guest, { kind: 'removeStanding', standingId: another.id, revision: another.version });
  const query = { view: 'standing', standingId: saved.id } as const;
  expect((await read(guest, query)).matches).toEqual([]);
  const personal = path + '?' + new URLSearchParams(query);
  expect((await fixture.send(host, 'GET', personal)).status).toBe(404);
  const definition = dated(listing('Southbank'), now + 96 * hour);
  definition.activities[0]!.subjectId = subjectId;
  definition.region = 'shanghai, cn';
  const activityId = definition.activities[0]!.id;
  const created = await send(host, { kind: 'create', definition, visibility: 'listed' });
  const { id } = created;
  expect((await read(guest, query)).matches).toMatchObject([{ id, activities: [{ id: activityId }] }]);
  const moved = {
    kind: 'convertStanding',
    standingId: saved.id,
    revision: saved.version,
    activityId,
    ...created,
  } as const;
  const current = await send(host, {
    kind: 'revise',
    ...created,
    definition: { ...definition, title: 'Updated' },
    visibility: 'listed',
  });
  await send(guest, moved, 409);
  expect((await read(guest, query)).standingRequest?.preferences).toEqual(preferences);
  expect((await detail(guest, id)).mine).toBeUndefined();

  const key = crypto.randomUUID();
  const reviewed = { ...moved, version: current.version };
  expect(await send(guest, reviewed, 200, key)).toEqual(current);
  expect(await send(guest, reviewed, 200, key)).toEqual(current);
  expect((await fixture.send(guest, 'GET', personal)).status).toBe(404);
  const { mine } = await detail(guest, id);
  expect(mine?.intent).toMatchObject({ activityIds: [activityId], ceiling: preferences.ceiling });
  expect(JSON.stringify(await detail(host, id))).not.toContain(String(preferences.ceiling));
  await send(guest, { kind: 'withdraw', id, intentId: mine!.intentId });
  const retained = await fixture.pool.query(
    'SELECT request FROM openings.retained_intent WHERE route=0 AND venue_id=$1 AND intent_id=$2',
    [id, mine!.intentId],
  );
  expect(retained.rows[0].request.preferences.ceiling).toBe(preferences.ceiling);
  const again = await send(guest, { kind: 'saveStanding', preferences });
  await send(guest, { kind: 'removeStanding', standingId: again.id, revision: again.version });
  const savedRows = await fixture.pool.query(
    `SELECT 1 FROM openings.standing WHERE id IN ($1,$2) AND deleted_at IS NOT NULL`,
    [saved.id, again.id],
  );
  expect(savedRows.rowCount).toBe(2);
  const tickets = await fixture.pool.query(
    "SELECT resource_id FROM core.trash_item WHERE kind='opening_standing' AND resource_id IN ($1,$2)",
    [saved.id, again.id],
  );
  expect(tickets.rows).toEqual([{ resource_id: again.id }]);
  expect((await read(guest, { view: 'mine' })).items.map((item) => item.id)).not.toContain(id);
  expect((await detail(host, id)).organizer?.requestCount).toBe(0);
}, 60000);

test('two operators cannot consume overlapping commitments by one account', async () => {
  const start = now + 72 * hour;
  async function ready(name: string, operator: string) {
    const definition = dated(listing(name), start);
    const activityId = definition.activities[0]!.id;
    const head = await send(operator, { kind: 'create', definition, visibility: 'listed' });
    const intentId = await request(guest, head, activityId);
    const invitation = await invite(head, definition, intentId, operator);
    await send(guest, {
      kind: 'confirm',
      id: head.id,
      roundId: invitation.roundId,
      intentId,
      activityId,
      accept: true,
    });
    return { ...invitation, lines: (await detail(operator, head.id)).organizer!.best!.lines };
  }
  const left = await ready('East', host);
  const right = await ready('West', standby);
  const responses = await Promise.all([
    fixture.send(host, 'POST', path, { kind: 'book', ...left }),
    fixture.send(standby, 'POST', path, { kind: 'book', ...right }),
  ]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  const won = responses[0]!.ok ? left : right;
  const lost = won === left ? right : left;
  const booking = await detail(guest, won.id);
  expect(booking.booked).toBe(true);
  expect((await detail(guest, lost.id)).requested).toBe(true);
  now = start + 2 * hour;
  await send(won === left ? host : standby, {
    kind: 'fulfill',
    id: won.id,
    version: booking.version,
    roundId: won.roundId,
  });
  const page = await read(guest, { id: won.id, view: 'history' });
  expect(page.detail!.mine).toBeUndefined();
  expect(page.history![0]).toMatchObject({ status: 'fulfilled', mine: { seats: 1, unitPrice: 12000 } });
}, 60000);

test('automatic rounds wait for real bids, release a shortfall and require fresh consent before booking', async () => {
  const tick = () =>
    evaluateOpenings({
      pool: fixture.pool,
      clock: () => new Date(now),
      publicSubjects: async () => new Set<string>(),
    });
  const definition = dated(listing('After hours'), now + 24 * hour);
  definition.automatic = { pollHours: 2, confirmHours: 1 };
  const activity = definition.activities[0]!;
  activity.cost = 22_500;
  activity.capacity = 2;
  const activityId = activity.id;
  const windowIds = [definition.windows[0]!.id];
  const created = await send(host, { kind: 'create', definition, visibility: 'listed' });
  const { id } = created;
  const first = await request(guest, created, activityId);
  const second = await request(standby, created, activityId);
  await tick();
  // Two posted prices fall short even though the two private ceilings cover the cost.
  expect((await detail(host, id)).phase).toBe('pool');
  await send(standby, {
    kind: 'request',
    ...created,
    intentId: second,
    intent: { activityIds: [activityId], seats: 1, ceiling: 14_567, bid: 12_500, noticeHours: 1 },
  });
  const replacement = (await detail(standby, id)).mine!.intentId;
  await Promise.all([tick(), tick()]);
  const poll = (await detail(guest, id)).round!;
  expect(poll).toMatchObject({ deadline: now + 2 * hour, automatic: true });
  await send(guest, { kind: 'respond', id, roundId: poll.roundId, intentId: first, windowIds });
  now = poll.deadline;
  await tick();
  await tick();
  const waiting = await detail(host, id);
  expect(waiting.phase).toBe('pool');
  expect(waiting.organizer?.requestCount).toBe(2);
  expect((await detail(guest, id)).mine?.availableWindowIds).toBeUndefined();

  // New supply wakes the retained requests without reusing a single answer.
  await send(host, {
    kind: 'revise',
    id,
    version: waiting.version,
    definition: { ...definition, description: 'New shift' },
    visibility: 'listed',
  });
  await tick();
  const next = (await detail(host, id)).round!;
  expect(next.roundId).not.toBe(poll.roundId);
  const roundId = next.roundId;
  await send(guest, { kind: 'respond', id, roundId: poll.roundId, intentId: first, windowIds }, 409);
  await send(guest, { kind: 'respond', id, roundId, intentId: first, windowIds });
  await send(standby, { kind: 'respond', id, roundId, intentId: replacement, windowIds });
  now = next.deadline + 30 * 60_000;
  await tick();
  const offer = (await detail(host, id)).round!;
  expect(offer).toMatchObject({ roundId, windowId: windowIds[0]!, automatic: true, deadline: now + hour });
  await send(guest, { kind: 'confirm', id, roundId, intentId: first, activityId, accept: true });
  await send(standby, { kind: 'confirm', id, roundId, intentId: replacement, activityId, accept: true });
  now = offer.deadline;
  await tick();
  expect((await detail(host, id)).organizer?.best).toMatchObject({ feasible: true, net: 0 });
  expect((await detail(guest, id)).booked).toBe(false);
  // A revocation after the deadline still invalidates the full bundle before the host acts.
  await send(standby, { kind: 'confirm', id, roundId, intentId: replacement, activityId, accept: false });
  await tick();
  expect((await detail(host, id)).phase).toBe('pool');
  expect((await detail(guest, id)).mine?.intentId).toBe(first);
  const history = (await read(host, { id, view: 'history' })).history!;
  expect(history.map((attempt) => attempt.status)).toEqual(['released', 'released']);
}, 60_000);

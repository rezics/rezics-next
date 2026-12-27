import { afterAll, beforeAll, expect, test } from 'bun:test';
import {
  isOpeningPage,
  type OpeningCommand,
  type OpeningDefinition,
  type OpeningQuery,
  type OpeningReceipt,
} from '@rezics/openings';
import { createProfileEntryFixture, type NativeProfileFixture } from '../library/support/profile-entry-fixture.ts';

const path = '/v1/openings';
const hour = 3_600_000;
let now = Date.now();
let fixture: NativeProfileFixture;

beforeAll(async () => {
  fixture = await createProfileEntryFixture({ projectLinks: false, clock: () => new Date(now) });
}, 120000);
afterAll(async () => {
  await fixture?.close();
});

async function member() {
  const person = await fixture.identity(['opening:read', 'opening:write']);
  await fixture.grantAccountActions(person.actor.accountId, ['gate:openings']);
  return person.bearer;
}

async function write(who: string, command: OpeningCommand, key?: string) {
  const response = await fixture.send(who, 'POST', path, command, key);
  const value = await response.json();
  expect({ status: response.status, value }).toMatchObject({ status: 200 });
  return value as OpeningReceipt;
}

async function read(who: string, query: OpeningQuery) {
  const response = await fixture.send(who, 'GET', path + '?' + new URLSearchParams(query));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  const value = await response.json();
  if (!isOpeningPage(value, query)) throw new Error('Unexpected openings response');
  return value;
}

async function notices(who: string) {
  return (await read(who, { view: 'notices' })).notices!;
}

test('a personal invitation replaces a poll, while cancellation survives another poll and a late dismissal', async () => {
  const host = await member();
  const guest = await member();
  const other = await member();
  const activityId = crypto.randomUUID();
  const windowId = crypto.randomUUID();
  const start = now + 36 * hour;
  const definition: OpeningDefinition = {
    title: 'Nightfall',
    venue: 'West Gate',
    description: 'Private proposal',
    timezone: 'Asia/Shanghai',
    currency: 'CNY',
    exponent: 2,
    resources: [],
    activities: [
      {
        id: activityId,
        title: 'Late show',
        room: 'Red',
        version: '35 mm',
        min: 1,
        capacity: 1,
        price: 12000,
        cost: 10000,
        requirements: [],
      },
    ],
    windows: [{ id: windowId, start, end: start + hour, cost: 0, available: true, activityIds: [activityId] }],
  };
  const venue = await write(host, { kind: 'create', definition, visibility: 'unlisted' });
  const { id } = venue;
  const intent = { activityIds: [activityId], seats: 1, bid: 12613, ceiling: 14123, noticeHours: 1 };
  await write(guest, { kind: 'request', ...venue, intentId: null, intent });
  const intentId = (await read(guest, { id })).detail!.mine!.intentId;
  const poll = await write(host, { kind: 'poll', ...venue, deadline: now + hour });
  const [prompt] = await notices(guest);
  if (!prompt) throw new Error('A poll must reach its eligible participant.');
  const { roundId, noticeId } = prompt;
  expect(prompt).toEqual({
    id,
    roundId,
    noticeId,
    kind: 'poll',
    title: definition.title,
    venue: definition.venue,
    createdAt: expect.any(Number),
    deadline: now + hour,
  });
  expect(await notices(other)).toEqual([]);
  expect((await fixture.send(other, 'POST', path, { kind: 'seen', id, noticeId })).status).toBe(409);
  await write(other, { kind: 'request', ...poll, intentId: null, intent });
  const late = (await read(other, { id })).detail!.mine!.intentId;
  expect(await notices(other)).toMatchObject([{ kind: 'poll', roundId }]);
  await write(other, { kind: 'withdraw', id, intentId: late });
  expect(await notices(other)).toEqual([]);
  expect(await notices(guest)).toEqual([prompt]);

  await write(guest, { kind: 'respond', id, roundId, intentId, windowIds: [windowId] });
  expect(await notices(guest)).toEqual([]);
  const offer = await write(host, {
    kind: 'invite',
    ...poll,
    roundId,
    windowId,
    activityIds: [activityId],
    deadline: now + 2 * hour,
  });
  expect((await fixture.send(guest, 'POST', path, { kind: 'seen', id, noticeId })).status).toBe(409);
  expect(await notices(guest)).toMatchObject([{ kind: 'confirm', roundId, deadline: now + 2 * hour }]);
  await write(guest, { kind: 'confirm', id, roundId, intentId, activityId, accept: true });
  expect(await notices(guest)).toEqual([]);
  expect(await notices(host)).toMatchObject([{ kind: 'ready', id, roundId }]);
  const lines = (await read(host, { id })).detail!.organizer!.best!.lines;
  const booked = await write(host, { kind: 'book', ...offer, roundId, lines });
  expect(await notices(host)).toEqual([]);
  const [booking] = await notices(guest);
  expect(booking).toMatchObject({ kind: 'booked', roundId });
  const dismissal = { kind: 'seen', id, noticeId: booking!.noticeId } as const;
  const key = crypto.randomUUID();
  expect(await write(guest, dismissal, key)).toEqual(booked);
  expect(await notices(guest)).toEqual([]);

  const cancelled = await write(host, { kind: 'cancel', ...booked, roundId });
  const revised = await write(host, {
    kind: 'revise',
    ...cancelled,
    visibility: 'unlisted',
    definition: { ...definition, title: 'New programme' },
  });
  await write(host, { kind: 'poll', ...revised, deadline: now + hour });
  expect(await write(guest, dismissal, key)).toEqual(booked);
  const latest = await notices(guest);
  expect(latest).toHaveLength(2);
  expect(latest).toContainEqual(expect.objectContaining({ kind: 'poll', title: 'New programme' }));
  expect(latest).toContainEqual(expect.objectContaining({ kind: 'cancelled', roundId, title: 'Nightfall' }));
  expect((await read(guest, { id, view: 'history', roundId })).history).toMatchObject([
    { status: 'cancelled', roundId, mine: { unitPrice: intent.bid } },
  ]);
  now += hour;
  expect(await notices(guest)).toMatchObject([{ kind: 'cancelled', roundId }]);
  await write(guest, { kind: 'withdraw', id, intentId });
  expect(await notices(guest)).toMatchObject([{ kind: 'cancelled', roundId }]);
  expect(await notices(other)).toEqual([]);
}, 60000);

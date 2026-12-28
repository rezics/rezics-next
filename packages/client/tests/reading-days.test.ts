import { expect, test } from 'bun:test';
import {
  changeReadingDay,
  createReadingDayWalk,
  readReadingStreak,
  type ReadingDayPage,
} from '@rezics/client/reading-days';
import { json, recordingClient } from './recording-client.ts';

const revision = '019a1b2c-3d4e-7f00-8a00-000000000001';
const checkins: ReadingDayPage = {
  source: 'checkins',
  rows: [{ day: '2024-02-29', kind: 'checkin', revision }],
  examined: 1,
  generation: 'a'.repeat(64),
  observedAt: Date.parse('2024-03-03T00:15:00Z'),
  canEdit: true,
  next: null,
};
const journal: ReadingDayPage = {
  ...checkins,
  source: 'journal',
  examined: 3,
  rows: [
    { day: '2024-02-29', kind: 'started', revision: null },
    { day: '2024-03-01', kind: 'finished', revision: null },
    { day: '2024-02-28', kind: 'started', revision: null },
    { day: '2024-02-29', kind: 'finished', revision: null },
    { day: '2024-01-01', kind: 'started', revision: null },
  ],
};

test('a leap day counts once across check-ins and journals, with grace only through local yesterday', async () => {
  const cursor = 'more/+?%2F';
  const { client, sent } = recordingClient([
    Response.json(checkins),
    Response.json({ ...journal, rows: [], examined: 128, next: cursor }),
    Response.json(journal),
    Response.json(checkins),
    Response.json(journal),
  ]);
  const local = await readReadingStreak(client, 'America/Los_Angeles');
  expect(local).toMatchObject({ today: '2024-03-02', days: 4, longest: 3, current: 3, through: '2024-03-01' });
  expect(local.daysByDate.get('2024-02-29')).toEqual({ started: true, finished: true, revision });
  expect(sent.map(({ url }) => Object.fromEntries(new URL(url).searchParams))).toEqual([
    { source: 'checkins' },
    { source: 'journal' },
    { source: 'journal', cursor },
  ]);
  const utc = await readReadingStreak(client, 'UTC');
  expect(utc).toMatchObject({ today: '2024-03-03', days: 4, longest: 3, current: 0, through: null });
});

test('a correction between sources prevents the final page from completing a mixed streak', async () => {
  const walk = createReadingDayWalk('UTC');
  const signal = new AbortController().signal;
  expect(await walk.step(async () => checkins, signal)).toBeNull();
  await expect(walk.step(async () => ({ ...journal, generation: 'b'.repeat(64) }), signal)).rejects.toMatchObject({
    reason: 'changed',
  });
  expect(walk.examined).toBe('1');
});

test('an unconfirmed move retries the original intent and distinguishes a reused key from a stale day', async () => {
  const change = { from: '2024-02-29', to: '2024-02-28', revision, zone: 'America/Los_Angeles' };
  const receipt = { from: change.from, to: change.to, revision: '019a1b2c-3d4e-7f00-8a00-000000000002' };
  const key = 'move "leap day"'.padEnd(255, 'x');
  const { client, sent } = recordingClient([
    Response.json({ ...receipt, revision }),
    Response.json(receipt),
    json(422, { code: 'idempotency_conflict' }),
    json(409, { code: 'conflict' }),
  ]);
  expect(await changeReadingDay(client, change, key + 'x')).toEqual({ kind: 'invalid' });
  expect(await changeReadingDay(client, change, key)).toEqual({ kind: 'uncertain' });
  expect(await changeReadingDay(client, change, key)).toEqual({ kind: 'applied', receipt });
  expect(sent).toHaveLength(2);
  for (const request of sent) {
    expect(request.method).toBe('PUT');
    expect(new URL(request.url).pathname).toBe('/v1/libraryReadingDays');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(key));
    expect(await request.json()).toEqual(change);
  }
  const remove = { ...change, to: null };
  expect(await changeReadingDay(client, remove, key)).toEqual({ kind: 'key_conflict' });
  expect(await changeReadingDay(client, remove, 'delete')).toEqual({ kind: 'changed' });
});

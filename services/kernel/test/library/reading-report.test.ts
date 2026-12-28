import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { ReadingDayPage } from '@rezics/operations/reading-day';
import type { ReadingReportPage } from '@rezics/operations/reading-report';
import { createProfileEntryFixture, type NativeProfileFixture } from './support/profile-entry-fixture.ts';
import { sessionScopes } from './support/session-profile-fixture.ts';

let native: NativeProfileFixture;
let owner: NativeProfileFixture['owner'];
let other: NativeProfileFixture['owner'];
const books: string[] = [];
const base = '/v1/libraryReadingReport?year=2024&detail=activity&cohort=';
const owned = base + 'owned';
const read = base + 'read&repeat=classify';

beforeAll(async () => {
  const now = new Date();
  native = await createProfileEntryFixture({ clock: () => now, projectLinks: false });
  const scopes = [...sessionScopes, 'copy:create', 'copy:list'];
  owner = await native.identity(scopes);
  other = await native.identity(scopes);
  await native.activate(await native.publish(bundledRelease));
  expect((await native.send('steward', 'POST', '/v1/platform/exposure/reading_progress:open')).status).toBe(200);
  for (const label of ['Across years', 'Overlapping dates', 'Single finish']) {
    const response = await native.send('owner', 'POST', '/v1/subjects', {
      type: 'schema:Book',
      labels: { en: label },
    });
    expect(response.status).toBe(201);
    books.push((await response.json()).subject.id);
  }
}, 120_000);
afterAll(async () => {
  await native?.close();
});

async function write(method: string, path: string, body: object, status = 200) {
  const response = await native.send(owner.bearer, method, path, body);
  expect(response.status).toBe(status);
  return response.json();
}

async function page(path: string, bearer = owner.bearer): Promise<ReadingReportPage> {
  const response = await native.send(bearer, 'GET', path);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return response.json();
}

async function finish(subjectId: string, finishDate: object, pages?: string) {
  const created = await write(
    'POST',
    '/v1/progressSessions',
    {
      subjectId,
      mode: 'scalar_amount',
      unit: 'page',
      total: '120',
    },
    201,
  );
  const id: string = created.progressSession.id;
  const path = '/v1/progressSessions/' + id;
  if (pages) await write('POST', path + ':record', { revision: 1, amount: pages });
  await write('POST', path + ':complete', { revision: pages ? 2 : 1 });
  await write('PATCH', path + '/journal', {
    revision: 0,
    finishDate,
    reflection: 'Private journal text',
    ...(pages && { assessment: { units: 0 } }),
  });
  return id;
}

test('report order follows recorded sessions while rereads require a provably earlier reported finish', async () => {
  const prior = await finish(books[0]!, { year: 2023 });
  const across = await finish(books[0]!, { year: 2024, month: 1 }, '12');
  const month = await finish(books[1]!, { year: 2024, month: 5 });
  const day = await finish(books[1]!, { year: 2024, month: 5, day: 17 });
  const later = await finish(books[1]!, { year: 2024, month: 6 });
  const only = await finish(books[2]!, { year: 2024 });

  const report = await page(read);
  expect(report).toMatchObject({ examined: 5, unsupported: 0, next: null });
  // One clock for every start. A partial date must not break this descending UUID tie.
  const expected = [
    { id: across, month: 1, day: null, repetition: 'again' },
    { id: month, month: 5, day: null, repetition: null },
    { id: day, month: 5, day: 17, repetition: null },
    { id: later, month: 6, day: null, repetition: 'again' },
    { id: only, month: null, day: null, repetition: 'first' },
  ].sort((a, b) => b.id.localeCompare(a.id));
  expect(report.rows.map(({ month, day, repetition }) => ({ month, day, repetition }))).toEqual(
    expected.map(({ month, day, repetition }) => ({ month, day, repetition })),
  );
  expect(report.rows.find((row) => row.month === 1)).toMatchObject({
    pages: '12',
    totalPages: '120',
    seconds: null,
    score: 0,
    comparison: null,
    title: null,
  });
  expect(report.rows.find((row) => row.month === null)?.pages).toBeNull();
  expect(JSON.stringify(report)).not.toContain('Private journal text');
  expect((await page(read, other.bearer)).rows).toEqual([]);
  expect((await native.send(owner.bearer, 'GET', read + '&scores=compare')).status).toBe(403);
  expect((await native.send(owner.bearer, 'GET', read + '&accountId=' + other.actor.accountId)).status).toBe(400);
  expect((await native.send('anonymous', 'GET', read)).status).toBe(401);

  await write('PATCH', '/v1/progressSessions/' + prior + '/journal', { revision: 1, finishDate: null });
  const corrected = await page(read);
  expect(corrected.revision).not.toBe(report.revision);
  expect(corrected.rows.find((row) => row.month === 1)?.repetition).toBeNull();

  await write('PATCH', '/v1/progressSessions/' + day + '/journal', {
    revision: 1,
    startDate: { year: 2024, month: 5, day: 13 },
    finishDate: { year: 2024, month: 5, day: 17 },
  });
  const dates = await native.send(owner.bearer, 'GET', '/v1/libraryReadingDays?source=journal');
  expect(dates.status).toBe(200);
  const days: ReadingDayPage = await dates.json();
  expect(days).toMatchObject({ examined: 6, next: null });
  expect(days.rows).toEqual([
    { day: '2024-05-13', kind: 'started', revision: null },
    { day: '2024-05-17', kind: 'finished', revision: null },
  ]);
}, 120_000);

test('owned copies collapse across continuations and the cursor never grants access', async () => {
  const [first, second] = [...books].sort();
  const copy = (subjectId: string, purchase: 'purchased' | 'other' | null = null) =>
    write('POST', '/v1/copies', { subjectId, kind: 'physical', status: 'owned', purchase }, 201);
  for (let i = 0; i < 16; i++) await copy(first!);
  await copy(first!, 'purchased');
  await copy(second!);
  const start = await page(owned);
  expect(start.examined).toBe(16);
  expect(start.rows).toHaveLength(1);
  expect(start.rows[0]!.purchased).toBe(true);
  expect(start.next).toBeString();
  const continuation = owned + '&cursor=' + encodeURIComponent(start.next!);
  const end = await page(continuation);
  expect(end).toMatchObject({ revision: start.revision, examined: 2, next: null });
  expect(end.rows).toHaveLength(1);
  expect(end.rows[0]!.purchased).toBeNull();
  expect(end.rows[0]!.key).not.toBe(start.rows[0]!.key);
  expect((await native.send(other.bearer, 'GET', continuation)).status).toBe(400);
  expect((await native.send(owner.bearer, 'GET', continuation.replace('year=2024', 'year=2025'))).status).toBe(400);
  const limited = await native.identity(sessionScopes);
  expect((await native.send(limited.bearer, 'GET', owned)).status).toBe(403);
  await native.setLibraryOpen(false);
  try {
    expect((await native.send(owner.bearer, 'GET', continuation)).status).toBe(403);
  } finally {
    await native.setLibraryOpen(true);
  }
  expect(await page(continuation)).toEqual(end);
  await copy(first!);
  expect((await native.send(owner.bearer, 'GET', continuation)).status).toBe(409);
}, 120_000);

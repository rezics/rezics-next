import { steamResponse } from './steam-response.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createSteamPlaytimeLookup } from '../../src/footprint/steam.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createProfileEntryFixture, type NativeProfileFixture } from '../library/support/profile-entry-fixture.ts';
import { checkGrowth, openGrowthDatabase, settle, type GrowthDatabase } from '../support/growth.ts';

const path = '/v1/footprints';
const scopes = [
  'account:read',
  'account:update',
  'footprint:read',
  'footprint:write',
  'subject:read',
  'progress_session:read',
  'progress_session:create',
];
let native: NativeProfileFixture;
let growth: GrowthDatabase;
let owner: Awaited<ReturnType<NativeProfileFixture['identity']>>;
let other: typeof owner;
let providerCalls = 0;

beforeAll(async () => {
  growth = await openGrowthDatabase();
  const steamPlaytime = createSteamPlaytimeLookup(
    'fixture-key',
    steamResponse(async () => {
      providerCalls++;
      expect(growth.pool.totalCount).toBe(growth.pool.idleCount);
      await Bun.sleep(25);
      expect(growth.pool.totalCount).toBe(growth.pool.idleCount);
      return Response.json({ response: { games: [{ appid: 123, playtime_forever: 60 }] } });
    }),
  );
  native = await createProfileEntryFixture({ projectLinks: false, pool: growth.pool, steamPlaytime });
  [owner, other] = await Promise.all([native.identity(scopes), native.identity(scopes)]);
}, 120_000);
afterAll(async () => {
  await native?.close();
  await growth?.close();
});

async function send(method: string, path: string, body?: unknown, status = 200, bearer = owner.bearer, key?: string) {
  const response = await native.send(bearer, method, path, body, key);
  const value = await response.json();
  expect({ status: response.status, value }).toMatchObject({ status });
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  return value;
}

test('owners record indexed context, correct totals and keep provider and process hours separate', async () => {
  const targetId = await native.createSubject('game', 'Footprint target');
  const softwareId = await native.createSubject('recipe', 'Footprint software role');
  const deviceId = await native.createSubject('recipe', 'Footprint device role');
  const interval = { startedAt: '2026-11-20T19:00:00Z', endedAt: '2026-11-20T19:45:00Z' };
  const manual = { targetId, softwareId, deviceId, ...interval };
  const reported = await send('POST', path, manual, 201);
  const originId = randomUUID();
  const processRun = { targetId, softwareId, originId, ...interval };
  const collected = await send('POST', path, processRun, 201);
  expect(await send('POST', path, processRun, 201)).toEqual(collected);
  await send('POST', path, { targetId: softwareId, durationSeconds: 1200 }, 201);
  const page = await send('GET', `${path}?deviceId=${deviceId}&softwareId=${softwareId}`);
  expect(page.entries.map((item: { id: string }) => item.id)).toEqual([reported.id]);
  expect(page.entries[0]).toMatchObject({ targetId, deviceId, softwareId, durationSeconds: 2700 });
  expect(await send('GET', `${path}/${reported.id}`, undefined, 404, other.bearer)).toMatchObject({
    code: 'not_found',
  });
  expect((await send('GET', path, undefined, 200, other.bearer)).entries).toEqual([]);

  await send('PUT', `${path}/${reported.id}`, { ...manual, durationSeconds: 900, revision: 1 });
  await send('PUT', `${path}/${reported.id}`, { ...manual, revision: 1 }, 409);
  expect(await send('GET', `/v1/footprintTotals?targetId=${targetId}`)).toEqual([
    { measurement: 'process_elapsed', entries: '1', measuredEntries: '1', seconds: '2700' },
    { measurement: 'reported', entries: '1', measuredEntries: '1', seconds: '900' },
  ]);

  const provider = {
    targetId,
    provider: 'steam',
    sourceAccount: 'test account',
    externalTitle: 'test app id',
    window: 'lifetime',
    durationSeconds: 360000,
    observedAt: '2026-11-20T20:00:00Z',
  };
  const saved = await send('PUT', '/v1/footprintProviderTotals', provider);
  await send('PUT', '/v1/footprintProviderTotals', {
    ...provider,
    durationSeconds: 345600,
    observedAt: '2026-11-20T21:00:00Z',
  });
  await send('PUT', '/v1/footprintProviderTotals', provider, 409);
  const observations = (await send('GET', `/v1/footprintProviderTotals?targetId=${targetId}`)).observations;
  expect(observations).toMatchObject([{ ...saved, durationSeconds: 345600 }]);

  await send('POST', `${path}/${reported.id}:retire`, { revision: 2 });
  expect(await send('GET', `/v1/footprintTotals?deviceId=${deviceId}`)).toEqual([]);
  expect((await send('GET', `${path}?targetId=${softwareId}`)).entries[0]).toMatchObject({ durationSeconds: 1200 });
  const base = '/v1/accounts/' + owner.actor.accountId + '/trash';
  async function ticket(kind: string) {
    const { items } = await send('GET', base);
    return base + '/' + items.find((row: { kind: string }) => row.kind === kind).ticket;
  }
  await send('GET', path + '/' + reported.id, undefined, 404);
  const entry = await ticket('footprint_entry');
  expect(await send('GET', entry)).toMatchObject({ text: '900 s' });
  await send('POST', entry + '/restore');
  expect((await send('GET', path + '/' + reported.id)).record).toMatchObject({ revision: 3, durationSeconds: 900 });
  expect(await send('GET', `/v1/footprintTotals?deviceId=${deviceId}`)).toEqual([
    { measurement: 'reported', entries: '1', measuredEntries: '1', seconds: '900' },
  ]);
  await send('POST', entry + '/restore', undefined, 404);

  const remove = (observedAt: string) =>
    `/v1/footprintProviderTotals/${saved.id}?observedAt=${encodeURIComponent(observedAt)}`;
  await send('DELETE', remove(provider.observedAt), undefined, 409);
  const readTotals = async () => (await send('GET', `/v1/footprintProviderTotals?targetId=${targetId}`)).observations;
  expect(await readTotals()).toEqual(observations);
  await send('DELETE', remove(observations[0].observedAt));
  await send('POST', (await ticket('footprint_provider_total')) + '/restore');
  expect(await readTotals()).toEqual(observations);
  await send('DELETE', remove(observations[0].observedAt));
  const previous = await ticket('footprint_provider_total');
  const replacement = await send('PUT', '/v1/footprintProviderTotals', provider);
  expect(replacement.id).not.toBe(saved.id);
  await send('POST', previous + '/restore', undefined, 409);
  expect(await send('GET', previous)).toMatchObject({ text: '345600 s' });
  const after = (await send('GET', `/v1/footprintProviderTotals?targetId=${targetId}`)).observations;
  expect(after).toMatchObject([{ ...replacement, durationSeconds: 360000 }]);
}, 45_000);

test('Steam preview, publication and replay stay bounded across unrelated timeline growth', async () => {
  const targetId = await native.createSubject('game', 'Selected Steam title');
  const unrelated = await native.createSubject('game', 'Unrelated timeline title');
  const { accountId } = owner.actor;
  const route = routeOf(accountId)!;
  const input = { targetId, steamId: '76561198000000000', appId: '123' };
  const providerPath = '/v1/footprintProviderTotals';
  await settle(growth, { analyze: true });
  const report = await checkGrowth(growth, {
    name: 'Footprint mounted Steam preview publication and replay',
    scales: [256, 1024, 4096],
    repetitions: 3,
    captureMode: 'cost-folded',
    warmupSettlementOnly: true,
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    seededRelations: ['footprint.entry', 'footprint.timeline', 'footprint.total'],
    async grow(db, scale, previous) {
      const ids = Array.from({ length: scale - previous }, () => newId(route));
      await db.admin.query(
        `INSERT INTO footprint.entry (route, account_id, id, target_id, duration_seconds, measurement, recorded_at)
         SELECT $1, $2, id, $3, 1200, 'reported', now() FROM unnest($4::uuid[]) id`,
        [route, accountId, unrelated, ids],
      );
    },
    async operation() {
      const calls = providerCalls;
      const observed = await send('POST', '/v1/footprintSteamPreview', input);
      expect(observed).toMatchObject({ targetId, durationSeconds: 3600, provider: 'steam', window: 'lifetime' });
      const key = randomUUID();
      const saved = await send('PUT', providerPath, observed, 200, owner.bearer, key);
      expect(await send('PUT', providerPath, observed, 200, owner.bearer, key)).toEqual(saved);
      expect((await send('GET', `${providerPath}?targetId=${targetId}`)).observations).toMatchObject([observed]);
      expect(providerCalls - calls).toBe(1);
    },
  });
  console.info(
    'Footprint mounted growth',
    report.samples.map(({ scale, cost }) => ({
      scale,
      rows: cost.rows,
      blocks: cost.blocks,
      statements: cost.statements,
    })),
  );
}, 120_000);

test('the released book, media and software Subjects use the same timeline and optional progress link', async () => {
  await native.activate(await native.publish(bundledRelease));
  await native.send('steward', 'POST', '/v1/platform/exposure/reading_progress:open');
  const create = async (type: string, label: string) => {
    const response = await native.send('owner', 'POST', '/v1/subjects', { type, labels: { en: label } });
    const value = await response.json();
    expect({ status: response.status, value }).toMatchObject({ status: 201 });
    return value.subject.id as string;
  };
  const book = await create('schema:Book', 'Novel');
  const episode = await create('schema:Episode', 'Media episode');
  const software = await create('schema:SoftwareApplication', 'Legado');
  const device = await create('schema:ProductModel', 'Galaxy S24');
  const progress = await send(
    'POST',
    '/v1/progressSessions',
    { subjectId: book, mode: 'scalar_amount', unit: 'page' },
    201,
  );
  const selected = {
    targetId: book,
    deviceId: device,
    softwareId: software,
    progressSessionId: progress.progressSession.id,
  };
  const first = await send('POST', path, { ...selected, day: '2026-11-20', durationSeconds: 2700 }, 201);
  await send('POST', path, { ...selected, day: '2026-11-21', durationSeconds: 1200 }, 201);
  await send('POST', path, { targetId: episode, day: '2026-11-20' }, 201);
  await send('POST', path, { targetId: software, durationSeconds: 600 }, 201);
  const linked = await send('GET', `${path}?progressSessionId=${progress.progressSession.id}`);
  expect(linked.entries).toHaveLength(2);
  expect(linked.titles).toMatchObject({ [book]: 'Novel', [device]: 'Galaxy S24', [software]: 'Legado' });
  const asSoftware = await send(
    'GET',
    `${path}?softwareId=${software}&deviceId=${device}&from=2026-11-20T00:00:00Z&before=2026-11-21T00:00:00Z`,
  );
  expect(asSoftware.entries).toMatchObject([{ id: first.id, targetId: book, durationSeconds: 2700 }]);
  const dateTotals = await send(
    'GET',
    `/v1/footprintTotals?softwareId=${software}&fromDay=2026-11-20&beforeDay=2026-11-21`,
  );
  expect(dateTotals).toEqual([{ measurement: 'reported', entries: '1', measuredEntries: '1', seconds: '2700' }]);
  const unknown = await send('GET', `/v1/footprintTotals?targetId=${episode}`);
  expect(unknown).toEqual([{ measurement: 'reported', entries: '1', measuredEntries: '0', seconds: '0' }]);
  const linkWrongTarget = await send('POST', path, { ...selected, targetId: software, durationSeconds: 30 }, 404);
  expect(linkWrongTarget).toMatchObject({ code: 'not_found' });
}, 60_000);

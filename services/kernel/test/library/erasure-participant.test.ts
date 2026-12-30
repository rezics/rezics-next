import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { readErasureStatus, recordLateErasureItem, resolveLateErasureItem } from '../../src/access/erasure.ts';
import { noEffect, runCommand } from '../../src/command/command.ts';
import { GrantDeniedError } from '../../src/access/contract/errors.ts';
import { createEntryCommands } from '../../src/library/entries.ts';
import { GEO_SUBSCRIPTION_CHANGED } from '../../src/library/geo-subscription-events.ts';
import { createGeoSubscriptionCommands, type GeoSubscriptionCondition } from '../../src/library/geo-subscriptions.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { nativeFixture } from '../access/native-account-bindings-fixture.ts';
import { deletePersona, drainEffects } from '../support/account-deletion.ts';
import { capture, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import { createPersonas, type Persona, type PersonasOptions } from '../support/personas.ts';
import { testKernel, testTokens, type TestKernel } from '../support/test-kernel.ts';
import { startErasureWorker, waitForLibraryErasure } from './support/erasure-worker.ts';

let db: GrowthDatabase;
let auth: Awaited<ReturnType<typeof nativeFixture>>;
let kernel: TestKernel;
let options: PersonasOptions;
let people: Awaited<ReturnType<typeof createPersonas>>;
let client: Awaited<ReturnType<typeof createWorkClient>>;
let worker: Awaited<ReturnType<typeof startErasureWorker>> | undefined;
let subjectId: string;
let privateId: string;
let unlistedId: string;
let sessionId: string;
let oldActor: Awaited<ReturnType<TestKernel['testAccess']['authenticate']>>;
let entries: ReturnType<typeof createEntryCommands>;
let correctionReviewId: string;
const key = () => crypto.randomUUID();
const radius = { kind: 'radius', center: [120.915, 30.187], radiusMeters: 2400 } as const;

function geoSettings(access = () => true) {
  async function assertGrant() {
    if (!access()) throw new ProblemError('not_found');
  }
  return createGeoSubscriptionCommands({
    pool: db.pool,
    access: kernel.testAccess,
    grant: { action: 'account:update', read: assertGrant, authorize: assertGrant },
    normalizeCondition: (condition) => condition as GeoSubscriptionCondition,
  });
}

async function request(as: Persona | null, method: string, path: string, body?: unknown) {
  return kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        ...(as ? { authorization: `Bearer ${as.bearer}` } : {}),
        'idempotency-key': JSON.stringify(key()),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
}
async function json(response: Response, status: number) {
  const body = await response.json();
  expect(response.status, JSON.stringify(body)).toBe(status);
  return body;
}

beforeAll(async () => {
  db = await openGrowthDatabase();
  await bootstrapRelease(db.pool, bundledRelease);
  auth = await nativeFixture(db.pool);
  const service = auth.host.service;
  kernel = testKernel({
    pool: db.pool,
    auth: { ...service.verifier, fetch: (url, init) => service.handler(new Request(url, init)) },
    writeRate: createWriteRateLimiter({
      secret: 'library-erasure-native-write-rate-secret',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 60 } } }),
    }),
  });
  options = { version: 1, pool: db.pool, auth };
  people = await createPersonas(kernel, options);
  for (const group of ['collections', 'personal_library', 'reading_progress'])
    await json(await request(people.staff, 'POST', `/v1/platform/exposure/${group}:open`), 200);
  await json(
    await request(people.staff, 'POST', '/v1/grants', {
      resource: { route: 0, id: GLOBAL_CONTEXT },
      subject: { kind: 'account', id: people.staff.accountId },
      actions: ['subject:create'],
      valid: '(,)',
    }),
    201,
  );
  subjectId = (
    await json(
      await request(people.staff, 'POST', '/v1/subjects', {
        type: 'schema:Book',
        labels: { en: 'Native terminal Library fixture' },
      }),
      201,
    )
  ).subject.id;
  await json(await request(people.bob, 'PUT', `/v1/libraryEntries/${subjectId}`, { state: 'planned' }), 201);
  // Cross the real 100-key boundary; each copy is created through the ordinary API.
  for (let i = 0; i < 101; i++)
    await json(
      await request(people.bob, 'POST', '/v1/copies', {
        subjectId,
        kind: 'physical',
        status: 'owned',
        note: `private copy ${i}`,
      }),
      201,
    );
  privateId = (
    await json(
      await request(people.bob, 'POST', '/v1/collections', {
        title: 'private terminal contribution',
        visibility: 'private',
      }),
      201,
    )
  ).collection.id;
  await json(
    await request(people.bob, 'PATCH', `/v1/collections/${privateId}`, {
      revision: 1,
      title: 'private terminal contribution with retained metadata history',
    }),
    200,
  );
  unlistedId = (
    await json(
      await request(people.bob, 'POST', '/v1/collections', {
        title: 'unlisted terminal contribution',
        visibility: 'unlisted',
      }),
      201,
    )
  ).collection.id;
  sessionId = (
    await json(
      await request(people.bob, 'POST', '/v1/progressSessions', {
        subjectId,
        mode: 'scalar_amount',
        unit: 'page',
        total: '500',
      }),
      201,
    )
  ).progressSession.id;
  oldActor = await kernel.testAccess.authenticate(people.bob.bearer, { pool: db.pool, deadline: Date.now() + 5000 });
  await geoSettings().create(oldActor, { condition: radius }, key());
  entries = createEntryCommands({ pool: db.pool, access: kernel.testAccess, tokens: testTokens() });
  const ownedEntry = await entries.readEntry(oldActor, subjectId);
  if (!ownedEntry.incarnationId) throw new Error('Expected an incarnated entry for correction erasure coverage');
  correctionReviewId = (
    await json(
      await request(people.bob, 'POST', '/v1/libraryEntryAnnotationCorrections', {
        items: [
          {
            subjectId,
            incarnationId: ownedEntry.incarnationId,
            currentRevision: ownedEntry.revision,
            note: { op: 'set', value: 'private review state erased with owner' },
            priority: { op: 'preserve' },
          },
        ],
      }),
      201,
    )
  ).review.reviewId;
  client = await createWorkClient(db.url);
  // Auth owns its separate executor; the default kernel worker runs in its own process.
  worker = await startErasureWorker(db.url, client);
}, 360_000);

afterAll(async () => {
  await worker?.close();
  await client?.close();
  await auth?.close();
  await db?.close();
});

async function acknowledged(persona: Persona, outcome: 'none' | 'erased') {
  const { accountId } = persona;
  await drainEffects(db.pool, partitionOf(routeOf(accountId)!));
  expect(await waitForLibraryErasure(db.pool, accountId)).toBe(outcome);
  expect(await readErasureStatus(db.pool, accountId)).toMatchObject({
    version: 1,
    participants: { library: { outcome, retained: [] } },
  });
}

test('a fresh Auth deletion reaches none only after native and receiving closure', async () => {
  const deleted = await deletePersona(options, people.alice);
  expect(deleted.accountId).toBe(people.alice.accountId);
  await acknowledged(people.alice, 'none');
  expect((await request(people.alice, 'GET', '/v1/libraryEntries')).status).toBe(401);
}, 90000);

test('a late review locator blocks acknowledgement through worker restart and resolves after local disposal', async () => {
  expect((await request(people.bob, 'GET', `/v1/collections/${privateId}`)).status).toBe(200);
  expect((await request(null, 'GET', `/v1/collections/${unlistedId}`)).status).toBe(200);
  const nativeOwner = [routeOf(people.bob.accountId), people.bob.accountId];
  expect(
    (
      await db.admin.query(
        'SELECT session_id FROM library.progress_session WHERE route=$1 AND account_id=$2 AND session_id=$3',
        [...nativeOwner, sessionId],
      )
    ).rows,
  ).toEqual([{ session_id: sessionId }]);
  for (const table of ['progress_head', 'fact_source_head'])
    expect(
      (await db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND account_id=$2 LIMIT 1`, nativeOwner))
        .rows,
    ).toEqual([{ '?column?': 1 }]);
  for (const id of [privateId, unlistedId])
    expect(
      (
        await db.admin.query(
          'SELECT collection_id FROM library.collection WHERE route=$1 AND curator_account_id=$2 AND collection_id=$3',
          [...nativeOwner, id],
        )
      ).rows,
    ).toEqual([{ collection_id: id }]);
  await worker?.close();
  worker = undefined;
  await deletePersona(options, people.bob);
  const late = { accountId: people.bob.accountId, participant: 'library' as const, locator: correctionReviewId };
  await runCommand(db.pool, { partition: partitionOf(routeOf(late.accountId)!), maintenance: true }, async (tx) => {
    await recordLateErasureItem(tx, late);
    return noEffect(null);
  });
  worker = await startErasureWorker(db.url, client);
  // Authority/disclosure must fail at T, independently of asynchronous physical work.
  const denied = await capture(db, async () => {
    await expect(entries.putEntry(oldActor, subjectId, { state: 'completed' }, key())).rejects.toBeInstanceOf(
      GrantDeniedError,
    );
    await expect(entries.listEntries(oldActor)).rejects.toBeInstanceOf(GrantDeniedError);
  });
  expect(denied.capture.statements.length).toBeGreaterThan(0);
  expect((await request(people.bob, 'GET', `/v1/collections/${privateId}`)).status).toBe(401);
  for (const path of [
    `/v1/collections/${privateId}`,
    `/v1/collections/${unlistedId}`,
    `/v1/collections/${unlistedId}/members`,
  ])
    expect((await request(null, 'GET', path)).status).toBe(404);
  const deadline = Date.now() + 45_000;
  for (;;) {
    const progress = (await db.admin.query(
      `SELECT gap, applicable FROM library.erasure_job
       WHERE route=$1 AND account_id=$2 AND checkpoint->>'phase'='verify'`, nativeOwner,
    )).rows[0];
    if (progress?.gap === 'late_item') {
      expect(progress.applicable).toBe(true);
      break;
    }
    if (Date.now() >= deadline) throw new Error(`Library did not reach the native late fence ${worker.output}`);
    await Bun.sleep(25);
  }
  expect(await readErasureStatus(db.pool, late.accountId)).toMatchObject({
    participants: { library: { outcome: 'pending' } }, outstanding: { lateItems: true },
  });
  const owner = [routeOf(people.bob.accountId), people.bob.accountId];
  expect(
    (await db.admin.query('SELECT condition FROM library.geo_subscription WHERE route=$1 AND account_id=$2', owner))
      .rows,
  ).toEqual([]);
  expect(
    (
      await db.admin.query(
        'SELECT review_id FROM library.entry_annotation_review WHERE route=$1 AND account_id=$2 AND review_id=$3',
        [...owner, correctionReviewId],
      )
    ).rows,
  ).toEqual([]);
  expect(
    (
      await db.admin.query(
        'SELECT review_id FROM library.entry_annotation_review_item WHERE route=$1 AND account_id=$2 AND review_id=$3',
        [...owner, correctionReviewId],
      )
    ).rows,
  ).toEqual([]);
  for (const table of ['entry', 'copy', 'follow'])
    expect(
      (await db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND account_id=$2 LIMIT 1`, owner)).rows,
    ).toEqual([]);
  expect(
    (
      await db.admin.query('SELECT session_id FROM library.progress_session WHERE route=$1 AND session_id=$2', [
        owner[0],
        sessionId,
      ])
    ).rows,
  ).toEqual([]);
  for (const table of ['progress_unit', 'progress_change'])
    expect(
      (
        await db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND session_id=$2 LIMIT 1`, [
          owner[0],
          sessionId,
        ])
      ).rows,
    ).toEqual([]);
  for (const table of ['progress_head', 'fact_source_head'])
    expect(
      (await db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND account_id=$2 LIMIT 1`, owner)).rows,
    ).toEqual([]);
  for (const id of [privateId, unlistedId]) {
    expect(
      (
        await db.admin.query(
          'SELECT 1 FROM library.collection WHERE route=$1 AND curator_account_id=$2 AND collection_id=$3',
          [...owner, id],
        )
      ).rows,
    ).toEqual([]);
    for (const table of ['collection_member', 'canonical_source_fact', 'canonical_source_state'])
      expect(
        (
          await db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND collection_id=$2 LIMIT 1`, [
            owner[0],
            id,
          ])
        ).rows,
      ).toEqual([]);
    for (const table of ['collection_metadata_history', 'collection_metadata_history_state'])
      expect(
        (
          await db.admin.query(`SELECT 1 FROM library.${table} WHERE route=$1 AND collection_id=$2 LIMIT 1`, [
            owner[0],
            id,
          ])
        ).rows,
      ).toEqual([]);
  }
  await worker.close();
  worker = undefined;
  await resolveLateErasureItem({ pool: db.pool }, late);
  worker = await startErasureWorker(db.url, client);
  await acknowledged(people.bob, 'erased');
  const receipts = await db.admin.query(
    `SELECT response FROM core.receipt WHERE partition_no=$1 AND principal_kind='account' AND principal_id=$2
      AND command_kind IN ('library.account-facts.purge','library.account-graph.purge') LIMIT 1`,
    [partitionOf(owner[0] as number), people.bob.accountId],
  );
  expect(receipts.rows).toEqual([]);
}, 180000);

test('private Geo settings compare revisions, fence replay and remove saved coordinates', async () => {
  const authContext = { pool: db.pool, deadline: Date.now() + 30_000 };
  const owner = await kernel.testAccess.authenticate(people.staff.bearer, authContext);
  const other = await kernel.testAccess.authenticate(people.orgOwner.bearer, authContext);
  let granted = true;
  const settings = geoSettings(() => granted);
  const createKey = key();
  const active = await settings.create(owner, { condition: radius }, createKey);
  expect(active.value).toEqual({ id: expect.any(String), revision: 1, state: 'active' });
  expect(routeOf(active.value.id)).toBe(routeOf(people.staff.accountId));
  const id = active.value.id;
  const initial = await settings.read(owner, id);
  expect(initial).toMatchObject({ condition: radius, state: 'active', revision: 1, enrolledAt: initial?.updatedAt });
  expect(initial?.enrolledAt).toEqual(expect.any(String));
  expect(await settings.read(other, id)).toBeNull();

  const pauseKey = key();
  const paused = await settings.update(owner, { id, expectedRevision: 1, state: 'paused' }, pauseKey);
  expect(paused.value).toEqual({ id, revision: 2, state: 'paused' });
  expect(await settings.read(owner, id)).toMatchObject({ condition: radius, enrolledAt: null });
  await expect(settings.update(owner, { id, expectedRevision: 1, state: 'active' }, key())).rejects.toMatchObject({
    code: 'conflict',
  });

  granted = false;
  await expect(settings.update(owner, { id, expectedRevision: 1, state: 'paused' }, pauseKey)).rejects.toMatchObject({
    code: 'not_found',
  });
  await expect(settings.list(owner)).rejects.toMatchObject({ code: 'not_found' });
  granted = true;
  const replay = await settings.update(owner, { id, expectedRevision: 1, state: 'paused' }, pauseKey);
  expect(replay.replayed).toBe(true);
  expect(replay.value).toEqual(paused.value);
  const area = { kind: 'area', areaSubjectId: subjectId } as const;
  const resumed = await settings.update(owner, { id, expectedRevision: 2, state: 'active', condition: area }, key());
  expect(resumed.value).toEqual({ id, revision: 3, state: 'active' });
  expect(await settings.list(owner)).toMatchObject([{ id, condition: area, enrolledAt: expect.any(String) }]);
  const same = await settings.update(owner, { id, expectedRevision: 3, condition: area }, key());
  expect(same.value).toEqual(resumed.value);
  const removed = await settings.remove(owner, { id, expectedRevision: 3 }, key());
  expect(removed.value).toEqual({ id, revision: 4, state: 'deleted' });
  expect(await settings.read(owner, id)).toBeNull();
  expect((await settings.create(owner, { condition: radius }, createKey)).value).toEqual(active.value);
  expect(await settings.list(owner)).toEqual([]);
  expect(
    (
      await db.admin.query('SELECT data FROM core.outbox WHERE subject=$1 AND type=$2 ORDER BY position,event_seq', [
        people.staff.accountId,
        GEO_SUBSCRIPTION_CHANGED,
      ])
    ).rows.map(({ data }) => data),
  ).toEqual([
    { subscriptionId: id, revision: 1, state: 'active' },
    { subscriptionId: id, revision: 2, state: 'paused' },
    { subscriptionId: id, revision: 3, state: 'active' },
    { subscriptionId: id, revision: 4, state: 'deleted' },
  ]);
});

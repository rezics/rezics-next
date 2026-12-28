import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapGovernance, PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { actionCatalogue, SESSION_HEADER } from '../../src/http/request.ts';
import type { CollectionView } from '../../src/library/collection-reads.ts';
import { syncSubjectListing } from '../../src/library/listing.ts';
import { observeListingSource } from '../../src/library/listing-source-observer.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { anchorRoute, routeOf } from '../../src/route/route.ts';
import { CREATE_SUBJECT } from '../../src/semantic/subject.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { KERNEL_WORK_MODULES } from '../support/default-work-modules.ts';
import { composeWork } from '../../src/composition/work.ts';
import type { WorkService } from '../../src/work/registry.ts';
import { nativeFixture, cookies, password } from '../access/native-account-bindings-fixture.ts';
import { testKernel, registerTestClient } from '../support/test-kernel.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { capture, checkGrowth, costOf, openGrowthDatabase } from '../support/growth.ts';
import { decodeSession, type SessionComponent } from '../../src/tokens/session.ts';
import { testTokens, testRouteKey } from '../support/test-kernel.ts';
import { collectionSelectedPublicationPlan } from '../../src/library/collection-selected-publication-bounds.ts';
import { createCollectionRulesFixture } from './support/collection-rules-fixture.ts';

const db = await openGrowthDatabase();
let auth: Awaited<ReturnType<typeof nativeFixture>>;
let kernel: ReturnType<typeof testKernel>;
let bearer: string;
let ownerSession: Headers;
let ownerId: string;
type Credentials = { bearer: string; accountId: string };
const publicationPositions = new Map<string, SessionComponent>();
let client: Awaited<ReturnType<typeof createWorkClient>>;
let worker: Awaited<ReturnType<typeof composeWork>>;
const backgroundServices: {
  module: string;
  index: number;
  service: WorkService & { pause?: () => Promise<void> };
}[] = [];

async function refreshBearer() {
  // Native access tokens last five minutes. Issuance belongs to fixture preparation,
  // outside the measured Collection command/publication operation.
  const issued = await auth.request('/token', {}, ownerSession);
  expect(issued.status).toBe(200);
  bearer = ((await issued.json()) as { access_token: string }).access_token;
}

async function pauseBackgroundRelays() {
  // Keep the default workflow registrations and executor live. Quiesce only our
  // unrelated periodic relays so their lag heartbeats cannot race harness VACUUM.
  // semanticWorkModule registers its one-time identity bootstrap first, then
  // startRelays. The bootstrap stays live and completes normally during launch.
  if (backgroundServices.filter(({ module }) => module === 'semantic').length !== 2)
    throw new Error('Semantic startup service registration changed');
  for (const { module, index, service } of backgroundServices) {
    if (module === 'semantic' && index === 0) continue;
    if (!service.pause) throw new Error('Background service does not expose its native pause lifecycle');
    await service.pause();
  }
}

async function call(
  method: string,
  path: string,
  body?: unknown,
  key = randomUUID(),
  credentials: Credentials = { bearer, accountId: ownerId },
) {
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${credentials.bearer}`,
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(key),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const text = await response.text();
  const value = text ? JSON.parse(text) : null;
  expect(response.status, JSON.stringify(value)).toBeGreaterThanOrEqual(200);
  expect(response.status, JSON.stringify(value)).toBeLessThan(300);
  const collectionId =
    value?.collection?.id ?? (method === 'DELETE' ? /^\/v1\/collections\/([^/?]+)\?/.exec(path)?.[1] : undefined);
  if (collectionId) {
    const session = response.headers.get(SESSION_HEADER);
    const position =
      session &&
      decodeSession(testTokens(), `account:${credentials.accountId}`, session)?.find(
        (component) => component.partition === routeOf(collectionId)! >> 4,
      );
    if (position) publicationPositions.set(collectionId, position);
  }
  return value;
}
async function subject(partition?: number) {
  let key = randomUUID();
  // Select native request routing, never insert or relocate a domain fact in a fixture.
  while (
    partition !== undefined &&
    anchorRoute(testRouteKey(), `${ownerId}\n${CREATE_SUBJECT}\n${key}`) >>> 4 !== partition
  )
    key = randomUUID();
  return (
    await call('POST', '/v1/subjects', { type: 'schema:Book', labels: { en: 'Native publication subject' } }, key)
  ).subject.id as string;
}
async function collection(visibility = 'public', credentials?: Credentials) {
  return (
    await call(
      'POST',
      '/v1/collections',
      { title: 'Native publication Collection', visibility },
      randomUUID(),
      credentials,
    )
  ).collection as CollectionView;
}
async function add(collectionId: string, subjectId: string) {
  return (
    await call('POST', `/v1/collections/${collectionId}/members`, { target: { family: 'subject', id: subjectId } })
  ).member.id as string;
}
async function flip(row: CollectionView, visibility: string) {
  return (await call('PATCH', `/v1/collections/${row.id}`, { revision: row.revision, visibility }))
    .collection as CollectionView;
}
async function notification(collectionId: string): Promise<CloudEvent> {
  const position = publicationPositions.get(collectionId)!;
  const row = (
    await db.admin.query(
      "SELECT * FROM core.outbox WHERE partition_no=$1 AND position=$2 AND subject=$3 AND type='com.rezics.library.collection.listing.changed.v1'",
      [position.partition, position.position.toString(), collectionId],
    )
  ).rows[0]!;
  return {
    specversion: '1.0',
    id: row.id,
    source: `urn:rezics:log:${row.partition_no}.${row.epoch}`,
    type: row.type,
    subject: collectionId,
    time: row.recorded_at.toISOString(),
    sequence: String(row.position).padStart(19, '0'),
    datacontenttype: 'application/json',
    data: row.data,
  };
}
async function enqueuePublication(event: CloudEvent) {
  return client.enqueue(
    {
      workflowName: 'effect',
      queueName: 'effects',
      queuePartitionKey: String(routeOf(event.subject!)! >> 4),
      workflowID: randomUUID(),
    },
    'library_collection_listing',
    event,
  );
}
async function publish(event: CloudEvent) {
  await (await enqueuePublication(event)).getResult({ pollingIntervalMs: 10 });
  await client.retrieveWorkflow(event.id).getResult({ pollingIntervalMs: 10 });
}
async function count(subjectId: string, expected: number) {
  const page = await call('GET', `/v1/subjects/${subjectId}/collections?limit=1`);
  expect(page.count).toEqual({ value: expected, exact: true });
  return page;
}

beforeAll(async () => {
  auth = await nativeFixture(db.pool);
  const service = auth.host.service;
  kernel = testKernel({
    pool: db.pool,
    auth: { ...service.verifier, fetch: (url, init) => service.handler(new Request(url, init)) },
    writeRate: createWriteRateLimiter({
      secret: 'native-publication-growth-write-rate-secret',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 60 } } }),
    }),
  });
  const scopes = [...actionCatalogue(kernel).keys()].filter((action) => action !== 'media:complete');
  await registerTestClient(service, { clientId: 'publication', firstParty: true, scopes });
  const owner = await auth.person(`publication_${randomUUID().replaceAll('-', '')}`);
  ownerId = owner.accountId;
  await bootstrapGovernance(db.pool, owner.accountId);
  const signed = await auth.request('/signin', {
    account_id: owner.accountId,
    password,
    client_id: 'publication',
    scope: scopes,
  });
  expect(signed.status).toBe(200);
  ownerSession = cookies(signed);
  await refreshBearer();
  await bootstrapRelease(db.pool, bundledRelease);
  await call('POST', '/v1/platform/exposure/collections:open');
  await call('POST', '/v1/grants', {
    resource: PLATFORM_RESOURCE,
    subject: { kind: 'active_accounts' },
    actions: ['subject:create'],
    valid: '(,)',
  });
  // Real unrelated curators provide native history across source partitions.
  // Their effects retain partitionConcurrency=1 rather than changing queue policy
  // or serializing the entire baseline behind one curator's partition head.
  const baselineOwners: Credentials[] = [];
  const baselinePartitions = new Set<number>();
  while (baselineOwners.length < 8) {
    const person = await auth.person(`baseline_${randomUUID().replaceAll('-', '')}`);
    const partition = routeOf(person.accountId)! >> 4;
    if (baselinePartitions.has(partition)) continue;
    const signed = await auth.request('/signin', {
      account_id: person.accountId,
      password,
      client_id: 'publication',
      scope: scopes,
    });
    expect(signed.status).toBe(200);
    const issued = await auth.request('/token', {}, cookies(signed));
    expect(issued.status).toBe(200);
    baselineOwners.push({
      accountId: person.accountId,
      bearer: ((await issued.json()) as { access_token: string }).access_token,
    });
    baselinePartitions.add(partition);
  }
  // Capture the command module's actual second pool too, without changing its implementation.
  const NativePool = pg.Pool;
  pg.Pool = class extends NativePool {
    constructor(config?: pg.PoolConfig) {
      super(config);
      pg.Pool = NativePool;
      return db.openPool(config);
    }
  };
  try {
    await collection('private');
  } finally {
    pg.Pool = NativePool;
  }
  // Release Auth's workflow SDK before Kernel registration, while its native HTTP
  // service and host-owned pool remain live for session-backed token renewal.
  await auth.host.workflows.close();
  client = await createWorkClient(db.url);
  const modules = KERNEL_WORK_MODULES.map((module) => ({
    name: module.name,
    register(context: Parameters<typeof module.register>[0]) {
      let serviceIndex = 0;
      return module.register({
        ...context,
        addService(start) {
          const index = serviceIndex++;
          context.addService(async () => {
            const service = await start();
            backgroundServices.push({ module: module.name, index, service });
            return service;
          });
        },
      });
    },
  }));
  worker = await composeWork(modules, {
    databaseUrl: db.url,
    pool: db.openPool({ max: 10 }),
    client,
    env: workerTestEnv({ DATABASE_URL: db.url }),
  });
  await worker.launch();
  await pauseBackgroundRelays();
  // Point-lookup plans need a real native baseline at the smallest measured scale.
  // Build both Collection and SDK history through their actual commands/workflows;
  // no fabricated rows, planner switches, harness exceptions or changed bounds.
  // Submit real native history before draining it. Small submission batches bound
  // command concurrency; the existing queues retain their normal worker capacity.
  // Waiting for every batch to finish would repeatedly leave both queues empty.
  const history: { event: CloudEvent; effect: Awaited<ReturnType<typeof enqueuePublication>> }[] = [];
  for (let i = 0; i < 1500; i += 8) {
    if (i % 200 === 0) await refreshBearer();
    await Promise.all(
      Array.from({ length: Math.min(8, 1500 - i) }, async (_, owner) => {
        const c = await collection('public', baselineOwners[owner]);
        const event = await notification(c.id);
        history.push({ event, effect: await enqueuePublication(event) });
      }),
    );
  }
  console.log('Native publication baseline submitted: 1500 Collections');
  // One result waiter avoids flooding the SDK polling pool with 1,500 requests.
  for (const [index, { event, effect }] of history.entries()) {
    await effect.getResult({ pollingIntervalMs: 10 });
    await client.retrieveWorkflow(event.id).getResult({ pollingIntervalMs: 10 });
    if ((index + 1) % 250 === 0) console.log(`Native publication baseline completed: ${index + 1}`);
  }
  await refreshBearer();
}, 600_000);

afterAll(async () => {
  await worker?.shutdown();
  await client?.close();
  await auth?.close();
  await db.close();
});

test('native publication orders released observations across retries, duplicates, visibility cycles and deletion', async () => {
  const s = await subject();
  let c = await collection();
  const first = await add(c.id, s);
  await add(c.id, s);
  const oldPublic = await observeListingSource(db.pool, { collectionId: c.id, subjectId: s });
  // The observer's RR transaction has returned/released before the actual source command.
  c = await flip(c, 'private');
  const oldPrivate = await observeListingSource(db.pool, { collectionId: c.id, subjectId: s });
  await publish(await notification(c.id));
  // A first withdrawal can arrive before the first positive. A delayed observation
  // identifies the pair but carries no authority to republish the earlier contents.
  expect(oldPublic.multiplicity).toBe(2);
  await syncSubjectListing({ pool: db.pool, client }, oldPublic);
  await count(s, 0);
  const firstWithdrawal = await db.admin.query(
    'SELECT multiplicity FROM library.subject_collection_version WHERE route=$1 AND subject_id=$2 AND collection_id=$3',
    [routeOf(s), s, c.id],
  );
  expect(firstWithdrawal.rows).toEqual([]);
  c = await flip(c, 'public');
  await publish(await notification(c.id));
  await syncSubjectListing({ pool: db.pool }, oldPrivate);
  const page = await count(s, 1);
  expect(page.collections).toMatchObject([{ id: c.id, multiplicity: 2 }]);
  const current = await observeListingSource(db.pool, { collectionId: c.id, subjectId: s });
  await call('DELETE', `/v1/collections/${c.id}/members/${first}`);
  await syncSubjectListing({ pool: db.pool }, { collectionId: c.id, subjectId: s });
  expect((await count(s, 1)).collections[0].multiplicity).toBe(1);
  await call('DELETE', `/v1/collections/${c.id}?revision=${c.revision}`);
  const deleted = await notification(c.id);
  await publish(deleted);
  await syncSubjectListing({ pool: db.pool }, oldPublic);
  await syncSubjectListing({ pool: db.pool }, current);
  await publish(deleted);
  await publish({ ...deleted, id: randomUUID() });
  await count(s, 0);
  const version = (
    await db.admin.query(
      'SELECT multiplicity FROM library.subject_collection_version WHERE route=$1 AND subject_id=$2 AND collection_id=$3',
      [routeOf(s), s, c.id],
    )
  ).rows;
  expect(version).toEqual([{ multiplicity: 0 }]);
}, 120_000);

test('a finite native workflow segment continues from its durable Collection locator', async () => {
  const c = await collection();
  const subjects: string[] = [];
  for (let i = 0; i < 201; i++) {
    if (i % 50 === 0) await refreshBearer();
    const s = await subject();
    subjects.push(s);
    await add(c.id, s);
  }
  const event = await notification(c.id);
  await publish(event);
  const steps = await client.listWorkflowSteps(event.id);
  expect(steps?.filter((step) => step.name === 'library.syncCollectionPage')).toHaveLength(2);
  expect(steps?.filter((step) => step.name === 'library.continueCollectionListing')).toHaveLength(1);
  const after = [...subjects].sort()[199]!;
  await client.retrieveWorkflow(`${event.id}:${after}`).getResult({ pollingIntervalMs: 10 });
  await count(subjects[200]!, 1);
  const pairs = await db.admin.query(
    'SELECT subject_id FROM library.subject_collection WHERE collection_route=$1 AND collection_id=$2 ORDER BY route, subject_id',
    [routeOf(c.id), c.id],
  );
  expect(pairs.rows.map((row) => row.subject_id).sort()).toEqual([...subjects].sort());
}, 180_000);

test('a collapsed public-private-public cycle advances ordering without publishing a public change', async () => {
  const s = await subject();
  let c = await collection();
  await add(c.id, s);
  await publish(await notification(c.id));
  const publicState = async () => ({
    listing: (
      await db.admin.query('SELECT * FROM library.subject_listing WHERE route=$1 AND subject_id=$2', [routeOf(s), s])
    ).rows,
    events: (
      await db.admin.query(
        "SELECT * FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.library.subject.listed.v1' ORDER BY position,event_seq",
        [routeOf(s)! >> 4, s],
      )
    ).rows,
  });
  const before = await publicState();
  c = await flip(c, 'private');
  const delayedPrivate = await observeListingSource(db.pool, { collectionId: c.id, subjectId: s });
  c = await flip(c, 'public');
  const current = await observeListingSource(db.pool, { collectionId: c.id, subjectId: s });
  await publish(await notification(c.id));
  expect(await publicState()).toEqual(before);
  expect(
    (
      await db.admin.query(
        'SELECT source_epoch,source_position FROM library.subject_collection_version WHERE route=$1 AND subject_id=$2 AND collection_id=$3',
        [routeOf(s), s, c.id],
      )
    ).rows,
  ).toEqual([{ source_epoch: current.stamp.epoch, source_position: current.stamp.position.toString() }]);
  await syncSubjectListing({ pool: db.pool, client }, delayedPrivate);
  expect(await publicState()).toEqual(before);
  await count(s, 1);
}, 120_000);

for (const axis of ['Collections', 'subjects', 'member history', 'partitions'] as const) {
  test(`native visibility publication rows, blocks and statements ignore unrelated ${axis}`, async () => {
    await pauseBackgroundRelays();
    await refreshBearer();
    const unrelatedSubject = await subject();
    const fixedPartition = routeOf(unrelatedSubject)! >> 4;
    const populatedPartitions = new Set<number>();
    const history = await collection('private');
    const targets: { collection: CollectionView; subjects: string[] }[] = [];
    // Every measured write/effect uses fresh real source truth, with a fixed four-subject page.
    for (let i = 0; i < 30; i++) {
      if (i % 10 === 0) await refreshBearer();
      const c = await collection();
      const subjects = await Promise.all(Array.from({ length: 4 }, () => subject()));
      for (const s of subjects) await add(c.id, s);
      await add(c.id, subjects[0]!);
      await publish(await notification(c.id));
      targets.push({ collection: c, subjects });
    }
    const execute = async (_db: typeof db, _scale: number, repetition: number) => {
      const target = targets[repetition]!;
      const c = await flip(target.collection, 'private');
      const event = await notification(c.id);
      await publish(event);
      // Redelivery uses the actual effect and the workflow's existing durable identity.
      await publish(event);
    };
    const report = await checkGrowth(db, {
      name: `Collection visibility publication / unrelated ${axis}`,
      scales: [1, 4, 16],
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      grow: async (_db, scale, previous) => {
        await refreshBearer();
        for (let i = previous * 8; i < scale * 8; i++) {
          if (i % 32 === 0) await refreshBearer();
          if (axis === 'Collections') {
            const c = await collection('private');
            await add(c.id, unrelatedSubject);
          } else if (axis === 'member history') {
            const m = await add(history.id, unrelatedSubject);
            await call('DELETE', `/v1/collections/${history.id}/members/${m}`);
          } else {
            const partition = axis === 'partitions' ? (fixedPartition + i + 1) % 4096 : fixedPartition;
            const s = await subject(partition);
            expect(routeOf(s)! >> 4).toBe(partition);
            populatedPartitions.add(partition);
            if (axis === 'partitions') {
              const c = await collection('private');
              await add(c.id, s);
            }
          }
        }
        if (axis === 'subjects') expect(populatedPartitions.size).toBe(1);
        if (axis === 'partitions') expect(populatedPartitions.size).toBe(scale * 8);
      },
      operation: execute,
      warmup: execute,
      prepare: refreshBearer,
    });
    for (const sample of report.samples) {
      expect(sample.cost.rows).toBeGreaterThan(0);
      expect(sample.cost.blocks).toBeGreaterThan(0);
      expect(sample.cost.statements).toBeGreaterThan(0);
      for (const relation of Object.keys(sample.cost.relations))
        expect(/library\.(entry|label|progress_session|copy|follow)/.test(relation)).toBe(false);
    }
    console.log(
      JSON.stringify({
        check: report.name,
        samples: report.samples.map(({ scale, cost }) => ({
          scale,
          rows: cost.rows,
          blocks: cost.blocks,
          statements: cost.statements,
        })),
      }),
    );
    // Subject reads retain their fixed page budget and one maintained subject-key count.
    const read = await capture(db, () => count(targets[0]!.subjects[0]!, 0));
    const cost = costOf(read.capture);
    expect(cost.relations['library.subject_listing']?.rows).toBe(1);
    expect(read.capture.statements.filter((sql) => /public_collection_count/.test(sql))).toHaveLength(1);
  }, 180_000);
}

test('native visibility publication grows linearly only with the changed Collection subjects', async () => {
  await pauseBackgroundRelays();
  let targets: { collection: CollectionView; subjects: string[] }[] = [];
  let index = 0;
  const report = await checkGrowth(db, {
    name: 'Collection visibility publication / affected subjects',
    scales: [1, 4, 16],
    bounds: { rows: 'linear', blocks: 'linear', statements: 'linear' },
    grow: async (_db, scale) => {
      await refreshBearer();
      targets = [];
      index = 0;
      for (let i = 0; i < 10; i++) {
        const c = await collection();
        const subjects: string[] = [];
        for (let j = 0; j < scale; j++) {
          const s = await subject();
          subjects.push(s);
          await add(c.id, s);
        }
        await publish(await notification(c.id));
        targets.push({ collection: c, subjects });
      }
    },
    operation: async () => {
      const target = targets[index++]!;
      const c = await flip(target.collection, 'private');
      await publish(await notification(c.id));
    },
    prepare: refreshBearer,
  });
  console.log(
    JSON.stringify({
      check: report.name,
      samples: report.samples.map(({ scale, cost }) => ({
        scale,
        rows: cost.rows,
        blocks: cost.blocks,
        statements: cost.statements,
      })),
    }),
  );
  for (const target of targets.slice(0, index)) for (const s of target.subjects) await count(s, 0);
}, 180_000);

test('selected publication remains bounded as unrelated Collections and member history grow independently', async () => {
  const fixture = await createCollectionRulesFixture();
  try {
    const selectedSubject = await fixture.subject('Fixed selected publication neighbourhood');
    await fixture.entry(selectedSubject);
    const subjectIds = Object.freeze([selectedSubject]);
    const selectedPlan = collectionSelectedPublicationPlan(subjectIds.length);
    expect(selectedPlan.selectionCount).toBe(subjectIds.length);
    expect(selectedPlan.terms.selectedBranches.candidateKeys).toBeGreaterThan(subjectIds.length);

    let bearer = await fixture.credential();
    let serial = 0;
    let target: { id: string; revision: number } | undefined;
    let warmupTarget: { id: string; revision: number } | undefined;
    let historyCollectionId: string | undefined;
    const historySubject = await fixture.subject('Unrelated member-history subject');
    const refresh = async () => {
      bearer = await fixture.credential();
    };
    const prepareTarget = async () => {
      await refresh();
      const created = await fixture.send(
        'POST',
        '/v1/collections',
        {
          membershipKind: 'dynamic',
          title: `Selected publication growth ${++serial}`,
          visibility: 'private',
          rule: { filter: { owner: { presence: true } }, sort: 'id' },
        },
        bearer,
      );
      expect(created.status, await created.clone().text()).toBe(201);
      const collection = (await created.json()).collection as { id: string; revision: number };
      await fixture.prepareSource(collection.id);
      await refresh();
      return collection;
    };
    const publish = async (collection: { id: string; revision: number }) => {
      const response = await fixture.send(
        'POST',
        `/v1/collections/${collection.id}:publishSelected`,
        { revision: collection.revision, subjectIds },
        bearer,
      );
      expect(response.status, await response.clone().text()).toBe(200);
      const result = (await response.json()) as {
        collection: { id: string; revision: number; visibility: string };
        publication: { generation: string; state: 'complete'; itemCount: number };
      };
      expect(result.collection).toMatchObject({ id: collection.id, visibility: 'public' });
      expect(result.publication).toMatchObject({ state: 'complete', itemCount: subjectIds.length });
      return result;
    };

    for (const axis of ['Collections', 'member history'] as const) {
      const report = await checkGrowth(fixture.database, {
        name: `selected Collection publication / unrelated ${axis}`,
        scales: [1, 4, 16],
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        attempts: { commands: 1 },
        repetitions: 3,
        async grow(_database, scale, previous) {
          await refresh();
          if (axis === 'Collections') {
            for (let index = previous; index < scale; index++) {
              if (index > previous && index % 32 === 0) await refresh();
              const unrelated = await fixture.send(
                'POST',
                '/v1/collections',
                { title: `Unrelated selected-publication catalogue ${index}`, visibility: 'private' },
                bearer,
              );
              expect(unrelated.status, await unrelated.clone().text()).toBe(201);
            }
          } else {
            if (!historyCollectionId) {
              const unrelated = await fixture.send(
                'POST',
                '/v1/collections',
                { title: 'Unrelated selected-publication member history', visibility: 'private' },
                bearer,
              );
              expect(unrelated.status, await unrelated.clone().text()).toBe(201);
              historyCollectionId = ((await unrelated.json()).collection as { id: string }).id;
            }
            for (let index = previous; index < scale; index++) {
              if (index > previous && index % 32 === 0) await refresh();
              const added = await fixture.send(
                'POST',
                `/v1/collections/${historyCollectionId}/members`,
                { target: { family: 'subject', id: historySubject } },
                bearer,
              );
              expect(added.status, await added.clone().text()).toBeGreaterThanOrEqual(200);
              expect(added.status).toBeLessThan(300);
              const memberId = ((await added.json()).member as { id: string }).id;
              const removed = await fixture.send(
                'DELETE',
                `/v1/collections/${historyCollectionId}/members/${memberId}`,
                undefined,
                bearer,
              );
              expect(removed.status, await removed.clone().text()).toBeGreaterThanOrEqual(200);
              expect(removed.status).toBeLessThan(300);
            }
          }
          // Source setup is part of seeding; warmup and measurement capture only the selected command.
          warmupTarget = await prepareTarget();
        },
        async warmup() {
          if (!warmupTarget) throw new Error('Selected-publication warmup target was not prepared');
          const prepared = warmupTarget;
          warmupTarget = undefined;
          await publish(prepared);
        },
        async prepare() {
          target = await prepareTarget();
        },
        async operation() {
          if (!target) throw new Error('Selected-publication target was not prepared');
          return publish(target);
        },
        async verify(database, _scale, _repetition, value) {
          const result = value as {
            collection: { id: string };
            publication: { generation: string };
          };
          const members = await database.admin.query<{ subjectId: string }>(
            `SELECT subject_id::text AS "subjectId" FROM library.collection_source_output_member
             WHERE route=$1 AND collection_id=$2 AND generation=$3 ORDER BY subject_id`,
            [routeOf(result.collection.id), result.collection.id, result.publication.generation],
          );
          expect(members.rows.map(({ subjectId: id }) => id)).toEqual([...subjectIds].sort());
        },
      });
      expect(report.samples.map(({ scale }) => scale)).toEqual([1, 4, 16]);
      expect(report.verdicts.rows.outcome).toBe('compatible');
      expect(report.verdicts.blocks.outcome).toBe('compatible');
      expect(report.verdicts.statements.outcome).toBe('compatible');
      for (const sample of report.samples) {
        expect(sample.cost.rows).toBeGreaterThan(0);
        expect(sample.cost.statements).toBeGreaterThan(0);
        expect(sample.attempts?.commands).toBe(1);
        expect(sample.attempts?.repetitions).toHaveLength(3);
      }
      console.log(
        JSON.stringify({
          check: report.name,
          rawSelectionCount: selectedPlan.selectionCount,
          samples: report.samples.map(({ scale, cost, attempts, statementRepetitions }) => ({
            scale,
            foreground: {
              rows: cost.rows,
              blocks: cost.blocks,
              statements: cost.statements,
              relations: cost.relations,
            },
            background: cost.backgroundCosts ?? {},
            callerAttempts: attempts?.repetitions,
            nativeStatements: statementRepetitions,
          })),
        }),
      );
    }
  } finally {
    await fixture.close();
  }
}, 600_000);

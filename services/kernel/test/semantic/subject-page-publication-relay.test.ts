import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import { createPool, withQueryAccounting } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { noEffect, runCommand, type CommandEvent, type CommandTransaction } from '../../src/command/command.ts';
import { projectBatch, type CloudEvent, type Envelope } from '../../src/events/log.ts';
import { registerEffects } from '../../src/events/effects.ts';
import { effectWorkflowId } from '../../src/events/effect-workflow-id.ts';
import { openLocatorWork } from '../../src/access/erasure.ts';
import type { Relay } from '../../src/events/relays.ts';
import type { Access } from '../../src/request/access.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createRelationDestinations } from '../../src/semantic/relation-destinations.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createSemanticLocatorEffect, SEMANTIC_LOCATOR_ADVANCED } from '../../src/semantic/account-erasure.ts';
import {
  applySubjectPageDependencyPage,
  type ReceivedDependency,
} from '../../src/semantic/subject-page-publication-store.ts';
import { readLinkDate } from '../../src/semantic/link-date.ts';
import { LINK_KEYS_CHANGED, SUBJECT_PAGE_WORK_COMMITTED } from '../../src/semantic/events.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { readFences } from '../../src/content/source-fences.ts';
import { fenceKey, sourceTuple } from '../../src/semantic/fences.ts';
import {
  assertGrowthAccessPaths,
  checkGrowth,
  openGrowthDatabase,
  seed,
  type GrowthDatabase,
} from '../support/growth.ts';
import { createRealAccess } from './real-access.ts';
import type { PublicationRunner, PublicationStore, SubjectKey } from './subject-page-local-publication.test.ts';

const accounts = {
  editor: '019a1b2c-3d4e-7f00-8a00-ed170e000193',
  moderator: '019a1b2c-3d4e-7f00-8a00-ed170e000194',
};
// Only type imports from admitted native acceptance. Its tests are never registered here.
let db: GrowthDatabase;
let app: ReturnType<typeof createKernel>;
let access: Access;
let real: Awaited<ReturnType<typeof createRealAccess<typeof accounts>>>;
const routeKey = new Uint8Array(32).fill(93);
const origin = Date.now();
let now = new Date(origin);
const clock = () => now;
const at = (seconds: number) => (now = new Date(origin + seconds * 1000)).toISOString();
const actions = [
  'subject:create',
  'subject:read',
  'subject:batch_write',
  'statement:propose',
  'context:accept',
  'context:adopt',
  'moderation:hide',
  'source_fence:takedown',
];
const restoreAction = 'moderation:takedown';
type Owner = { kind: 'subject' | 'source-fence'; route: number; key: string };
type Time = { effectiveAt: string | null; evidence: 'known' | 'missing' };
type Delta = {
  owner: Owner;
  subject: SubjectKey;
  component: { kind: 'relation'; key: string };
  sourceVersion: string;
  eventId: string;
  present: boolean;
  time: Time;
  outbox: CommandEvent[];
};
type StoreModule = {
  createSubjectPagePublicationStore(input: {
    pool: Pool;
    access: Access;
    clock: () => Date;
    routeKey: Uint8Array;
  }): PublicationStore;
  applySubjectPageDependencyDelta(tx: CommandTransaction, input: Delta): Promise<void>;
};
const dependencyType = 'com.rezics.semantic.subject_page.dependencies_changed.v1';
const repairType = 'com.rezics.semantic.subject_page.repair_requested.v1';
beforeAll(async () => {
  db = await openGrowthDatabase();
  await bootstrapRelease(db.pool, bundledRelease);
  real = await createRealAccess(db.admin, accounts, actions, { clock });
  await db.admin.query("UPDATE access.account SET rate_tier='trusted' WHERE route=$1 AND account_id=$2", [
    routeOf(accounts.editor),
    accounts.editor,
  ]);
  for (const action of actions) await real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', action);
  await real.grant({ route: 0, id: GLOBAL_CONTEXT }, 'moderator', restoreAction);
  app = createKernel({
    pool: db.pool,
    routeKey,
    clock,
    writeRate: real.writeRate,
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(94)]]) },
    access(config) {
      access = real.access(config);
      return access;
    },
  });
}, 60_000);
afterAll(async () => {
  if (db) await db.close();
});
async function post(
  path: string,
  body: unknown,
  status = 200,
  { key = randomUUID(), bearer = real.bearer('editor') }: { key?: string; bearer?: string } = {},
) {
  const send = () =>
    app.handle(
      new Request(`http://kernel.test${path}`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
          'content-type': 'application/json',
          'idempotency-key': `"${key}"`,
        },
        body: JSON.stringify(body),
      }),
    );
  let response = await send();
  let value = (await response.json()) as Record<string, any>;
  for (
    let retry = 0;
    retry < 2 &&
    response.status === 503 &&
    value.code === 'overloaded' &&
    value.retryable === true &&
    value.effect_status === 'not_applied';
    retry++
  ) {
    response = await send();
    value = (await response.json()) as Record<string, any>;
  }
  expect([path, response.status, response.status === status ? null : value]).toEqual([path, status, null]);
  return value;
}
const statement = (property: string, content: string) => ({
  property: { id: property },
  value: { type: 'value', content },
});
async function person() {
  return (await post('/v1/subjects', { type: 'schema:Person', labels: { en: 'Foreign native owner' } }, 201)).subject;
}
async function book(target?: string, labels: Record<string, string> = { en: 'Dependent' }) {
  return (
    await post(
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels,
        statements: {
          'schema:url': [statement('schema:url', 'https://example.test/survivor')],
          ...(target ? { 'schema:author': [statement('schema:author', target)] } : {}),
        },
      },
      201,
    )
  ).subject;
}
async function pair(labels?: Record<string, string>) {
  const owner = await person();
  let subject;
  do {
    subject = await book(owner.id, labels);
  } while (partitionOf(routeOf(subject.id)!) === partitionOf(routeOf(owner.id)!));
  return { owner, subject };
}
async function ports(pool = db.pool, destinations = createRelationDestinations()) {
  // Genuine native commands above precede discovery; a scaffold cannot masquerade as a working Relay.
  const path = '../../src/semantic/subject-page-publication-relay.ts';
  const module = await import(path).catch(() => ({}));
  expect(typeof (module as any).createSubjectPagePublicationRelay, 'native dependency delivery adapter').toBe(
    'function',
  );
  const storePath = '../../src/semantic/subject-page-publication-store.ts';
  const stores = (await import(storePath).catch(() => ({}))) as StoreModule;
  expect(typeof stores.createSubjectPagePublicationStore).toBe('function');
  const runnerPath = '../../src/semantic/subject-page-publication.ts';
  const runners = await import(runnerPath).catch(() => ({}));
  expect(typeof (runners as any).createSubjectPagePublication).toBe('function');
  const input = { pool, access, clock, routeKey };
  const fresh = (): Relay => (module as any).createSubjectPagePublicationRelay({ ...input, destinations });
  const relay = fresh();
  expect(Object.keys(relay).sort()).toEqual(['consumer', 'projectionPage', 'run']);
  expect(relay.consumer).toMatch(/^[a-z][a-z0-9_]{0,62}$/);
  return {
    relay,
    fresh,
    stores,
    runner: (runners as any).createSubjectPagePublication(input) as PublicationRunner,
    store: stores.createSubjectPagePublicationStore(input),
  };
}
async function drainRelay(relay: Relay, partition: number) {
  for (let page = 0; page < 256; page++) {
    const result = await relay.run(partition);
    expect(result.status).toBe('read');
    if (result.status === 'read' && result.envelopes === 0) return;
  }
  throw new Error('Finite native source backlog did not drain');
}
async function drain(runner: PublicationRunner) {
  const cursors = new Set<string>();
  for (let page = 0; page < 16384; page++) {
    const result = await runner.step({ limit: 32 });
    expect(result.processed).toBeGreaterThanOrEqual(0);
    expect(result.processed).toBeLessThanOrEqual(32);
    expect(result.next === null).toBe(result.done);
    if (result.done) return;
    expect(cursors.has(result.next!)).toBe(false);
    cursors.add(result.next!);
  }
  throw new Error('Finite owner fanout and subject repair did not converge');
}
const key = (id: string): SubjectKey => ({ route: routeOf(id)!, id });
async function reverse(owner: Owner, subject: SubjectKey) {
  return (
    await db.admin.query(
      `SELECT * FROM semantic.subject_page_owner_dependency
    WHERE route=$1 AND owner_kind=$2 AND owner_key=$3 AND source_route=$4 AND source_subject_id=$5
    ORDER BY component_key`,
      [owner.route, owner.kind, owner.key, subject.route, subject.id],
    )
  ).rows;
}
async function observed(partition: number) {
  const events: CloudEvent[] = [];
  const consumer = `observe_${randomUUID().replaceAll('-', '')}`;
  for (let page = 0; page < 256; page++) {
    const result = await projectBatch(db.pool, {
      consumer,
      partition,
      async apply(envelopes) {
        events.push(...envelopes.flatMap((e) => e.events));
      },
    });
    expect(result.status).toBe('read');
    if (result.status === 'read' && result.envelopes === 0) return events;
  }
  throw new Error('Observer did not finish real source log');
}
async function checkpoint(relay: Relay, partition: number) {
  return (
    await db.admin.query(
      'SELECT epoch,position::text FROM core.consumer_checkpoint WHERE partition_no=$1 AND consumer=$2',
      [partition, relay.consumer],
    )
  ).rows;
}

// Only checkpoint transport is faulted. Every source read and destination transaction delegates unchanged.
// A size-one pool also makes holding a source checkout across a home change observably impossible.
async function expectLostCheckpoint(run: () => Promise<unknown>) {
  // Observe both direct pool reads and checked-out commands without
  // replacing pg's callback checkout used by pool.query on a single slot.
  const message = 'Injected loss after destination commit before checkpoint CAS';
  let attempts = 0;
  await expect(
    withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _args, dispatch) {
          if (/UPDATE\s+core\.consumer_checkpoint/i.test(sql) && ++attempts === 1)
            return Promise.reject(new Error(message));
          return dispatch();
        },
      },
      run,
    ),
  ).rejects.toThrow(message);
  expect(attempts).toBe(1);
}

async function checkLocatorAdmissionGrowth(
  home: number,
  subjectId: string,
  admit: (client: PoolClient) => Promise<ReadonlySet<string>>,
  closed: ReadonlySet<string>,
) {
  const address = await db.admin.query<{ erasure_key: string }>(
    'SELECT erasure_key FROM semantic.subject WHERE (route,subject_id)=($1,$2)',
    [routeOf(subjectId), subjectId],
  );
  const record_key = address.rows[0]!.erasure_key;
  const relations = [
    'core.outbox',
    'core.history_event_consumer',
    'access.erasure_locator_work',
    'semantic.erasure_delivery',
    'semantic.erasure_locator',
  ];
  const report = await checkGrowth(db, {
    name: 'Semantic locator mixed handoff and replay stay on the admitted source coordinates',
    scales: [256, 1024, 4096],
    warmups: 1,
    repetitions: 1,
    bounds: { statements: 'constant', rows: 'constant', blocks: 'logarithmic' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    async grow(database, scale, from) {
      await seed(
        database,
        {
          name: 'Unrelated locator history at the same source home',
          hotPartition: home,
          hotShare: 1,
          rows({ ordinal }) {
            const position = 1_000_000 + ordinal;
            const workflow_id = 'locator-density-' + ordinal;
            const slot = { partition_no: home, position, event_seq: 0 };
            return {
              'core.outbox': [
                {
                  ...slot,
                  event_count: 1,
                  epoch: 1,
                  id: randomUUID(),
                  type: 'com.rezics.subject.created.v1',
                  data: {},
                },
              ],
              'core.history_event_consumer': [{ ...slot, consumer: 'semantic_erasure_locator', workflow_id }],
              'access.erasure_locator_work': [{ workflow_id, effect: 'semantic_erasure_locator', opened_at: 1 }],
              'semantic.erasure_delivery': [
                { partition_no: home, source_position: position, complete: ordinal % 2 === 0 },
              ],
              'semantic.erasure_locator': [
                {
                  partition_no: home,
                  account_id: randomUUID(),
                  role: 'actor',
                  store: 'subject',
                  record_key,
                  delivery_position: position,
                },
              ],
            };
          },
        },
        { from, to: scale },
        { maintenance: false },
      );
    },
    async operation() {
      const client = await db.pool.connect();
      try {
        await client.query('BEGIN');
        expect(await admit(client)).toEqual(closed);
        expect(await admit(client)).toEqual(closed);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    },
  });
  assertGrowthAccessPaths(report.name, report.samples, relations);
  // The relay uses its default isolation. A separate serializable probe makes
  // history-wide read predicates visible without forcing the measured plan.
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    expect(await admit(client)).toEqual(closed);
    expect(await admit(client)).toEqual(closed);
    const locks = await client.query(
      `SELECT relation::regclass::text FROM pg_locks
        WHERE pid=pg_backend_pid() AND mode='SIReadLock' AND locktype='relation'
          AND relation=ANY($1::regclass[])`,
      [relations],
    );
    expect(locks.rows).toEqual([]);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

async function locatorAdmission() {
  // Each Book also declares a URL and an author. A tenth member must
  // keep the primary event open for ordinary scalar delivery.
  const labels = {
    en: 'Dependent',
    de: 'Abhängig',
    fr: 'Dépendant',
    it: 'Dipendente',
    es: 'Dependiente',
    ja: '依存',
    pt: 'Dependente',
  };
  const { owner, subject } = await pair({ ...labels, ko: '의존' });
  const direct = await pair();
  const continued = await pair(labels);
  const custody = async (id: string) =>
    (
      await db.admin.query(
        `SELECT s.members, coalesce(cardinality(s.initial_sources),0) +
          (SELECT count(*)::int FROM semantic.record_source_set_member m
           WHERE (m.partition_no,m.transaction_id)=(s.partition_no,s.transaction_id)) AS stored,
           cardinality(o.images) AS images, cardinality(o.continuation) AS continuation
         FROM semantic.subject b JOIN semantic.record_source_set s
           ON (s.partition_no,s.transaction_id)=(b.route/16,b.recorded_transaction_id)
         LEFT JOIN semantic.erasure_original o
           ON (o.partition_no,o.transaction_id,o.subject_id)=(s.partition_no,s.transaction_id,b.subject_id)
         WHERE (b.route,b.subject_id)=($1,$2) AND s.sealed`,
        [routeOf(id), id],
      )
    ).rows;
  expect(await custody(subject.id)).toEqual([{ members: 10, stored: 10, images: null, continuation: null }]);
  expect(await custody(direct.subject.id)).toEqual([{ members: 3, stored: 3, images: 12, continuation: null }]);
  expect(await custody(continued.subject.id)).toEqual([{ members: 9, stored: 9, images: 12, continuation: 12 }]);
  const home = partitionOf(routeOf(subject.id)!);
  const ownerHome = partitionOf(routeOf(owner.id)!);
  const locator = createSemanticLocatorEffect(db.pool);
  const consumer = registerEffects([locator], db.pool);
  const p = await ports();
  await drainRelay(p.relay, home);
  const notice = { type: SUBJECT_PAGE_WORK_COMMITTED, data: { partition: home, kind: 'delivery' } };
  await runCommand(db.pool, { maintenance: true, partition: home, clock }, async () => ({
    value: null,
    events: [notice],
  }));
  await runCommand(db.pool, { maintenance: true, partition: home, clock }, async () => ({
    value: null,
    events: [notice, notice],
  }));
  const source = await observed(home);
  const destination = await observed(ownerHome);
  const forward = source.find((e) => e.type === dependencyType && e.subject === subject.id)!;
  const reverse = destination.findLast(
    (e) => e.type === SUBJECT_PAGE_WORK_COMMITTED && (e.data as { kind: string }).kind === 'dependency',
  )!;
  const envelope = (partition: number, all: CloudEvent[], event: CloudEvent) => ({
    partition,
    epoch: Number(event.source.split('.').at(-1)),
    position: BigInt(event.sequence),
    events: all.filter((e) => e.sequence === event.sequence),
  });
  const birth = envelope(home, source, forward);
  const original = async (id: string) => {
    const partition = partitionOf(routeOf(id)!);
    const events = await observed(partition);
    const event = events.find((e) => e.type === dependencyType && e.subject === id)!;
    const input = envelope(partition, events, event);
    return {
      input,
      anchorId: effectWorkflowId(input, 0, locator.name),
      coveredId: effectWorkflowId(input, input.events.indexOf(event), locator.name),
    };
  };
  const { input: covered, anchorId, coveredId } = await original(direct.subject.id);
  const extended = await original(continued.subject.id);
  const done = envelope(ownerHome, destination, reverse);
  const empty = envelope(home, source, source.at(-3)!);
  const mixed = envelope(home, source, source.at(-1)!);
  expect(empty.events.map((e) => e.type)).toEqual([notice.type]);
  expect(mixed.events.map((e) => e.type)).toEqual([notice.type, notice.type]);
  const emptyId = effectWorkflowId(empty, 0, locator.name);
  expect(birth.events[0]!.type).toBe('com.rezics.subject.created.v1');
  const id = (seq: number) => effectWorkflowId(birth, seq, locator.name);
  const sibling = id(birth.events.indexOf(forward));
  const reverseId = effectWorkflowId(done, 0, locator.name);
  const admit = async (client: PoolClient) => {
    let jobs: ReadonlySet<string> = new Set();
    await consumer.admit!(client, [birth, covered, extended.input, done, empty, mixed], (ids) => {
      jobs = ids;
    });
    return jobs;
  };
  const client = await db.pool.connect();
  let closed: ReadonlySet<string>;
  try {
    await client.query('BEGIN');
    const admitted = () => admit(client);
    await client.query('SAVEPOINT before_handoff');
    closed = await admitted();
    expect(closed.has(id(0))).toBe(false);
    expect(closed.has(anchorId)).toBe(true);
    expect(closed.has(coveredId)).toBe(true);
    expect(closed.has(extended.anchorId)).toBe(true);
    expect(closed.has(extended.coveredId)).toBe(true);
    expect(closed.has(sibling)).toBe(true);
    expect(closed.has(reverseId)).toBe(true);
    expect(closed.has(emptyId)).toBe(true);
    expect(closed.has(effectWorkflowId(mixed, 0, locator.name))).toBe(false);
    expect(closed.has(effectWorkflowId(mixed, 1, locator.name))).toBe(false);
    expect(await admitted()).toEqual(closed);
    const receipts = async () =>
      (
        await client.query(
          `SELECT h.workflow_id,h.state,h.coordinate_only,w.state AS barrier
       FROM core.history_event_consumer h LEFT JOIN access.erasure_locator_work w USING(workflow_id)
       WHERE h.workflow_id=ANY($1::text[])`,
          [[id(0), sibling, reverseId, anchorId, coveredId, extended.anchorId, extended.coveredId]],
        )
      ).rows;
    expect(await receipts()).toEqual(
      expect.arrayContaining([
        { workflow_id: id(0), state: 'open', coordinate_only: false, barrier: 'open' },
        { workflow_id: anchorId, state: 'completed', coordinate_only: true, barrier: null },
        { workflow_id: coveredId, state: 'transferred', coordinate_only: false, barrier: null },
        { workflow_id: extended.anchorId, state: 'completed', coordinate_only: true, barrier: null },
        { workflow_id: extended.coveredId, state: 'transferred', coordinate_only: false, barrier: null },
        { workflow_id: sibling, state: 'transferred', coordinate_only: false, barrier: null },
        { workflow_id: reverseId, state: 'completed', coordinate_only: true, barrier: null },
      ]),
    );
    await client.query('ROLLBACK TO before_handoff');
    expect(await receipts()).toEqual([]);
    await openLocatorWork(client, [{ workflow_id: anchorId, effect: locator.name }]);
    expect((await admitted()).has(anchorId)).toBe(false);
    expect(await receipts()).toContainEqual({
      workflow_id: anchorId,
      state: 'open',
      coordinate_only: false,
      barrier: 'open',
    });
    await client.query('ROLLBACK TO before_handoff');
    // The same notice can have a locator, an unfinished cursor or an earlier
    // dispatch. No event kind proves that a projection carries zero roles.
    const moved = await client.query(
      'UPDATE semantic.erasure_locator SET delivery_position=$3 WHERE partition_no=$1 AND delivery_position=$2',
      [home, birth.position, empty.position],
    );
    expect(moved.rowCount).toBeGreaterThan(0);
    expect((await admitted()).has(emptyId)).toBe(false);
    await client.query('ROLLBACK TO before_handoff');
    await client.query(
      'INSERT INTO semantic.erasure_delivery(partition_no,source_position,complete) VALUES ($1,$2,false)',
      [home, empty.position],
    );
    expect((await admitted()).has(emptyId)).toBe(false);
    await client.query('ROLLBACK TO before_handoff');
    await openLocatorWork(client, [{ workflow_id: emptyId, effect: locator.name }]);
    expect((await admitted()).has(emptyId)).toBe(false);
    await client.query('ROLLBACK TO before_handoff');
    await openLocatorWork(client, [{ workflow_id: sibling, effect: locator.name }]);
    await client.query(
      'UPDATE semantic.erasure_delivery SET complete=false WHERE partition_no=$1 AND source_position=$2',
      [ownerHome, done.position],
    );
    const retry = await admitted();
    expect(retry.has(sibling)).toBe(false);
    expect(retry.has(reverseId)).toBe(false);
    expect(await receipts()).toContainEqual({
      workflow_id: sibling,
      state: 'open',
      coordinate_only: false,
      barrier: 'open',
    });
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  await checkLocatorAdmissionGrowth(home, subject.id, admit, closed);
}

test('one owner command covers distinct ordered homes, prior changes and repeated delivery', async () => {
  const personId = (await person()).id;
  const owner: Owner = { kind: 'subject', route: routeOf(personId)!, key: personId };
  const target = partitionOf(owner.route);
  const destinations = createRelationDestinations();
  const { relay } = await ports(db.pool, destinations);
  const receive = relay.projectionPage!.receive!;
  const stage = async () => {
    const batch = new Map<number, Envelope[]>();
    const subjects = new Map<number, SubjectKey>();
    while (batch.size < 4) {
      const subject = key((await book(owner.key)).id);
      const home = partitionOf(subject.route);
      if (home === target || batch.has(home)) continue;
      const events = await observed(home);
      const original = events.find((e) => e.subject === subject.id && e.type === dependencyType)!;
      const envelope = {
        partition: home,
        epoch: Number(original.source.split('.').at(-1)),
        position: BigInt(original.sequence),
        events: events.filter((e) => e.sequence === original.sequence),
      };
      subjects.set(home, subject);
      batch.set(home, [envelope]);
    }
    return { batch, subjects };
  };
  const position = async () =>
    BigInt(
      (await db.admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [target])).rows[0]
        .position,
    );
  const first = await stage();
  const start = await position();
  // Two separate ready grants wait behind an inverse attempt. Its failure
  // must release the destination, never acknowledge either Page grant, and
  // never prevent an unrelated destination from completing.
  const gate = Promise.withResolvers<void>();
  const failed = destinations.run(target, () => gate.promise).catch((error) => error);
  const left = new Map([...first.batch].slice(0, 2));
  const right = new Map([...first.batch].slice(2));
  const delivered = Promise.all([receive(left), receive(right)]);
  const failure = new Error('inverse conflict');
  try {
    await destinations.run((target + 1) % 4096, async () => {
      expect(await position()).toBe(start);
    });
  } finally {
    gate.reject(failure);
  }
  expect(await failed).toBe(failure);
  expect(await delivered).toEqual([new Set(left.keys()), new Set(right.keys())]);
  for (const [home, subject] of first.subjects) {
    const original = first.batch.get(home)![0]!.events.find((e) => e.type === dependencyType)!;
    expect(await reverse(owner, subject)).toMatchObject([{ present: true, event_id: original.id }]);
  }
  expect(await position()).toBe(start + 1n);
  expect(await receive(first.batch)).toEqual(new Set(first.batch.keys()));
  expect(await position()).toBe(start + 1n);
  const late = await stage();
  await post(`/v1/subjects/${personId}:hide`, { reason: 'Prior owner change' });
  await drainRelay(relay, target);
  const before = await position();
  // A paired Link receiver must leave prior changes to the independently
  // authorized Page repair command, even if the earlier fanout has finished.
  const lateInputs = [...late.batch.values()].map(([birth]) => {
    const event = birth!.events.find((e) => e.type === dependencyType)!;
    const { deltas } = event.data as { deltas: ReceivedDependency[] };
    expect(deltas).toHaveLength(1);
    return { ...deltas[0]!, eventId: event.id };
  });
  await runCommand(db.pool, { maintenance: true, partition: target, clock }, async (tx) => {
    const probe = await applySubjectPageDependencyPage(tx, lateInputs, { unchangedOwnersOnly: true });
    expect(probe).toEqual({ installed: 0, outbox: [] });
    return noEffect(null);
  });
  expect(await position()).toBe(before);
  expect(await receive(late.batch)).toEqual(new Set(late.batch.keys()));
  const repairs = (await observed(target)).filter((e) => BigInt(e.sequence) === before + 1n);
  expect(repairs).toHaveLength(4);
  expect(repairs.every((event) => event.type === repairType && event.subject === undefined)).toBe(true);
  expect(new Set(repairs.map((event) => (event.data as { subject: SubjectKey }).subject.id))).toEqual(
    new Set([...late.subjects.values()].map((s) => s.id)),
  );
  expect(await receive(late.batch)).toEqual(new Set(late.batch.keys()));
  expect(await position()).toBe(before + 1n);
}, 60_000);

test('durable Relay delivers dependency and original-time owner changes with restart replay and late membership', async () => {
  at(1);
  const fixture = await pair();
  const subject = key(fixture.subject.id);
  const owner: Owner = { kind: 'subject', route: routeOf(fixture.owner.id)!, key: fixture.owner.id };
  const sourceHome = partitionOf(subject.route);
  const ownerHome = partitionOf(owner.route);
  expect(sourceHome).not.toBe(ownerHome);
  const transport = createPool(db.url);
  transport.options.max = 1;
  try {
    const p = await ports(transport);
    const native = await observed(sourceHome);
    expect(
      native.some((e) => e.type === dependencyType),
      'local hook emits native forward dependency outbox',
    ).toBe(true);
    // Initialize a checkpoint without manufacturing producer data.
    const ownerPosition = async () =>
      BigInt(
        (await db.admin.query('SELECT position::text FROM core.partition WHERE partition_no=$1', [ownerHome])).rows[0]
          .position,
      );
    const opening = await ownerPosition();
    const before = await checkpoint(p.relay, sourceHome);
    await expectLostCheckpoint(() => p.relay.run(sourceHome));
    const installed = await reverse(owner, subject);
    expect(installed.length).toBeGreaterThan(0);
    expect(installed.every((row) => row.route === owner.route && row.present)).toBe(true);
    const afterFailure = await checkpoint(p.relay, sourceHome);
    expect(afterFailure.map((row) => row.position)).toEqual(before.length ? before.map((row) => row.position) : ['0']);
    let restarted = p.fresh();
    expect(restarted).not.toBe(p.relay);
    expect(restarted.consumer).toBe(p.relay.consumer);
    await drainRelay(restarted, sourceHome);
    expect(await reverse(owner, subject)).toEqual(installed);
    expect(BigInt((await checkpoint(restarted, sourceHome))[0]!.position)).toBeGreaterThan(0n);
    // The lost Relay acknowledgement re-drives the same reverse membership. Only the dedicated
    // owner marker can close its empty delivery. The authored Book remains a genuine source.
    const ownerLog = (await observed(ownerHome)).filter((event) => BigInt(event.sequence) > opening);
    const dependencies = ownerLog.filter(
      (event) => event.type === SUBJECT_PAGE_WORK_COMMITTED && (event.data as { kind: string }).kind === 'dependency',
    );
    expect(dependencies.length).toBeGreaterThan(0);
    const beforeReplay = await ownerPosition();
    const locator = createSemanticLocatorEffect(transport);
    expect(locator.types).toContain(SUBJECT_PAGE_WORK_COMMITTED);
    for (const marker of dependencies) {
      const pair = ownerLog.filter((event) => event.sequence === marker.sequence);
      expect(pair.map((event) => event.type)).toEqual([SUBJECT_PAGE_WORK_COMMITTED, SEMANTIC_LOCATOR_ADVANCED]);
      expect(pair[1]!.data).toEqual({ position: marker.sequence });
      const proof = await db.admin.query(
        `SELECT d.complete, d.after_store='' AS initial_store, d.after_key=0 AS initial_key,
                d.after_account='00000000-0000-0000-0000-000000000000' AS initial_account,
                d.after_role='' AS initial_role,
                NOT EXISTS (SELECT FROM semantic.erasure_locator l WHERE l.partition_no=d.partition_no
                             AND l.delivery_position=d.source_position) AS empty
           FROM semantic.erasure_delivery d WHERE partition_no=$1 AND source_position=$2`,
        [ownerHome, marker.sequence],
      );
      expect(proof.rows).toEqual([
        {
          complete: true,
          initial_store: true,
          initial_key: true,
          initial_account: true,
          initial_role: true,
          empty: true,
        },
      ]);
      await locator.run(marker);
      await locator.run(marker);
    }
    expect(await ownerPosition()).toBe(beforeReplay);
    const forward = native.find((event) => event.type === dependencyType && event.subject === subject.id)!;
    const source = await db.admin.query(
      `SELECT EXISTS (SELECT FROM semantic.erasure_delivery d JOIN semantic.erasure_source_commit c
                        ON (c.partition_no,c.transaction_id,c.position,c.epoch)=
                           (d.partition_no,d.original_transaction_id,d.source_position,d.original_epoch)
                       WHERE d.partition_no=$1 AND d.source_position=$2 AND d.complete) AS direct`,
      [sourceHome, forward.sequence],
    );
    expect(source.rows).toEqual([{ direct: true }]);
    await drain(p.runner);
    const removedAt = at(2);
    await post(`/v1/subjects/${owner.key}:hide`, { reason: 'Original owner change' });
    at(3);
    // Owner event consumption must enqueue fanout at the owner, never directly write the subject home.
    await drainRelay(restarted, ownerHome);
    const fanout = (
      await db.admin.query(
        `SELECT * FROM semantic.subject_page_fanout WHERE route=$1 AND owner_kind='subject' AND owner_key=$2`,
        [owner.route, owner.key],
      )
    ).rows;
    expect(fanout.length).toBeGreaterThan(0);
    await drain(p.runner);
    const requests = (await observed(ownerHome)).filter((e) => e.type === repairType);
    expect(requests.length, 'bounded fanout emits durable target handoff').toBeGreaterThan(0);
    // Inject the same crash at the second durable handoff, then recreate the adapter.
    const ownerCheckpoint = await checkpoint(restarted, ownerHome);
    const priorTarget = (
      await db.admin.query('SELECT version FROM semantic.subject_page_repair WHERE route=$1 AND subject_id=$2', [
        subject.route,
        subject.id,
      ])
    ).rows;
    await expectLostCheckpoint(() => restarted.run(ownerHome));
    const target = (
      await db.admin.query(`SELECT * FROM semantic.subject_page_repair WHERE route=$1 AND subject_id=$2`, [
        subject.route,
        subject.id,
      ])
    ).rows;
    expect(target).toHaveLength(1);
    if (priorTarget.length) expect(String(target[0]!.version)).not.toBe(String(priorTarget[0]!.version));
    expect(await checkpoint(restarted, ownerHome)).toEqual(ownerCheckpoint);
    restarted = p.fresh();
    await drainRelay(restarted, ownerHome);
    await drain(p.runner);
    expect((await p.store.readCurrent(subject))?.lastModified).toBe(removedAt);
    expect((await p.store.readCurrent(subject))?.id).toBe(subject.id); // Native URL still qualifies.

    // Delayed delivery of a forward dependency emitted before the owner changed.
    at(4);
    const restorePath = `/v1/subjects/${owner.key}:restore`;
    const restoreBody = { reason: 'New public period' };
    const denied = await post(restorePath, restoreBody, 403, {
      bearer: await real.bearerFor('editor', [restoreAction]),
    });
    expect(denied).toMatchObject({ code: 'forbidden', effect_status: 'not_applied' });
    await post(restorePath, restoreBody, 200, { bearer: await real.bearerFor('moderator', [restoreAction]) });
    let late: SubjectKey;
    do {
      late = key((await book(owner.key)).id);
    } while (partitionOf(late.route) === ownerHome);
    const lateAt = at(5);
    await post(`/v1/subjects/${owner.key}:hide`, { reason: 'Before late membership arrives' });
    await drainRelay(restarted, ownerHome);
    await drain(p.runner); // Owner fanout completes without this membership.
    expect(await reverse(owner, late)).toEqual([]);
    const complete = (
      await db.admin.query(
        `SELECT state FROM semantic.subject_page_fanout WHERE route=$1 AND owner_kind='subject' AND owner_key=$2`,
        [owner.route, owner.key],
      )
    ).rows;
    expect(complete.length).toBeGreaterThan(0);
    expect(await p.runner.step({ limit: 32 }), 'owner fanout is durably idle before late delivery').toEqual({
      processed: 0,
      next: null,
      done: true,
    });
    const priorRequests = (await observed(ownerHome)).filter((e) => e.type === repairType).length;
    await drainRelay(restarted, partitionOf(late.route));
    expect((await reverse(owner, late)).some((row) => row.present)).toBe(true);
    expect((await observed(ownerHome)).filter((e) => e.type === repairType).length).toBeGreaterThan(priorRequests);
    await drainRelay(restarted, ownerHome);
    await drain(p.runner);
    expect((await p.store.readCurrent(late))?.lastModified).toBe(lateAt);
    for (let repeat = 0; repeat < 3; repeat++) {
      await drainRelay(restarted, sourceHome);
      await drainRelay(restarted, ownerHome);
      await drainRelay(restarted, partitionOf(late.route));
      expect(await p.runner.step({ limit: 32 })).toEqual({ processed: 0, next: null, done: true });
      expect((await p.store.readCurrent(late))?.lastModified).toBe(lateAt);
    }
  } finally {
    await transport.end();
  }
}, 240_000);

test('native removal deltas retain tombstones and older real membership cannot resurrect or advance time', async () => {
  at(11);
  const { owner: person, subject: book } = await pair();
  const subject = key(book.id);
  const owner: Owner = { kind: 'subject', route: routeOf(person.id)!, key: person.id };
  const p = await ports();
  await drainRelay(p.relay, partitionOf(subject.route));
  const initial = await reverse(owner, subject);
  expect(initial).toHaveLength(1);
  const membership = initial[0]!;
  const event = (await observed(partitionOf(subject.route))).find((e) => e.id === membership.event_id);
  expect(event?.type).toBe(dependencyType);
  const component = { kind: 'relation' as const, key: book.statements['schema:author'][0].id as string };
  at(12);
  await post(`/v1/subjects/${subject.id}/candidates/${component.key}:hide`, { reason: 'Remove dependency' });
  await drainRelay(p.relay, partitionOf(subject.route));
  const removed = await reverse(owner, subject);
  expect(removed).toHaveLength(1);
  expect(removed[0]!.present).toBe(false);
  expect(BigInt(removed[0]!.source_version)).toBeGreaterThan(BigInt(membership.source_version));
  const stable = await p.store.read(subject);
  const requestCount = (await observed(partitionOf(owner.route))).filter((e) => e.type === repairType).length;
  // Reapply the genuine earlier version via the exact store port used by Relay, without synthetic event truth.
  for (let repeat = 0; repeat < 2; repeat++)
    await runCommand(db.pool, { maintenance: true, partition: partitionOf(owner.route), clock }, async (tx) => {
      const outbox: CommandEvent[] = [];
      await p.stores.applySubjectPageDependencyDelta(tx, {
        owner,
        subject,
        component,
        sourceVersion: String(membership.source_version),
        eventId: event!.id,
        present: true,
        time: { effectiveAt: event!.time, evidence: 'known' },
        outbox,
      });
      expect(outbox).toEqual([]);
      return noEffect(null);
    });
  expect(await reverse(owner, subject)).toEqual(removed);
  expect(await p.store.read(subject)).toEqual(stable);
  expect((await observed(partitionOf(owner.route))).filter((e) => e.type === repairType)).toHaveLength(requestCount);
}, 120_000);

test('Content native original period evidence survives repeated takeDown, readFences and Relay delivery', async () => {
  at(21);
  const subject = await book();
  let externalId: string;
  do {
    externalId = randomUUID();
  } while (partitionOf(tupleRoute(routeKey, 'openlibrary', externalId)) === partitionOf(routeOf(subject.id)!));
  const source = {
    source: 'openlibrary',
    external_id: externalId,
    field_group: 'facts' as const,
    record_revision: '1',
    digest: 'a'.repeat(64),
    converter_revision: '1',
  };
  const batch = await post('/v1/subjects:batchWrite', {
    commands: [
      {
        op: 'propose',
        key: 'foreign',
        subject: subject.id,
        source,
        statement: {
          property: { id: 'schema:datePublished' },
          value: {
            type: 'value',
            content: {
              time: '+2000-00-00T00:00:00Z',
              precision: 9,
              calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
            },
          },
          references: [{ parts: [statement('schema:url', 'https://example.test/import')] }],
        },
      },
    ],
  });
  expect(batch.results[0].status).toBe(201);
  const candidate = batch.results[0].value.candidate;
  await post(`/v1/subjects/${subject.id}/candidates/${candidate}:accept`, {
    context: GLOBAL_CONTEXT,
    expected_head: null,
  });
  await post(`/v1/subjects/${subject.id}:adopt`, {
    context: GLOBAL_CONTEXT,
    property: 'schema:datePublished',
    mode: 'replace',
    selection: [{ candidate, rank: 'normal' }],
    expected_head: null,
  });
  const tuple = sourceTuple(routeKey, source);
  const p = await ports();
  await drainRelay(p.relay, partitionOf(routeOf(subject.id)!));
  const owner: Owner = { kind: 'source-fence', route: tuple.route, key: fenceKey(tuple) };
  expect((await reverse(owner, key(subject.id))).some((row) => row.present)).toBe(true);
  const dateBefore = await readLinkDate(db.pool, subject.id);
  expect(dateBefore.date).not.toBe('1');
  const dateEvents = async () =>
    (await observed(partitionOf(routeOf(subject.id)!))).filter(
      (e) => e.type === LINK_KEYS_CHANGED && e.subject === subject.id && (e.data as any).cause === 'date',
    );
  const beforeDelivery = await dateEvents();
  expect(beforeDelivery).toHaveLength(2);
  const removedAt = at(22);
  const input = { source: source.source, externalId, fieldGroup: 'facts', reason: 'Original period' };
  const receipt = randomUUID();
  await post('/v1/sourceFences:takedown', input, 200, { key: receipt });
  const nativeTime = await db.admin.query<{ taken_down_at: string; matches_command_time: boolean }>(
    `SELECT taken_down_at::text AS taken_down_at,
      taken_down_at = $5::timestamptz AS matches_command_time
     FROM content.source_fences
     WHERE route=$1 AND source=$2 AND external_id=$3 AND field_group=$4`,
    [tuple.route, tuple.source, tuple.external_id, tuple.field_group, removedAt],
  );
  expect(nativeTime.rows).toHaveLength(1);
  expect(nativeTime.rows[0]!.matches_command_time).toBe(true);
  const nativeTakenDownAt = nativeTime.rows[0]!.taken_down_at;
  const fence = (await readFences(db.admin, [tuple]))[0] as any;
  expect(fence.takenDown).toBe(true);
  expect(fence.takenDownAt, 'readFences preserves the native PostgreSQL timestamp representation').toBe(
    nativeTakenDownAt,
  );
  expect(fence.takedownId).toBeString();
  const eventType = 'com.rezics.content.source_fence.taken_down.v1';
  const original = (await observed(partitionOf(tuple.route))).filter(
    (e) => e.type === eventType && (e.data as any).external_id === externalId,
  );
  expect(original.length).toBeGreaterThan(0);
  expect(original[0]!.data).toMatchObject({
    field_group: 'facts',
    takenDownAt: nativeTakenDownAt,
    takedownId: fence.takedownId,
  });
  at(23);
  await post('/v1/sourceFences:takedown', input, 200, { key: receipt });
  await post('/v1/sourceFences:takedown', input);
  expect((await readFences(db.admin, [tuple]))[0]).toMatchObject({
    takenDown: true,
    takenDownAt: nativeTakenDownAt,
    takedownId: fence.takedownId,
  });
  for (const event of (await observed(partitionOf(tuple.route))).filter(
    (e) => e.type === eventType && (e.data as any).external_id === externalId,
  ))
    expect(event.data).toMatchObject({ takenDownAt: nativeTakenDownAt, takedownId: fence.takedownId });
  await drainRelay(p.relay, partitionOf(tuple.route));
  await drain(p.runner);
  await drainRelay(p.fresh(), partitionOf(tuple.route));
  await drain(p.runner);
  expect((await p.store.readCurrent(key(subject.id)))?.lastModified).toBe(removedAt);
  // The foreign source changes neither Subject revision nor local security.
  // Both sort directions must still see the loss exactly once.
  const dateAfter = await readLinkDate(db.pool, subject.id);
  expect(dateAfter).toMatchObject({ date: '1', revision: dateBefore.revision });
  expect(BigInt(dateAfter.version)).toBe(BigInt(dateBefore.version) + 1n);
  const loss = (await dateEvents()).slice(beforeDelivery.length);
  expect(loss.map((e) => e.data)).toEqual(
    ['holder', 'target'].map((direction) => ({
      subject: subject.id,
      direction,
      cause: 'date',
      revision: dateBefore.revision,
      security_revision: 0,
      cursor: [],
    })),
  );
  const otherGroup = (await readFences(db.admin, [{ ...tuple, field_group: 'summary' }]))[0] as any;
  expect(otherGroup.takenDown).toBe(false);
  expect(Object.hasOwn(otherGroup, 'takenDownAt')).toBe(false);
  expect(Object.hasOwn(otherGroup, 'takedownId')).toBe(false);
  // Legal old Content row: takedown happened before the original-period pair was retained.
  const legacyId = randomUUID();
  const legacyRoute = tupleRoute(routeKey, 'openlibrary', legacyId);
  await db.admin.query(
    `INSERT INTO content.source_fences(route,source,external_id,field_group,taken_down,security_revision)
     VALUES ($1,'openlibrary',$2,'facts',true,7)`,
    [legacyRoute, legacyId],
  );
  const old = (
    await readFences(db.admin, [
      { route: legacyRoute, source: 'openlibrary', external_id: legacyId, field_group: 'facts' },
    ])
  )[0] as any;
  expect(old.takenDown).toBe(true);
  expect(old.securityRevision).toBe('7');
  expect(Object.hasOwn(old, 'takenDownAt')).toBe(false);
  expect(Object.hasOwn(old, 'takedownId')).toBe(false);
}, 240_000);

// Keep the unrelated receipt history isolated from the Relay journeys above.
test(
  'locator admission transfers only undispatched companions to a durable birth and honors an inline terminal receipt',
  locatorAdmission,
  120_000,
);

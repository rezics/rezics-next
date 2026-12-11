import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { bindReceiptKeys, receiptKeysFor } from '../../src/command/receipt-key.ts';
import { observeSql } from '../content/support/sql-observer.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { projectBatch, type CloudEvent } from '../../src/events/log.ts';
import { initializeRealmDiscoveryDependencies } from '../../src/community/realm-discovery-dependencies.ts';
import {
  publishRealmDiscoveryTupleWitness,
  readRealmDiscoveryTupleWitnesses,
  registerRealmDiscoveryTupleProducer,
  repairRealmDiscoveryTupleWitness,
} from '../../src/community/realm-discovery-source-fences.ts';
import {
  drainRealmDiscoveryFrontier,
  openRealmDiscoveryFrontier,
  readRealmDiscoveryFrontier,
} from '../../src/community/realm-discovery-frontier.ts';
import {
  createRealmDiscoveryEffect,
  readRealmDiscoverySummaries,
  realmDiscoverySource,
} from '../../src/community/realm-discovery.ts';
import {
  REALM_DISCOVERY_INVALIDATED,
  type RealmDiscoveryInvalidation,
} from '../../src/community/realm-discovery-events.ts';
import { takedownSourceFence } from '../../src/content/source-fence-command.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { productionActions } from '../support/production-actions.ts';
import {
  contentGovernanceCredential,
  createContentSystemWithOrdinaryScopes,
  type ContentSystem,
} from '../content/support/system.ts';

let system: ContentSystem;
beforeAll(async () => {
  system = await createContentSystemWithOrdinaryScopes(
    { databaseUrl: process.env.DATABASE_URL! },
    [...productionActions().keys()].filter((action) => action !== 'media:complete'),
  );
  await bootstrapRelease(system.database.pool, bundledRelease);
  system.database.pool.options.max = 1;
}, 120_000);
afterAll(async () => {
  await system?.close();
});

async function call(method: string, path: string, body?: unknown, head?: string, bearer = system.actors.author.bearer) {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        'content-type': 'application/json',
        ...(head ? { 'if-match': JSON.stringify(head) } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  const value = (await response.json()) as any;
  expect(response.status, JSON.stringify(value)).toBeLessThan(300);
  return value;
}

async function events(partition: number, consumer = `realm_dependency_${crypto.randomUUID().replaceAll('-', '')}`) {
  const found: CloudEvent[] = [];
  for (;;) {
    const result = await projectBatch(system.database.pool, {
      partition,
      consumer,
      async apply(envelopes) {
        found.push(...envelopes.flatMap((e) => e.events));
      },
    });
    if (result.status !== 'read') throw new Error(JSON.stringify(result));
    if (!result.envelopes) return found;
  }
}

// Fail the actual native acknowledgement transaction after a foreign Realm wake
// committed, without modifying the shared pool or retaining a checkout.
function crashBeforeAcknowledgement(pool: Pool): Pool {
  const proxy = new Proxy(pool, {
    get(target, property) {
      if (property === 'connect')
        return async () => {
          const client = await target.connect();
          return new Proxy(client, {
            get(connection, name) {
              if (name === 'query')
                return (...args: any[]) => {
                  const statement = typeof args[0] === 'string' ? args[0] : args[0]?.text;
                  if (typeof statement === 'string' && statement.includes('SET cursor=$4,examined='))
                    throw new Error('simulated frontier acknowledgement crash');
                  return Reflect.apply(connection.query, connection, args);
                };
              const value = Reflect.get(connection, name);
              return typeof value === 'function' ? value.bind(connection) : value;
            },
          });
        };
      const value = Reflect.get(target, property);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  bindReceiptKeys(proxy, receiptKeysFor(pool));
  return proxy;
}

test('a complete empty tuple witness is explicit; imported tuple fences retire its current Realm witness', async () => {
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Tuple witness Space',
    visibility: 'public',
    contextId: GLOBAL_CONTEXT,
  });
  const home = partitionOf(routeOf(realm.realmId)!);
  while (await initializeRealmDiscoveryDependencies(system.database.pool, home, 1)) {
    /* Finish the captured native installation cut before asserting global readiness. */
  }
  const origin = (position: string) => ({
    partition: home,
    epoch: 1,
    position,
    eventId: Bun.randomUUIDv7(),
    type: 'com.rezics.search.source-tuple.changed.v1',
    resourceId: realm.realmId,
  });
  const source = realmDiscoverySource({
    clock: () => new Date(),
    pool: system.database.pool,
    access: system.access,
    deadlineNow: () => Date.now(),
  });
  await registerRealmDiscoveryTupleProducer(system.database.pool, {
    generation: 'space-source-test-generation',
    cut: 'space-source-test-cut',
    complete: true,
  });
  const empty = await publishRealmDiscoveryTupleWitness(system.database.pool, {
    realmId: realm.realmId,
    realmRevision: realm.headRevisionId,
    producerGeneration: 'space-source-test-generation',
    producerEpoch: '1',
    sourcePosition: '1',
    tuples: [],
    origin: origin('1'),
  });
  expect(empty.state).toBe('ready');
  expect(empty.tuples).toEqual([]);
  expect(await source.dependencies()).toMatchObject({
    state: 'ready',
    generation: expect.any(String),
    cut: expect.any(String),
    capabilities: { 'source-fence': 'connected' },
  });
  expect((await source.tupleWitnesses(home, [realm.realmId])).get(realm.realmId)).toMatchObject({
    state: 'ready',
    complete: true,
    tuples: [],
  });

  const tuple = {
    route: tupleRoute(system.routeKey, 'example', 'tuple-witness-source'),
    source: 'example',
    external_id: 'tuple-witness-source',
    field_group: 'cover' as const,
  };
  const changed = await publishRealmDiscoveryTupleWitness(system.database.pool, {
    realmId: realm.realmId,
    realmRevision: realm.headRevisionId,
    producerGeneration: 'space-source-test-generation',
    producerEpoch: '1',
    sourcePosition: '2',
    tuples: [tuple],
    origin: origin('2'),
  });
  expect(changed.state).toBe('preparing');
  await expect(
    publishRealmDiscoveryTupleWitness(system.database.pool, {
      realmId: realm.realmId,
      realmRevision: realm.headRevisionId,
      producerGeneration: 'space-source-test-generation',
      producerEpoch: '1',
      sourcePosition: '3',
      tuples: [],
      origin: origin('3'),
    }),
  ).rejects.toThrow('Realm tuple witness repair is pending');
  while (await repairRealmDiscoveryTupleWitness(system.database.pool, home, realm.realmId, 1)) {
    /* Resume exact tuple-home work in bounded pages. */
  }
  expect(
    (await readRealmDiscoveryTupleWitnesses(system.database.pool, [realm.realmId])).get(realm.realmId),
  ).toMatchObject({
    state: 'ready',
    complete: true,
    tuples: [tuple],
    native: {
      partition: home,
      epoch: expect.any(Number),
      position: expect.stringMatching(/^\d+$/),
      generation: expect.any(String),
      cut: expect.stringMatching(/^\d+$/),
    },
  });
  for (const table of ['realm_discovery_tuple_reference', 'realm_discovery_tuple_expected']) {
    const removed = await system.database.pool.query(
      `DELETE FROM community.${table} WHERE route=$1 AND realm_id=$2 RETURNING *`,
      [routeOf(realm.realmId), realm.realmId],
    );
    try {
      expect((await source.tupleWitnesses(home, [realm.realmId])).get(realm.realmId)).toMatchObject({
        state: 'unavailable',
        tuples: [],
      });
    } finally {
      await system.database.pool.query(
        `INSERT INTO community.${table} SELECT * FROM jsonb_populate_record(NULL::community.${table},$1::jsonb)`,
        [JSON.stringify(removed.rows[0])],
      );
    }
  }
  const observer = observeSql(system.database.pool);
  const mutation = new Pool({ ...system.database.pool.options, max: 1 });
  let nativeEpoch: number | undefined;
  try {
    const current = (await source.tupleWitnesses(home, [realm.realmId])).get(realm.realmId)!;
    nativeEpoch = current.native!.epoch;
    const statement = observer.records.find(({ statement }) =>
      statement.includes('AS current_realm_revision'),
    )!.statement;
    const barrier = observer.hold({ statement }, 'after');
    const pending = source.tupleWitnesses(home, [realm.realmId]);
    try {
      await barrier.entered;
      await mutation.query("UPDATE core.partition SET epoch=epoch+1,write_state='fenced' WHERE partition_no=$1", [
        home,
      ]);
    } finally {
      barrier.release();
    }
    await expect(pending).rejects.toThrow('Realm tuple owner is unavailable');
  } finally {
    if (nativeEpoch !== undefined)
      await mutation.query("UPDATE core.partition SET epoch=$2,write_state='active' WHERE partition_no=$1", [
        home,
        nativeEpoch,
      ]);
    await mutation.end();
    await observer.close();
  }
  await expect(
    publishRealmDiscoveryTupleWitness(system.database.pool, {
      realmId: realm.realmId,
      realmRevision: realm.headRevisionId,
      producerGeneration: 'space-source-test-generation',
      producerEpoch: '0',
      sourcePosition: '9',
      tuples: [tuple],
      origin: origin('9'),
    }),
  ).rejects.toThrow('Stale Realm tuple producer position');
  await expect(
    publishRealmDiscoveryTupleWitness(system.database.pool, {
      realmId: realm.realmId,
      realmRevision: realm.headRevisionId,
      producerGeneration: 'space-source-test-generation',
      producerEpoch: '1',
      sourcePosition: '0',
      tuples: [tuple],
      origin: origin('4'),
    }),
  ).rejects.toThrow('Stale Realm tuple producer position');

  const governance = await contentGovernanceCredential(system);
  await takedownSourceFence(
    { pool: system.database.pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() },
    governance.actor,
    {
      source: tuple.source,
      external_id: tuple.external_id,
      field_group: tuple.field_group,
      reason: 'Private evidence',
    },
    { idempotencyKey: crypto.randomUUID(), requestId: crypto.randomUUID(), deadline: Date.now() + 30_000 },
  );
  const tupleHome = partitionOf(tuple.route);
  const fence = (await events(tupleHome)).find(
    (event) => event.type === 'com.rezics.content.source_fence.taken_down.v1',
  )!;
  await createRealmDiscoveryEffect(system.database.pool).run(fence);
  const invalidation = (await events(tupleHome)).find(
    (event) =>
      event.type === REALM_DISCOVERY_INVALIDATED &&
      (event.data as RealmDiscoveryInvalidation).origin.eventId === fence.id,
  )!;
  const frontier = (await openRealmDiscoveryFrontier(system.database.pool, invalidation))!;
  expect(await drainRealmDiscoveryFrontier(system.database.pool, frontier, 1)).toBe('draining');
  expect(await drainRealmDiscoveryFrontier(system.database.pool, frontier, 1)).toBe('settled');
  expect(
    (await events(home)).some((event) => event.type === REALM_DISCOVERY_INVALIDATED && event.subject === realm.realmId),
  ).toBe(true);
  expect(
    (await readRealmDiscoveryTupleWitnesses(system.database.pool, [realm.realmId])).get(realm.realmId),
  ).toMatchObject({
    state: 'unavailable',
    tuples: [],
  });
}, 120_000);

test('shared native Context changes drain sparse retained identities, survive restart and converge with live edits and removal', async () => {
  const pool = system.database.pool;
  const governance = await contentGovernanceCredential(system);
  await call(
    'POST',
    '/v1/grants',
    {
      resource: PLATFORM_RESOURCE,
      subject: { kind: 'account', id: system.actors.author.actor.accountId },
      actions: ['context:create'],
      valid: '(,)',
    },
    undefined,
    governance.bearer,
  );
  const { context } = await call('POST', '/v1/contexts', { labels: { en: 'Shared native discovery context' } });
  const owners: any[] = [];
  for (let i = 0; i < 3; i++) {
    const { realm } = await call('POST', '/v1/realms', {
      title: `Realm ${i}`,
      contextId: context.id,
      visibility: i ? 'public' : 'protected',
    });
    owners.push(realm);
  }
  await call('DELETE', `/v1/contexts/${context.id}`);
  const partition = partitionOf(routeOf(context.id)!);
  const native = (await events(partition)).find(
    (e) => e.type === 'com.rezics.semantic.record.deleted.v1' && e.subject === context.id,
  )!;
  expect(native).toBeDefined();
  const relay = createRealmDiscoveryEffect(pool);
  await relay.run(native);
  const scope = (await events(partition)).find(
    (e) =>
      e.type === REALM_DISCOVERY_INVALIDATED && (e.data as RealmDiscoveryInvalidation).origin.eventId === native.id,
  )!;
  const key = (await openRealmDiscoveryFrontier(pool, scope))!;
  const first = owners[0];
  const home = partitionOf(routeOf(first.realmId)!);
  await pool.query(
    `UPDATE community.realm_discovery_dependency_install
    SET complete=false,cursor_route=$2,cursor_id='00000000-0000-0000-0000-000000000000',
      cut_route=$3,cut_id=$4 WHERE partition_no=$1`,
    [home, home * 16, routeOf(first.realmId), first.realmId],
  );
  expect(await drainRealmDiscoveryFrontier(pool, key, 1)).toBe('preparing');
  const source = realmDiscoverySource({
    clock: () => new Date(),
    pool,
    access: system.access,
    deadlineNow: () => Date.now(),
  });
  expect((await source.dependencies()).state).toBe('preparing');
  while (await initializeRealmDiscoveryDependencies(pool, home, 1)) {
    /* raw bounded installation pages */
  }
  expect(await source.dependencies()).toMatchObject({
    state: 'preparing',
    capabilities: { 'source-fence': 'preparing' },
  });
  const hydrate = (ids: string[]) =>
    readRealmDiscoverySummaries(
      { clock: () => new Date(), pool, access: system.access, deadlineNow: () => Date.now() },
      ids,
      {
        deadline: Date.now() + 30_000,
      },
    );
  // The Context change invalidates its dependency frontier. Realm read authority still owns discovery.
  const stillPublic = await hydrate(owners.map((owner) => owner.realmId));
  expect([...stillPublic.keys()].sort()).toEqual([owners[1].realmId, owners[2].realmId].sort());
  await expect(drainRealmDiscoveryFrontier(crashBeforeAcknowledgement(pool), key, 1)).rejects.toThrow(
    'simulated frontier acknowledgement crash',
  );
  // A fresh invocation has no in-memory page state; the committed wake is reused.
  expect(
    await drainRealmDiscoveryFrontier(pool, (await openRealmDiscoveryFrontier(pool, scope)) as typeof key, 1),
  ).toBe('draining');
  await call('POST', `/v1/contexts/${context.id}:restore`, {});
  const last = owners[2];
  // Move a dependency across the captured cut. Both actual Realm changes retain
  // native direct wakes; an old scope cannot replace their current truth.
  const changed = await call('PATCH', `/v1/realms/${last.realmId}`, { contextId: GLOBAL_CONTEXT }, last.headRevisionId);
  await call('PATCH', `/v1/realms/${last.realmId}`, { contextId: context.id }, changed.realm.headRevisionId);
  const { container } = await call('GET', `/v1/realms/${last.realmId}/lifecycle`);
  await call(
    'POST',
    `/v1/realms/${last.realmId}/removal`,
    { expectedVersion: container.version, reason: 'Owner removal' },
    container.headRevisionId,
  );
  for (let pages = 0; pages < 4; pages++) {
    if ((await drainRealmDiscoveryFrontier(pool, key, 1)) === 'settled') break;
  }
  const progress = (await readRealmDiscoveryFrontier(pool, key))!;
  expect(progress.state).toBe('settled');
  expect(progress.cursor).toBe(progress.cut!);
  expect(BigInt(progress.examined)).toBe(2n);
  await relay.run(native); // reordered old removal, after current restoration
  expect(await drainRealmDiscoveryFrontier(pool, key, 1)).toBe('settled');
  for (const o of owners) {
    const nativeChanges = (await events(partitionOf(routeOf(o.realmId)!))).filter(
      (e) => relay.types.includes(e.type) && e.subject === o.realmId,
    );
    for (const event of nativeChanges.toReversed()) await relay.run(event);
  }
  const wakes = (
    await Promise.all([...new Set(owners.map((o) => partitionOf(routeOf(o.realmId)!)))].map((p) => events(p)))
  )
    .flat()
    .filter(
      (e) =>
        e.type === REALM_DISCOVERY_INVALIDATED &&
        (e.data as RealmDiscoveryInvalidation).origin.eventId === native.id &&
        (e.data as RealmDiscoveryInvalidation).target.kind === 'realm',
    );
  expect(wakes).toHaveLength(2);
  expect(new Set(wakes.map((e) => e.subject)).size).toBe(2);
  for (const wake of wakes)
    expect((wake.data as RealmDiscoveryInvalidation).origin).toEqual((scope.data as RealmDiscoveryInvalidation).origin);
  const current = await hydrate(owners.map((o) => o.realmId));
  expect([...current.keys()]).toEqual([owners[1].realmId]);
}, 120_000);

test('native exposure wakes include direct Realms; tuple fences wait for complete source witnesses', async () => {
  const governance = await contentGovernanceCredential(system);
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Direct Realm exposure dependency',
    visibility: 'public',
    contextId: GLOBAL_CONTEXT,
  });
  await call('POST', '/v1/platform/exposure/search:open', {}, undefined, governance.bearer);
  await call('POST', '/v1/platform/exposure/search:close', {}, undefined, governance.bearer);
  const exposure = (await events(0)).find(
    (e) => e.type === 'com.rezics.access.exposure.closed.v1' && (e.data as { group: string }).group === 'search',
  )!;
  expect(exposure).toBeDefined();
  const relay = createRealmDiscoveryEffect(system.database.pool);
  await relay.run(exposure);
  const exposureScope = (await events(0)).find(
    (e) =>
      e.type === REALM_DISCOVERY_INVALIDATED && (e.data as RealmDiscoveryInvalidation).origin.eventId === exposure.id,
  )!;
  const exposureKey = (await openRealmDiscoveryFrontier(system.database.pool, exposureScope))!;
  expect(await drainRealmDiscoveryFrontier(system.database.pool, exposureKey)).toBe('settled');
  const direct = (await events(partitionOf(routeOf(realm.realmId)!))).find(
    (e) =>
      e.type === REALM_DISCOVERY_INVALIDATED &&
      e.subject === realm.realmId &&
      (e.data as RealmDiscoveryInvalidation).origin.eventId === exposure.id,
  )!;
  expect((direct.data as RealmDiscoveryInvalidation).target).toEqual({ kind: 'realm', id: realm.realmId });
  const tuple = { source: 'example', external_id: 'space-dependency-unavailable', field_group: 'cover' as const };
  await takedownSourceFence(
    { pool: system.database.pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() },
    governance.actor,
    { ...tuple, reason: 'Private evidence' },
    { idempotencyKey: crypto.randomUUID(), requestId: crypto.randomUUID(), deadline: Date.now() + 30_000 },
  );
  const partition = partitionOf(tupleRoute(system.routeKey, tuple.source, tuple.external_id));
  const native = (await events(partition)).find((e) => e.type === 'com.rezics.content.source_fence.taken_down.v1')!;
  await createRealmDiscoveryEffect(system.database.pool).run(native);
  const scope = (await events(partition)).find(
    (e) =>
      e.type === REALM_DISCOVERY_INVALIDATED && (e.data as RealmDiscoveryInvalidation).origin.eventId === native.id,
  )!;
  const key = (await openRealmDiscoveryFrontier(system.database.pool, scope))!;
  expect(await drainRealmDiscoveryFrontier(system.database.pool, key)).toBe('preparing');
  expect(await drainRealmDiscoveryFrontier(system.database.pool, key)).toBe('preparing');
}, 120_000);

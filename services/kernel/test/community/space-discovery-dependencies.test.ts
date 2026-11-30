import { afterAll, beforeAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { observeSql } from '../content/support/sql-observer.ts';
import { setNativePartitionEpochForFixture } from '../semantic/support/public-filter-source.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { projectBatch, type CloudEvent } from '../../src/events/log.ts';
import {
  initializeSpaceDiscoveryDependencies,
  spaceDiscoveryDependencyReadiness,
} from '../../src/community/space-discovery-dependencies.ts';
import {
  publishSpaceDiscoveryTupleWitness,
  readSpaceDiscoveryTupleWitnesses,
  registerSpaceDiscoveryTupleProducer,
  repairSpaceDiscoveryTupleWitness,
} from '../../src/community/space-discovery-source-fences.ts';
import {
  drainSpaceDiscoveryFrontier,
  openSpaceDiscoveryFrontier,
  readSpaceDiscoveryFrontier,
} from '../../src/community/space-discovery-frontier.ts';
import {
  createSpaceDiscoveryEffect,
  readSpaceDiscoverySummaries,
  spaceDiscoverySource,
} from '../../src/community/space-discovery.ts';
import {
  SPACE_DISCOVERY_INVALIDATED,
  type SpaceDiscoveryInvalidation,
} from '../../src/community/space-discovery-events.ts';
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

async function events(partition: number) {
  const consumer = 'space_events_' + crypto.randomUUID().replaceAll('-', '');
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

// Fail the actual native acknowledgement transaction after a foreign Space wake
// committed, without modifying the shared pool or retaining a checkout.
function crashBeforeAcknowledgement(pool: Pool): Pool {
  return new Proxy(pool, {
    get(target, property) {
      if (property === 'connect')
        return async () => {
          const client = await target.connect();
          return new Proxy(client, {
            get(connection, name) {
              if (name === 'query')
                return (...args: any[]) => {
                  const text = typeof args[0] === 'string' ? args[0] : args[0]?.text;
                  if (text?.includes('SET cursor=$4,examined='))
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
}

test('a complete empty tuple witness is explicit; imported tuple fences retire its current Space witness', async () => {
  const { space } = await call('POST', '/v1/spaces', { title: 'Tuple witness Space' });
  const home = partitionOf(routeOf(space.spaceId)!);
  while (await initializeSpaceDiscoveryDependencies(system.database.pool, home, 1)) {
    /* Finish the captured native installation cut before asserting global readiness. */
  }
  const origin = (position: string) => ({
    partition: home,
    epoch: 1,
    position,
    eventId: Bun.randomUUIDv7(),
    type: 'com.rezics.search.source-tuple.changed.v1',
    resourceId: space.spaceId,
  });
  const source = spaceDiscoverySource({
    clock: () => new Date(),
    pool: system.database.pool,
    access: system.access,
    deadlineNow: () => Date.now(),
  });
  await registerSpaceDiscoveryTupleProducer(system.database.pool, {
    generation: 'space-source-test-generation',
    cut: 'space-source-test-cut',
    complete: true,
  });
  const empty = await publishSpaceDiscoveryTupleWitness(system.database.pool, {
    spaceId: space.spaceId,
    spaceRevision: space.headRevisionId,
    realmId: null,
    realmRevision: null,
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
  expect((await source.tupleWitnesses(home, [space.spaceId])).get(space.spaceId)).toMatchObject({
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
  const changed = await publishSpaceDiscoveryTupleWitness(system.database.pool, {
    spaceId: space.spaceId,
    spaceRevision: space.headRevisionId,
    realmId: null,
    realmRevision: null,
    producerGeneration: 'space-source-test-generation',
    producerEpoch: '1',
    sourcePosition: '2',
    tuples: [tuple],
    origin: origin('2'),
  });
  expect(changed.state).toBe('preparing');
  await expect(
    publishSpaceDiscoveryTupleWitness(system.database.pool, {
      spaceId: space.spaceId,
      spaceRevision: space.headRevisionId,
      realmId: null,
      realmRevision: null,
      producerGeneration: 'space-source-test-generation',
      producerEpoch: '1',
      sourcePosition: '3',
      tuples: [],
      origin: origin('3'),
    }),
  ).rejects.toThrow('Space tuple witness repair is pending');
  while (await repairSpaceDiscoveryTupleWitness(system.database.pool, home, space.spaceId, 1)) {
    /* Resume exact tuple-home work in bounded pages. */
  }
  expect(
    (await readSpaceDiscoveryTupleWitnesses(system.database.pool, [space.spaceId])).get(space.spaceId),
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
  for (const table of ['space_discovery_tuple_reference', 'space_discovery_tuple_expected']) {
    const removed = await system.database.pool.query(
      `DELETE FROM community.${table} WHERE route=$1 AND space_id=$2 RETURNING *`,
      [routeOf(space.spaceId), space.spaceId],
    );
    try {
      expect((await source.tupleWitnesses(home, [space.spaceId])).get(space.spaceId)).toMatchObject({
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
    const current = (await source.tupleWitnesses(home, [space.spaceId])).get(space.spaceId)!;
    nativeEpoch = current.native!.epoch;
    const statement = observer.records.find(({ statement }) =>
      statement.includes('AS current_space_revision'),
    )!.statement;
    const barrier = observer.hold({ statement }, 'after');
    const pending = source.tupleWitnesses(home, [space.spaceId]);
    try {
      await barrier.entered;
      await setNativePartitionEpochForFixture({ admin: mutation }, home, nativeEpoch + 1);
    } finally {
      barrier.release();
    }
    const changed = (await pending).get(space.spaceId)!;
    expect(changed).toMatchObject({ state: 'unavailable', tuples: [] });
    expect(changed).not.toHaveProperty('complete');
  } finally {
    if (nativeEpoch !== undefined) await setNativePartitionEpochForFixture({ admin: mutation }, home, nativeEpoch);
    await mutation.end();
    await observer.close();
  }
  await expect(
    publishSpaceDiscoveryTupleWitness(system.database.pool, {
      spaceId: space.spaceId,
      spaceRevision: space.headRevisionId,
      realmId: null,
      realmRevision: null,
      producerGeneration: 'space-source-test-generation',
      producerEpoch: '0',
      sourcePosition: '9',
      tuples: [tuple],
      origin: origin('9'),
    }),
  ).rejects.toThrow('Stale Space tuple producer position');
  await expect(
    publishSpaceDiscoveryTupleWitness(system.database.pool, {
      spaceId: space.spaceId,
      spaceRevision: space.headRevisionId,
      realmId: null,
      realmRevision: null,
      producerGeneration: 'space-source-test-generation',
      producerEpoch: '1',
      sourcePosition: '0',
      tuples: [tuple],
      origin: origin('4'),
    }),
  ).rejects.toThrow('Stale Space tuple producer position');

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
  await createSpaceDiscoveryEffect(system.database.pool).run(fence);
  const invalidation = (await events(tupleHome)).find(
    (event) =>
      event.type === SPACE_DISCOVERY_INVALIDATED &&
      (event.data as SpaceDiscoveryInvalidation).origin.eventId === fence.id,
  )!;
  const frontier = (await openSpaceDiscoveryFrontier(system.database.pool, invalidation))!;
  expect(await drainSpaceDiscoveryFrontier(system.database.pool, frontier, 1)).toBe('settled');
  expect(
    (await events(home)).some((event) => event.type === SPACE_DISCOVERY_INVALIDATED && event.subject === space.spaceId),
  ).toBe(true);
  expect(
    (await readSpaceDiscoveryTupleWitnesses(system.database.pool, [space.spaceId])).get(space.spaceId),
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
    const { space } = await call('POST', '/v1/spaces', { title: `Space ${i}` });
    const { realm } = await call('POST', '/v1/realms', {
      spaceId: space.spaceId,
      title: `Realm ${i}`,
      contextId: context.id,
      visibility: i ? 'public' : 'protected',
    });
    owners.push({ space, realm });
  }
  await call('DELETE', `/v1/contexts/${context.id}`);
  const partition = partitionOf(routeOf(context.id)!);
  const native = (await events(partition)).find(
    (e) => e.type === 'com.rezics.semantic.record.deleted.v1' && e.subject === context.id,
  )!;
  expect(native).toBeDefined();
  const relay = createSpaceDiscoveryEffect(pool);
  await relay.run(native);
  const scope = (await events(partition)).find(
    (e) =>
      e.type === SPACE_DISCOVERY_INVALIDATED && (e.data as SpaceDiscoveryInvalidation).origin.eventId === native.id,
  )!;
  const key = (await openSpaceDiscoveryFrontier(pool, scope))!;
  const first = owners[0].space;
  const home = partitionOf(routeOf(first.spaceId)!);
  await pool.query(
    `UPDATE community.space_discovery_dependency_install
    SET complete=false,cursor_route=$2,cursor_id='00000000-0000-0000-0000-000000000000',
      cut_route=$3,cut_id=$4 WHERE partition_no=$1`,
    [home, home * 16, routeOf(first.spaceId), first.spaceId],
  );
  expect(await drainSpaceDiscoveryFrontier(pool, key, 1)).toBe('preparing');
  const source = spaceDiscoverySource({
    clock: () => new Date(),
    pool,
    access: system.access,
    deadlineNow: () => Date.now(),
  });
  expect((await source.dependencies()).state).toBe('preparing');
  while (await initializeSpaceDiscoveryDependencies(pool, home, 1)) {
    /* raw bounded installation pages */
  }
  expect(await source.dependencies()).toMatchObject({
    state: 'preparing',
    capabilities: { 'source-fence': 'preparing' },
  });
  const hydrate = (ids: string[]) =>
    readSpaceDiscoverySummaries(
      { clock: () => new Date(), pool, access: system.access, deadlineNow: () => Date.now() },
      ids,
      {
        deadline: Date.now() + 30_000,
      },
    );
  expect((await hydrate(owners.map((o) => o.space.spaceId))).size).toBe(0);
  await expect(drainSpaceDiscoveryFrontier(crashBeforeAcknowledgement(pool), key, 1)).rejects.toThrow(
    'simulated frontier acknowledgement crash',
  );
  // A fresh invocation has no in-memory page state; the committed wake is reused.
  expect(
    await drainSpaceDiscoveryFrontier(pool, (await openSpaceDiscoveryFrontier(pool, scope)) as typeof key, 1),
  ).toBe('draining');
  await call('POST', `/v1/contexts/${context.id}:restore`, {});
  const last = owners[2];
  // Move a dependency across the captured cut. Both actual Realm changes retain
  // native direct wakes; an old scope cannot replace their current truth.
  const changed = await call(
    'PATCH',
    `/v1/realms/${last.realm.realmId}`,
    { contextId: GLOBAL_CONTEXT },
    last.realm.headRevisionId,
  );
  await call('PATCH', `/v1/realms/${last.realm.realmId}`, { contextId: context.id }, changed.realm.headRevisionId);
  const { container } = await call('GET', `/v1/spaces/${last.space.spaceId}/lifecycle`);
  await call(
    'POST',
    `/v1/spaces/${last.space.spaceId}/removal`,
    { expectedVersion: container.version, reason: 'Owner removal' },
    last.space.headRevisionId,
  );
  for (let pages = 0; pages < 4; pages++) {
    if ((await drainSpaceDiscoveryFrontier(pool, key, 1)) === 'settled') break;
  }
  const progress = (await readSpaceDiscoveryFrontier(pool, key))!;
  expect(progress.state).toBe('settled');
  expect(progress.cursor).toBe(progress.cut!);
  expect(BigInt(progress.examined)).toBe(2n);
  await relay.run(native); // reordered old removal, after current restoration
  expect(await drainSpaceDiscoveryFrontier(pool, key, 1)).toBe('settled');
  for (const o of owners) {
    const nativeChanges = (await events(partitionOf(routeOf(o.space.spaceId)!))).filter(
      (e) => relay.types.includes(e.type) && [o.space.spaceId, o.realm.realmId].includes(e.subject),
    );
    for (const event of nativeChanges.toReversed()) await relay.run(event);
  }
  const wakes = (
    await Promise.all([...new Set(owners.map((o) => partitionOf(routeOf(o.space.spaceId)!)))].map((p) => events(p)))
  )
    .flat()
    .filter(
      (e) =>
        e.type === SPACE_DISCOVERY_INVALIDATED &&
        (e.data as SpaceDiscoveryInvalidation).origin.eventId === native.id &&
        (e.data as SpaceDiscoveryInvalidation).target.kind === 'space',
    );
  expect(wakes).toHaveLength(2);
  expect(new Set(wakes.map((e) => e.subject)).size).toBe(2);
  for (const wake of wakes)
    expect((wake.data as SpaceDiscoveryInvalidation).origin).toEqual((scope.data as SpaceDiscoveryInvalidation).origin);
  const current = await hydrate(owners.map((o) => o.space.spaceId));
  expect([...current.keys()]).toEqual([owners[1].space.spaceId]);
}, 120_000);

test('native exposure wakes include standalone Spaces; tuple fences wait for complete source witnesses', async () => {
  const governance = await contentGovernanceCredential(system);
  const { space } = await call('POST', '/v1/spaces', { title: 'Standalone exposure dependency' });
  await call('POST', '/v1/platform/exposure/search:open', {}, undefined, governance.bearer);
  await call('POST', '/v1/platform/exposure/search:close', {}, undefined, governance.bearer);
  const exposure = (await events(0)).findLast(({ type, data }) => {
    const change = data as { group: string; changed: boolean };
    return type === 'com.rezics.access.exposure.closed.v1' && change.group === 'search' && change.changed;
  })!;
  expect(exposure).toBeDefined();
  const relay = createSpaceDiscoveryEffect(system.database.pool);
  await relay.run(exposure);
  const exposureScope = (await events(0)).find(
    (e) =>
      e.type === SPACE_DISCOVERY_INVALIDATED && (e.data as SpaceDiscoveryInvalidation).origin.eventId === exposure.id,
  )!;
  const exposureKey = (await openSpaceDiscoveryFrontier(system.database.pool, exposureScope))!;
  expect(await drainSpaceDiscoveryFrontier(system.database.pool, exposureKey)).toBe('settled');
  const direct = (await events(partitionOf(routeOf(space.spaceId)!))).find(
    (e) =>
      e.type === SPACE_DISCOVERY_INVALIDATED &&
      e.subject === space.spaceId &&
      (e.data as SpaceDiscoveryInvalidation).origin.eventId === exposure.id,
  )!;
  expect((direct.data as SpaceDiscoveryInvalidation).target).toEqual({ kind: 'space', id: space.spaceId });
  const tuple = { source: 'example', external_id: 'space-dependency-unavailable', field_group: 'cover' as const };
  await takedownSourceFence(
    { pool: system.database.pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() },
    governance.actor,
    { ...tuple, reason: 'Private evidence' },
    { idempotencyKey: crypto.randomUUID(), requestId: crypto.randomUUID(), deadline: Date.now() + 30_000 },
  );
  const partition = partitionOf(tupleRoute(system.routeKey, tuple.source, tuple.external_id));
  const native = (await events(partition)).find((e) => e.type === 'com.rezics.content.source_fence.taken_down.v1')!;
  await createSpaceDiscoveryEffect(system.database.pool).run(native);
  const scope = (await events(partition)).find(
    (e) =>
      e.type === SPACE_DISCOVERY_INVALIDATED && (e.data as SpaceDiscoveryInvalidation).origin.eventId === native.id,
  )!;
  const key = (await openSpaceDiscoveryFrontier(system.database.pool, scope))!;
  expect(await drainSpaceDiscoveryFrontier(system.database.pool, key)).toBe('preparing');
  expect(await drainSpaceDiscoveryFrontier(system.database.pool, key)).toBe('preparing');
}, 120_000);

test('Space coverage reuses visible changes and observes a writer that commits after its snapshot', async () => {
  const reader = new Pool({ ...system.database.pool.options, max: 1 });
  const writers = new Pool({ ...system.database.pool.options, max: 1 });
  const writer = await writers.connect();
  const observer = observeSql(reader);
  const admin = system.database.pool;
  const original = (
    await admin.query<{ cursor_id: string }>(
      'SELECT cursor_id FROM community.space_discovery_dependency_install WHERE partition_no=0',
    )
  ).rows[0]!.cursor_id;
  const change = 'UPDATE community.space_discovery_dependency_install SET cursor_id=$1 WHERE partition_no=0';
  try {
    await writer.query('BEGIN');
    await writer.query('SELECT pg_current_xact_id()');
    await admin.query(change, [crypto.randomUUID()]);
    const first = await spaceDiscoveryDependencyReadiness(reader);
    const second = await spaceDiscoveryDependencyReadiness(reader);
    expect(second).toEqual(first);
    const last = observer.records.at(-1)!;
    const inspect = () => admin.query<{ coverage: unknown }>(last.statement, [...last.parameters]);
    expect((await inspect()).rows[0]!.coverage).toBeNull();

    await writer.query(change, [crypto.randomUUID()]);
    expect((await inspect()).rows[0]!.coverage).toBeNull();
    await writer.query('COMMIT');
    expect((await inspect()).rows[0]!.coverage).not.toBeNull();
    expect((await spaceDiscoveryDependencyReadiness(reader)).cut).not.toBe(first.cut);
  } finally {
    await writer.query('ROLLBACK');
    writer.release();
    await admin.query(change, [original]);
    await observer.close();
    await Promise.all([reader.end(), writers.end()]);
  }
}, 30_000);

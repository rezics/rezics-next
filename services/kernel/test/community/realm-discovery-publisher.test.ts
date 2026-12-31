import { productionActions } from '../support/production-actions.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { initializeRealmDiscoveryDependencies } from '../../src/community/realm-discovery-dependencies.ts';
import { publishNativeRealmDiscoveryWitness } from '../../src/community/realm-discovery-publisher.ts';
import { publishRealmDiscoveryTupleWitness } from '../../src/community/realm-discovery-source-fences.ts';
import { realmDiscoverySource } from '../../src/community/realm-discovery.ts';
import { createContentSystemWithOrdinaryScopes, type ContentSystem } from '../content/support/system.ts';
import { startOutcomeWorkerProcess } from '../search/support/outcome-rpc.ts';
import { workerTestEnv } from '../support/worker-env.ts';

let system: ContentSystem;
beforeAll(async () => {
  system = await createContentSystemWithOrdinaryScopes(
    { databaseUrl: process.env.DATABASE_URL! },
    [...productionActions().keys()].filter((action) => action !== 'media:complete'),
  );
  await bootstrapRelease(system.database.pool, bundledRelease);
  system.database.pool.options.max = 1;
}, 120_000);
afterAll(async () => system?.close());

async function call(method: string, path: string, body: unknown, head?: string) {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${system.actors.author.bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        'content-type': 'application/json',
        ...(head ? { 'if-match': JSON.stringify(head) } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
  const value = (await response.json()) as any;
  expect(response.status, JSON.stringify(value)).toBeLessThan(300);
  return value;
}

test('worker startup publishes native authored witnesses and exact reads reject stale cuts', async () => {
  const pool = system.database.pool;
  const source = realmDiscoverySource({
    clock: () => new Date(),
    pool,
    access: system.access,
    deadlineNow: () => Date.now(),
  });
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Private community',
    visibility: 'protected',
    contextId: GLOBAL_CONTEXT,
  });
  const home = partitionOf(routeOf(realm.realmId)!);
  while (await initializeRealmDiscoveryDependencies(pool, home)) {
    /* bounded retained inventory */
  }
  expect((await source.dependencies()).state).toBe('unavailable');
  const worker = startOutcomeWorkerProcess(
    workerTestEnv({
      DATABASE_URL: pool.options.connectionString!,
      KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
    }),
    { searchDisabled: true },
  );
  try {
    await worker.ready;
    // The worker can be ready before the authored Realm's own witness has been published.
    const deadline = Date.now() + 30_000;
    let dependencies = await source.dependencies();
    while (dependencies.state !== 'ready' && Date.now() < deadline) {
      await Bun.sleep(20);
      dependencies = await source.dependencies();
    }
    expect(dependencies.state).toBe('ready');
    const sdk = await pool.query(
      `SELECT name FROM dbos.workflow_status
       WHERE name IN ('community.realm-dependencies.upkeep','community.realm-dependencies.continue',
                      'community.discovery.expire','community.discovery.project',
                      'community.member-count.upkeep','community.member-count.continue') LIMIT 1`,
    );
    expect(sdk.rows).toEqual([]);
  } finally {
    await worker.close();
  }
  expect(await publishNativeRealmDiscoveryWitness(pool)).toBe(false);
  const read = async () => (await source.tupleWitnesses(home, [realm.realmId])).get(realm.realmId)!;
  const first = await read();
  expect(first).toMatchObject({
    state: 'ready',
    complete: true,
    realmRevision: realm.headRevisionId,
    realmId: realm.realmId,
    tuples: [],
    native: { partition: home, epoch: expect.any(Number), position: expect.stringMatching(/^\d+$/) },
  });
  expect((await source.read(home, [realm.realmId])).realms).toEqual([]);
  const { realm: changed } = await call(
    'PATCH',
    `/v1/realms/${realm.realmId}`,
    {
      title: 'Current community',
      visibility: 'public',
    },
    realm.headRevisionId,
  );
  expect((await read()).complete).toBeUndefined();
  expect(await publishNativeRealmDiscoveryWitness(pool)).toBe(true);
  const current = await read();
  expect(current).toMatchObject({ state: 'ready', complete: true, realmRevision: changed.headRevisionId });
  expect((await source.read(home, [realm.realmId])).realms).toMatchObject([{ id: realm.realmId }]);
  await expect(
    publishRealmDiscoveryTupleWitness(pool, {
      realmId: realm.realmId,
      realmRevision: changed.headRevisionId,
      producerGeneration: current.producerGeneration!,
      producerEpoch: String(first.native!.epoch),
      sourcePosition: first.native!.position,
      native: { epoch: first.native!.epoch, position: first.native!.position },
      tuples: [],
      origin: {
        partition: home,
        epoch: first.native!.epoch,
        position: first.native!.position,
        eventId: Bun.randomUUIDv7(),
        resourceId: realm.realmId,
        type: 'com.rezics.community.native-heads.observed.v1',
      },
    }),
  ).rejects.toMatchObject({ reason: 'contention', partition: home });
  expect((await read()).witnessGeneration).toBe(current.witnessGeneration);
}, 120_000);

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { initializeRealmDiscoveryDependencies } from '../../src/community/realm-discovery-dependencies.ts';
import {
  publishRealmDiscoveryTupleWitness,
  readRealmDiscoveryTupleWitnesses,
  registerRealmDiscoveryTupleProducer,
  repairRealmDiscoveryTupleWitness,
} from '../../src/community/realm-discovery-source-fences.ts';
import { tupleRoute } from '../../src/content/imported-contract.ts';
import { productionActions } from '../support/production-actions.ts';
import { createContentSystemWithOrdinaryScopes, type ContentSystem } from '../content/support/system.ts';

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

test('populated Realm revision preserves removal provenance and replays', async () => {
  const pool = system.database.pool;
  const { realm } = await call('POST', '/v1/realms', {
    title: 'Populated community',
    visibility: 'protected',
    contextId: GLOBAL_CONTEXT,
  });
  const route = routeOf(realm.realmId)!;
  const home = partitionOf(route);
  while (await initializeRealmDiscoveryDependencies(pool, home, 1)) {
    /* Finish the captured native installation cut before publishing tuple witnesses. */
  }
  await registerRealmDiscoveryTupleProducer(pool, {
    generation: 'realm-source-test-generation',
    cut: 'realm-source-test-cut',
    complete: true,
  });
  const tuple = (externalId: string) => ({
    route: tupleRoute(system.routeKey, 'example', externalId),
    source: 'example',
    external_id: externalId,
    field_group: 'cover' as const,
  });
  const alpha = tuple('populated-realm-alpha');
  const beta = tuple('populated-realm-beta');
  const origin = (position: string) => ({
    partition: home,
    epoch: 1,
    position,
    eventId: Bun.randomUUIDv7(),
    type: 'com.rezics.search.source-tuple.changed.v1',
    resourceId: realm.realmId,
  });
  const count = async (
    table: 'realm_discovery_tuple_expected' | 'realm_discovery_tuple_reference' | 'realm_discovery_tuple_work',
  ) =>
    (
      await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM community.${table} WHERE route=$1 AND realm_id=$2`,
        [route, realm.realmId],
      )
    ).rows[0]!.n;
  const witnessProvenance = async () =>
    (
      await pool.query(
        `SELECT producer_epoch::text,source_position::text FROM community.realm_discovery_tuple_witness
         WHERE route=$1 AND realm_id=$2`,
        [route, realm.realmId],
      )
    ).rows[0];
  const read = async () => (await readRealmDiscoveryTupleWitnesses(pool, [realm.realmId])).get(realm.realmId);

  // Epoch 3 at position 17 witnesses both tuples. One drained page makes one tuple reference;
  // the other stays pending upsert work owned by that publication.
  const published = await publishRealmDiscoveryTupleWitness(pool, {
    realmId: realm.realmId,
    realmRevision: realm.headRevisionId,
    producerGeneration: 'realm-source-test-generation',
    producerEpoch: '3',
    sourcePosition: '17',
    tuples: [alpha, beta],
    origin: origin('17'),
  });
  expect(published.state).toBe('preparing');
  expect(await repairRealmDiscoveryTupleWitness(pool, home, realm.realmId, 1)).toBe(true);
  expect([await count('realm_discovery_tuple_reference'), await count('realm_discovery_tuple_work')]).toEqual([1, 1]);
  expect(await witnessProvenance()).toEqual({ producer_epoch: '3', source_position: '17' });

  // The Realm revision must not read the reference table for provenance. Both tuples are removed under the
  // committed witness epoch and position, and the pending upsert is replaced by its own removal.
  const { realm: revised } = await call(
    'PATCH',
    `/v1/realms/${realm.realmId}`,
    { title: 'Populated community, revised' },
    realm.headRevisionId,
  );
  const removals = await pool.query(
    `SELECT action,tuple_route,external_id,producer_epoch::text,source_position::text
     FROM community.realm_discovery_tuple_work WHERE route=$1 AND realm_id=$2 ORDER BY external_id`,
    [route, realm.realmId],
  );
  expect(removals.rows).toEqual(
    [alpha, beta].map((t) => ({
      action: 'remove',
      tuple_route: t.route,
      external_id: t.external_id,
      producer_epoch: '3',
      source_position: '17',
    })),
  );
  expect(await count('realm_discovery_tuple_expected')).toBe(0);
  expect(await witnessProvenance()).toEqual({ producer_epoch: '3', source_position: '17' });
  expect(await read()).toMatchObject({ state: 'unavailable', tuples: [] });

  // Replay applies each removal once: reference rows go away, and tuple home keeps the committed provenance.
  while (await repairRealmDiscoveryTupleWitness(pool, home, realm.realmId, 1)) {
    /* Resume the removal work in bounded pages. */
  }
  expect([await count('realm_discovery_tuple_reference'), await count('realm_discovery_tuple_work')]).toEqual([0, 0]);
  const inverse = await pool.query(
    `SELECT external_id,active,source_epoch::text,source_position::text
     FROM community.realm_discovery_tuple_inverse WHERE realm_route=$1 AND realm_id=$2 ORDER BY external_id`,
    [route, realm.realmId],
  );
  expect(inverse.rows).toEqual(
    [alpha, beta].map((t) => ({
      external_id: t.external_id,
      active: false,
      source_epoch: '3',
      source_position: '17',
    })),
  );
  expect(await read()).toMatchObject({ state: 'unavailable', tuples: [] });

  // A prior witness generation must not restore a removed edge. The current inverse stays inactive.
  const generation = (
    await pool.query<{ witness_generation: string }>(
      `SELECT witness_generation::text FROM community.realm_discovery_tuple_witness
       WHERE route=$1 AND realm_id=$2`,
      [route, realm.realmId],
    )
  ).rows[0]!.witness_generation;
  await pool.query(
    `INSERT INTO community.realm_discovery_tuple_work
      (route,realm_id,witness_generation,tuple_route,source,external_id,field_group,action,producer_epoch,source_position)
     VALUES($1,$2,$3::bigint-1,$4,$5,$6,$7,'upsert',3,17)`,
    [route, realm.realmId, generation, alpha.route, alpha.source, alpha.external_id, alpha.field_group],
  );
  while (await repairRealmDiscoveryTupleWitness(pool, home, realm.realmId, 1)) {
    /* Discard the stale upsert without applying it. */
  }
  expect([await count('realm_discovery_tuple_reference'), await count('realm_discovery_tuple_work')]).toEqual([0, 0]);
  expect(
    (
      await pool.query<{ external_id: string; active: boolean }>(
        `SELECT external_id,active FROM community.realm_discovery_tuple_inverse
         WHERE realm_route=$1 AND realm_id=$2 AND external_id=$3`,
        [route, realm.realmId, alpha.external_id],
      )
    ).rows[0],
  ).toEqual({ external_id: alpha.external_id, active: false });

  const republished = await publishRealmDiscoveryTupleWitness(pool, {
    realmId: realm.realmId,
    realmRevision: revised.headRevisionId,
    producerGeneration: 'realm-source-test-generation',
    producerEpoch: '3',
    sourcePosition: '18',
    tuples: [],
    origin: origin('18'),
  });
  expect(republished.state).toBe('ready');
  expect(await read()).toMatchObject({ state: 'ready', complete: true, tuples: [] });
}, 120_000);

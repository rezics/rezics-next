import type { Pool } from 'pg';
import { IdempotencyConflictError } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf } from '../route/route.ts';
import nativeHead from './realm-discovery-native-head.sql';
import {
  publishRealmDiscoveryTupleWitness,
  readRealmDiscoveryTupleProducer,
  RealmTupleProducerConflictError,
  registerRealmDiscoveryTupleProducer,
  type RealmDiscoveryTupleWitnessInput,
} from './realm-discovery-source-fences.ts';

// This capability describes the native authored Realm/Realm revision schema.
// Neither revision type accepts imported provenance, including its optional icon.
const capability = {
  generation: 'community-native-authored-heads-v1',
  cut: 'community.realm_revision:authored-v1',
  complete: true as const,
};

/** Establish the authored producer before any serving allocation. An empty
 * tuple set is proven by the exact native revision types, never by a result page.
 * Imported relationship producers keep their explicit tuple contract and are
 * never replaced by this authored-head capability.
 */
export async function registerNativeRealmDiscoveryTupleProducer(pool: Pool): Promise<boolean> {
  const registered = await readRealmDiscoveryTupleProducer(pool);
  if (registered && (registered.generation !== capability.generation || registered.cut !== capability.cut))
    return false;
  if (registered?.complete) return true;
  try {
    await registerRealmDiscoveryTupleProducer(pool, capability);
  } catch (error) {
    if (error instanceof RealmTupleProducerConflictError) return false;
    if (error instanceof IdempotencyConflictError) {
      // The receipt key is scoped by generation. A competing cut may win before the command enters its body.
      const winner = await readRealmDiscoveryTupleProducer(pool);
      if (winner?.generation === capability.generation && winner.cut !== capability.cut) return false;
    }
    throw error;
  }
  return true;
}

/** Publish one retained owner without replacing imported tuple authority. */
export async function publishNativeRealmDiscoveryWitness(pool: Pool): Promise<boolean> {
  if (!(await registerNativeRealmDiscoveryTupleProducer(pool))) return false;
  const locator = await withConnection(
    pool,
    async (client) =>
      (
        await client.query<{ route: number; realm_id: string }>(
          `SELECT route,realm_id FROM community.realm_discovery_tuple_witness
       WHERE state <> 'ready' ORDER BY route,realm_id LIMIT 1`,
        )
      ).rows[0],
  );
  if (!locator) return false;
  const partition = partitionOf(locator.route);
  const input = await withConnection(pool, async (client): Promise<RealmDiscoveryTupleWitnessInput | null> => {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    try {
      const anchor = await readPartition(client, partition);
      if (!anchor || anchor.writeState !== 'active') throw new Error('Native Realm tuple owner is unavailable');
      const row = await nativeHead.run(client, { route: locator.route, realm_id: locator.realm_id });
      await client.query('COMMIT');
      if (!row) return null;
      return {
        realmId: locator.realm_id,
        realmRevision: row.realm_revision,
        producerGeneration: capability.generation,
        producerEpoch: String(anchor.epoch),
        sourcePosition: anchor.position.toString(),
        native: { epoch: anchor.epoch, position: anchor.position.toString() },
        tuples: [],
        origin: {
          partition,
          epoch: anchor.epoch,
          position: anchor.position.toString(),
          eventId: Bun.randomUUIDv7(),
          type: 'com.rezics.community.native-heads.observed.v1',
          resourceId: locator.realm_id,
        },
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
  if (!input) return false;
  await publishRealmDiscoveryTupleWitness(pool, input);
  return true;
}

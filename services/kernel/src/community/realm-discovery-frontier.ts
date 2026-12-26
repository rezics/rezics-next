import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { partitionOf } from '../route/route.ts';
import {
  dependencyPageLimit,
  REALM_DISCOVERY_DEPENDENCY_IDENTITY as serviceIdentity,
  REALM_DISCOVERY_DEPENDENCY_PAGE,
  realmDiscoveryDependencyReadiness,
} from './realm-discovery-dependencies.ts';
import { REALM_DISCOVERY_INVALIDATED, RealmDiscoveryInvalidation } from './realm-discovery-events.ts';

export type RealmDiscoveryFrontier = Readonly<{ partition: number; obligation: string }>;
export type RealmDiscoveryFrontierState = 'preparing' | 'unavailable' | 'draining' | 'settled';
export type RealmDiscoveryFrontierProgress = Readonly<{
  state: RealmDiscoveryFrontierState;
  cursor: string;
  cut: string | null;
  examined: string;
}>;
type Progress = {
  invalidation: RealmDiscoveryInvalidation;
  state: RealmDiscoveryFrontierState;
  cursor: string;
  cut: string | null;
};

/** Consumer acknowledgement reads the native ledger, not a completed relay
 * workflow or an expired command receipt. Decimal progress stays lossless.
 */
export function readRealmDiscoveryFrontier(
  pool: Pool,
  key: RealmDiscoveryFrontier,
): Promise<RealmDiscoveryFrontierProgress | null> {
  return withConnection(pool, async (client) => {
    const row = (
      await client.query<RealmDiscoveryFrontierProgress>(
        `SELECT state,cursor::text,cut::text,examined::text
         FROM community.realm_discovery_frontier WHERE partition_no=$1 AND obligation=$2`,
        [key.partition, key.obligation],
      )
    ).rows[0];
    return row ?? null;
  });
}

/** The original native tuple and target identify the obligation. Delivery log
 * positions, clocks and receipt lifetimes never replace this identity.
 */
export function realmDiscoveryObligation(invalidation: RealmDiscoveryInvalidation): string {
  return createHash('sha256').update(canonicalize(invalidation)!).digest('hex');
}

export function createRealmDiscoveryFrontierEffect(
  pool: Pool,
  enqueue: (key: RealmDiscoveryFrontier) => Promise<void>,
): Effect {
  return {
    name: 'community_realm_dependency_frontiers',
    types: [REALM_DISCOVERY_INVALIDATED],
    // The direct wake already names the exact Realm. Its original event still
    // reaches Search. Only scope deliveries need to open an inverse frontier.
    isNoop: (event) =>
      event.type === REALM_DISCOVERY_INVALIDATED &&
      Value.Check(RealmDiscoveryInvalidation, event.data) &&
      event.data.target.kind === 'realm',
    async run(event) {
      const key = await openRealmDiscoveryFrontier(pool, event);
      if (key) await enqueue(key);
    },
  };
}

export async function openRealmDiscoveryFrontier(
  pool: Pool,
  event: CloudEvent,
): Promise<RealmDiscoveryFrontier | null> {
  if (event.type !== REALM_DISCOVERY_INVALIDATED) throw new TypeError('Expected native Realm invalidation');
  if (!Value.Check(RealmDiscoveryInvalidation, event.data)) throw new TypeError('Invalid Realm scope obligation');
  const invalidation = event.data;
  if (invalidation.target.kind === 'realm') return null;
  const key = { partition: invalidation.origin.partition, obligation: realmDiscoveryObligation(invalidation) };
  await runCommand(pool, { partition: key.partition, ...serviceIdentity }, async (tx) => {
    await tx.query(
      `INSERT INTO community.realm_discovery_frontier(partition_no,obligation,invalidation,state)
       VALUES($1,$2,$3::jsonb,'preparing') ON CONFLICT DO NOTHING`,
      [key.partition, key.obligation, JSON.stringify(invalidation)],
    );
    return noEffect(null);
  });
  return key;
}

async function prepareFrontier(pool: Pool, key: RealmDiscoveryFrontier): Promise<Progress> {
  const retained = await withConnection(
    pool,
    async (client) =>
      (
        await client.query<{ invalidation: RealmDiscoveryInvalidation }>(
          `SELECT invalidation FROM community.realm_discovery_frontier
         WHERE partition_no=$1 AND obligation=$2`,
          [key.partition, key.obligation],
        )
      ).rows[0],
  );
  if (!retained) throw new Error('Realm discovery obligation unavailable');
  const sourceTupleReady =
    retained.invalidation.target.kind !== 'source-fence' ||
    (await realmDiscoveryDependencyReadiness(pool)).state === 'ready';
  const result = await runCommand(pool, { partition: key.partition, ...serviceIdentity }, async (tx) => {
    const row = (
      await tx.query<Progress>(
        `SELECT invalidation,state,cursor::text,cut::text FROM community.realm_discovery_frontier
         WHERE partition_no=$1 AND obligation=$2 FOR UPDATE`,
        [key.partition, key.obligation],
      )
    ).rows[0];
    if (!row) throw new Error('Realm discovery obligation unavailable');
    if (row.state !== 'preparing') return noEffect(row);
    if (row.invalidation.target.kind === 'source-fence' && !sourceTupleReady) return noEffect(row);
    const pending = await tx.query(
      `SELECT partition_no FROM community.realm_discovery_dependency_install
       WHERE NOT complete ORDER BY partition_no LIMIT 1`,
    );
    if (pending.rows.length) return noEffect(row);
    const cut =
      row.invalidation.target.kind === 'source-fence'
        ? (
            await tx.query<{ cut: string }>(
              `SELECT COALESCE((SELECT ordinal FROM community.realm_discovery_tuple_inverse
             WHERE tuple_route=$1 AND source=$2 AND external_id=$3 AND field_group=$4 AND active
             ORDER BY ordinal DESC LIMIT 1),0)::text AS cut`,
              [
                row.invalidation.target.route,
                row.invalidation.target.source,
                row.invalidation.target.externalId,
                row.invalidation.target.fieldGroup,
              ],
            )
          ).rows[0]!.cut
        : (
            await tx.query<{ cut: string }>(
              `SELECT COALESCE((SELECT ordinal FROM community.realm_discovery_dependency
             WHERE dependency=$1::jsonb ORDER BY ordinal DESC LIMIT 1),0)::text AS cut`,
              [JSON.stringify(row.invalidation.target)],
            )
          ).rows[0]!.cut;
    await tx.query(
      `UPDATE community.realm_discovery_frontier SET state='draining',cut=$3
       WHERE partition_no=$1 AND obligation=$2`,
      [key.partition, key.obligation, cut],
    );
    return noEffect({ ...row, state: 'draining' as const, cut });
  });
  return result.value;
}

/** One exact Realm command, released before any frontier acknowledgement. The
 * retained dedup row and canonical event share its native publication commit.
 * No public facts or old permission claims are copied into the wake.
 */
async function wakeRealm(
  pool: Pool,
  obligation: string,
  invalidation: RealmDiscoveryInvalidation,
  realm: Readonly<{ route: number; realm_id: string }>,
): Promise<void> {
  await runCommand(pool, { partition: partitionOf(realm.route), ...serviceIdentity }, async (tx) => {
    const retained = await tx.query(
      'SELECT realm_id FROM community.realm WHERE route=$1 AND realm_id=$2 FOR KEY SHARE',
      [realm.route, realm.realm_id],
    );
    if (!retained.rows.length) return noEffect(null);
    const inserted = await tx.query(
      `INSERT INTO community.realm_discovery_frontier_wake(route,realm_id,obligation)
       VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING realm_id`,
      [realm.route, realm.realm_id, obligation],
    );
    if (!inserted.rows.length) return noEffect(null);
    return {
      value: null,
      events: [
        {
          type: REALM_DISCOVERY_INVALIDATED,
          subject: realm.realm_id,
          data: { ...invalidation, target: { kind: 'realm', id: realm.realm_id } },
        },
      ],
    };
  });
}

/** A bounded raw inverse page, including removed/protected owners. Empty public
 * pages never participate. A crash after a wake repeats only its retained dedup
 * lookup; the durable cursor moves only after every examined key is delivered.
 */
export async function drainRealmDiscoveryFrontier(
  pool: Pool,
  key: RealmDiscoveryFrontier,
  limit = REALM_DISCOVERY_DEPENDENCY_PAGE,
): Promise<RealmDiscoveryFrontierState> {
  dependencyPageLimit(limit);
  const progress = await prepareFrontier(pool, key);
  if (progress.state !== 'draining') return progress.state;
  const page = await withConnection(pool, async (client) => {
    const target = progress.invalidation.target;
    return target.kind === 'source-fence'
      ? (
          await client.query<{ route: number; realm_id: string; ordinal: string }>(
            `SELECT d.realm_route AS route,d.realm_id,d.ordinal::text
             FROM community.realm_discovery_tuple_inverse d
             WHERE d.tuple_route=$1 AND d.source=$2 AND d.external_id=$3 AND d.field_group=$4
               AND d.active AND d.ordinal>$5::bigint AND d.ordinal<=$6::bigint
             ORDER BY d.ordinal LIMIT $7`,
            [target.route, target.source, target.externalId, target.fieldGroup, progress.cursor, progress.cut, limit],
          )
        ).rows
      : (
          await client.query<{ route: number; realm_id: string; ordinal: string }>(
            `SELECT d.route,d.realm_id,d.ordinal::text FROM community.realm_discovery_dependency d
             WHERE d.dependency=$1::jsonb AND d.ordinal>$2::bigint AND d.ordinal<=$3::bigint
             ORDER BY d.ordinal LIMIT $4`,
            [JSON.stringify(target), progress.cursor, progress.cut, limit],
          )
        ).rows;
  });
  for (const realm of page) await wakeRealm(pool, key.obligation, progress.invalidation, realm);
  const settled = page.length < limit;
  const cursor = settled ? progress.cut! : page.at(-1)!.ordinal;
  const result = await runCommand(pool, { partition: key.partition, ...serviceIdentity }, async (tx) => {
    await tx.query(
      `UPDATE community.realm_discovery_frontier SET cursor=$4,examined=examined+$5,state=$6
       WHERE partition_no=$1 AND obligation=$2 AND cursor=$3::bigint AND state='draining'`,
      [key.partition, key.obligation, progress.cursor, cursor, page.length, settled ? 'settled' : 'draining'],
    );
    const row = (
      await tx.query<{ state: RealmDiscoveryFrontierState }>(
        `SELECT state FROM community.realm_discovery_frontier WHERE partition_no=$1 AND obligation=$2`,
        [key.partition, key.obligation],
      )
    ).rows[0];
    if (!row) throw new Error('Realm discovery obligation unavailable');
    return noEffect(row.state);
  });
  return result.value;
}

/** Startup/periodic recovery uses the pending-work index. Only locators cross
 * workflow boundaries; native cursors and deduplication never live in DBOS.
 */
export function pendingRealmDiscoveryFrontiers(pool: Pool): Promise<readonly RealmDiscoveryFrontier[]> {
  return withConnection(
    pool,
    async (client) =>
      (
        await client.query<RealmDiscoveryFrontier>(
          `SELECT partition_no AS partition,obligation FROM community.realm_discovery_frontier
       WHERE state IN ('preparing','draining') ORDER BY partition_no,obligation LIMIT 50`,
        )
      ).rows,
  );
}

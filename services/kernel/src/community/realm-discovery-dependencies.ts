import { appendSql } from '../database/pg-parameters.ts';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import { PARTITIONS } from '../route/route.ts';

export const REALM_DISCOVERY_DEPENDENCY_PAGE = 50;
export const REALM_DISCOVERY_DEPENDENCY_IDENTITY = {
  principal: { kind: 'account', id: '00000000-0000-8000-8000-000000000001' },
  basis: { clientId: 'internal-community', requestedBy: null },
} as const;

type SourceFenceCapability = 'preparing' | 'unavailable' | 'connected';
type DependencyCapabilities<T extends SourceFenceCapability> = Readonly<{
  context: 'connected';
  media: 'connected';
  exposure: 'connected';
  'source-fence': T;
}>;

export type RealmDiscoveryDependencyReadiness =
  | Readonly<{
      state: 'preparing';
      generation?: string;
      cut?: string | null;
      capabilities: DependencyCapabilities<'preparing' | 'unavailable'>;
    }>
  | Readonly<{
      state: 'unavailable';
      generation?: string;
      cut?: string | null;
      reason?: 'source-tuple-producer-missing' | 'source-tuple-coverage-incomplete';
      capabilities: DependencyCapabilities<'unavailable'>;
    }>
  | Readonly<{
      state: 'ready';
      generation: string;
      cut: string;
      capabilities: DependencyCapabilities<'connected'>;
    }>;

type PartitionCoverage = {
  pending_install: string;
  install_cut: string | null;
  tuple_generation: string | null;
  tuple_cut: string | null;
  required: string;
  witnessed: string;
  pending: string;
};

const coverageBySession = new WeakMap<object, { snapshot: string; storage: string; coverage: PartitionCoverage }>();

/** A ready result is issued only for an explicit source census plus a current
 * exact witness for every retained Realm. Empty pages and empty inverse ranges
 * never supply either proof. Generation/cut are opaque equality witnesses over
 * the captured native installation and the current tuple coverage frontier.
 */
export async function realmDiscoveryDependencyReadiness(pool: Pool): Promise<RealmDiscoveryDependencyReadiness> {
  return withConnection(pool, async (client) => (await observeReadiness(client)).realm);
}

type Companion = Readonly<{ text: string; values: readonly unknown[]; name?: string }>;
type ReadinessRow = {
  snapshot: string;
  storage: string;
  coverage: PartitionCoverage | null;
  producer_generation: string | null;
  producer_cut: string | null;
  producer_complete: boolean | null;
  companion?: unknown;
};
type NativeDispatch = <Row extends Record<string, unknown>>(statement: Companion) => Promise<Row>;
const readers = new WeakMap<() => Promise<RealmDiscoveryDependencyReadiness>, Pool>();

export function nativeRealmDependencyReader(pool: Pool) {
  const read = () => realmDiscoveryDependencyReadiness(pool);
  readers.set(read, pool);
  return read;
}

/** Preserve the exact native source and session cache when another owner
 * reads one scalar in the same statement. Only the native result can fill the cache.
 */
export function companionRealmDependencyReader(pool: Pool, read: () => Promise<RealmDiscoveryDependencyReadiness>) {
  if (readers.get(read) !== pool) return;
  return (client: Pick<PoolClient, 'query'>, companion: Companion, dispatch?: NativeDispatch) =>
    observeReadiness(client, companion, dispatch);
}

async function observeReadiness(
  client: Pick<PoolClient, 'query'> & Partial<Pick<PoolClient, 'connection'>>,
  companion?: Companion,
  dispatch?: NativeDispatch,
) {
  // Each bounded lease wraps the same session in a fresh query facade. Scope
  // this immutable census to the physical connection, never the whole pool.
  const session = client.connection ?? client;
  const cached = coverageBySession.get(session);
  const values: unknown[] = [cached?.snapshot ?? null, cached?.storage ?? null];
  const scalar = companion && appendSql(values, companion.text, companion.values);
  // The change rows hold the last top-level writer for each authority partition.
  // Look for writers newer than the cached snapshot and writers that were still
  // active in it. A visible writer above xmin can already be in the cached census.
  const statement = {
    ...(companion?.name && { name: companion.name }),
    text: `WITH native AS MATERIALIZED (
           SELECT pg_current_snapshot() AS snapshot, ARRAY[
             pg_relation_filenode('community.realm_discovery_dependency_install'),
             pg_relation_filenode('community.realm_discovery_tuple_capability')
           ]::text AS storage
         )
         SELECT native.snapshot::text AS snapshot,native.storage,
                producer.generation AS producer_generation,producer.cut AS producer_cut,
                producer.complete AS producer_complete,
                CASE WHEN $2::text=native.storage
                  AND pg_snapshot_xmax($1::pg_snapshot) <= pg_snapshot_xmax(native.snapshot)
                  AND NOT EXISTS (
                    SELECT FROM community.realm_discovery_readiness_change
                    WHERE transaction_id >= pg_snapshot_xmax($1::pg_snapshot)
                      AND transaction_id < pg_snapshot_xmax(native.snapshot)
                  )
                  AND NOT EXISTS (
                    SELECT FROM pg_snapshot_xip($1::pg_snapshot) running(xid)
                    CROSS JOIN LATERAL (
                      SELECT FROM community.realm_discovery_readiness_change
                      WHERE transaction_id=running.xid LIMIT 1
                    ) committed
                  ) THEN NULL ELSE (
                  WITH installation AS MATERIALIZED (
                    SELECT COUNT(*) FILTER (WHERE NOT complete)::text AS pending_install,
                           md5(string_agg(install_witness_segment,'|' ORDER BY partition_no)) AS install_cut
                    FROM community.realm_discovery_dependency_install
                  ), tuple_coverage AS MATERIALIZED (
                    SELECT md5(string_agg(generation_witness_segment,'|' ORDER BY partition_no)) AS tuple_generation,
                           md5(string_agg(cut_witness_segment,'|' ORDER BY partition_no)) AS tuple_cut,
                           COALESCE(SUM(required),0)::text AS required,
                           COALESCE(SUM(witnessed),0)::text AS witnessed,
                           COALESCE(SUM(pending),0)::text AS pending
                    FROM community.realm_discovery_tuple_capability
                  )
                  SELECT to_jsonb(installation)||to_jsonb(tuple_coverage)
                  FROM installation CROSS JOIN tuple_coverage
                ) END AS coverage${scalar ? `, (${scalar}) AS companion` : ''}
         FROM native LEFT JOIN community.realm_discovery_tuple_producer producer ON producer.singleton=true`,
    values,
  };
  const row = dispatch
    ? await dispatch<ReadinessRow>(statement)
    : (await client.query<ReadinessRow>(statement.text, statement.values)).rows[0]!;
  if (row.coverage) {
    coverageBySession.set(session, {
      snapshot: row.snapshot,
      storage: row.storage,
      coverage: row.coverage,
    });
  }
  return { realm: classifyReadiness({ ...row, ...(row.coverage ?? cached!.coverage) }), companion: row.companion };
}

function classifyReadiness(
  observation: PartitionCoverage & {
    producer_generation: string | null;
    producer_cut: string | null;
    producer_complete: boolean | null;
  },
): RealmDiscoveryDependencyReadiness {
  const generation = createHash('sha256')
    .update(
      `${observation.install_cut ?? 'missing'}:${observation.tuple_generation ?? 'missing'}:${observation.producer_generation ?? 'missing'}`,
    )
    .digest('hex');
  const cut = createHash('sha256')
    .update(
      `${observation.install_cut ?? 'missing'}:${observation.tuple_cut ?? 'missing'}:${observation.producer_cut ?? 'missing'}`,
    )
    .digest('hex');
  const capabilities = <T extends SourceFenceCapability>(sourceFence: T): DependencyCapabilities<T> => ({
    context: 'connected' as const,
    media: 'connected' as const,
    exposure: 'connected' as const,
    'source-fence': sourceFence,
  });
  if (BigInt(observation.pending_install) > 0n)
    return { state: 'preparing', generation, cut, capabilities: capabilities('preparing') };
  if (!observation.producer_complete)
    return {
      state: 'unavailable',
      generation,
      cut,
      reason: 'source-tuple-producer-missing',
      capabilities: capabilities('unavailable'),
    };
  if (BigInt(observation.pending) > 0n)
    return { state: 'preparing', generation, cut, capabilities: capabilities('preparing') };
  if (observation.required !== observation.witnessed)
    return {
      state: 'unavailable',
      generation,
      cut,
      reason: 'source-tuple-coverage-incomplete',
      capabilities: capabilities('unavailable'),
    };
  return { state: 'ready', generation, cut, capabilities: capabilities('connected') };
}

export function dependencyPageLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > REALM_DISCOVERY_DEPENDENCY_PAGE)
    throw new RangeError('Realm dependency page limit must be 1..50');
}

/** The deployment census is independent of eligibility. Native deferred writer
 * triggers maintain changes on both sides of the captured installation cut.
 * A page locks each exact retained owner before reading its current Realm head.
 */
export async function initializeRealmDiscoveryDependencies(
  pool: Pool,
  partition: number,
  limit = REALM_DISCOVERY_DEPENDENCY_PAGE,
): Promise<boolean> {
  dependencyPageLimit(limit);
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Invalid Realm dependency partition');
  const result = await runCommand(pool, { partition, ...REALM_DISCOVERY_DEPENDENCY_IDENTITY }, async (tx) => {
    const row = (
      await tx.query<{
        cursor_route: number;
        cursor_id: string;
        cut_route: number;
        cut_id: string;
        complete: boolean;
      }>(
        `SELECT cursor_route,cursor_id,cut_route,cut_id,complete
           FROM community.realm_discovery_dependency_install WHERE partition_no=$1 FOR UPDATE`,
        [partition],
      )
    ).rows[0];
    if (!row) throw new Error('Realm dependency installation unavailable');
    if (row.complete) return noEffect(false);
    const page = (
      await tx.query<{ route: number; realm_id: string }>(
        `SELECT route,realm_id FROM community.realm
           WHERE route BETWEEN $1 AND $2 AND (route,realm_id)>($3,$4::uuid)
             AND (route,realm_id)<=($5,$6::uuid) ORDER BY route,realm_id LIMIT $7`,
        [partition * 16, partition * 16 + 15, row.cursor_route, row.cursor_id, row.cut_route, row.cut_id, limit],
      )
    ).rows;
    for (const key of page)
      await tx.query('SELECT community.refresh_realm_discovery_dependencies($1,$2::uuid)', [key.route, key.realm_id]);
    const last = page.at(-1);
    await tx.query(
      `UPDATE community.realm_discovery_dependency_install
         SET cursor_route=$2,cursor_id=$3,complete=$4 WHERE partition_no=$1`,
      [partition, last?.route ?? row.cut_route, last?.realm_id ?? row.cut_id, page.length < limit],
    );
    return noEffect(page.length === limit);
  });
  return result.value;
}

/** Only the indexed unfinished installation keys are visited by maintenance;
 * a scope never enumerates the 4096 partitions, even when its inverse is empty.
 */
export function nextRealmDiscoveryDependencyInstall(pool: Pool): Promise<number | null> {
  return withConnection(pool, async (client) => {
    const row = (
      await client.query<{ partition_no: number }>(
        `SELECT partition_no FROM community.realm_discovery_dependency_install
         WHERE NOT complete ORDER BY partition_no LIMIT 1`,
      )
    ).rows[0];
    return row?.partition_no ?? null;
  });
}

import type { Pool, PoolClient } from 'pg';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { withBoundedCommandConnection, withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { DiscoveryTarget } from './account-discovery.ts';
import { decodeSearchCursor, encodeSearchCursor, type SearchCursorBinding, type SearchSortValue } from './cursor.ts';
import type { DiscoveryEngineHit, DiscoveryRegistry } from './discovery.ts';
import { HOME_ORDER_SOURCE_FIELDS } from './discovery-documents.ts';
import { discoveryNameSort, discoveryNameSortFields, readProjectedDiscoveryHits } from './discovery-query.ts';
import { homeOrderObservation, homeOrderTaskGroup, lockHomeOrderRead } from './home-order-lock.ts';
import { discoveryIndexName } from './indices.ts';
import { decode, encode } from './public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from './public-filter-consumer-contract.ts';
import { OpenSearchError, type OpenSearch } from './opensearch.ts';

const homeViewLifetimeMs = 45_000;
const minimumOpeningLifetimeMs = 20_000;
const databaseNow = 'floor(extract(epoch from clock_timestamp())*1000)::bigint';
const viewCursorPrefix = 'home-order.';
const kinds: ReadonlySet<string> = new Set(BOOK_CATALOGUE_TYPES);

type Activation = { digest: string; head: number };
export type HomeViewScope = { target: DiscoveryTarget; release: Activation };
export type HomeView = Readonly<{ id: string; pit: string; cutAt: number; expiresAt: number }>;
export type HomeOrderedRead = Readonly<{
  after?: readonly SearchSortValue[];
  cutAt: number;
  read(after: readonly SearchSortValue[] | undefined, size: number): Promise<readonly DiscoveryEngineHit[]>;
  owner<T>(keys: number, read: () => Promise<T>): Promise<T>;
  cursor(after: readonly SearchSortValue[]): Promise<string>;
  finish(): Promise<void>;
}>;

const liveView = `SELECT c.bootstrap::text AS id,c.home_published_at::float8 AS "cutAt",
       c.deadline::float8 AS "expiresAt",o.queried
FROM search.public_filter_pit_claim c
JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.observation)=
  (c.partition_no,c.registration,'0:'||c.bootstrap::text)
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation)=(0,$1,$2)
  AND (g.index_uuid,g.incarnation,g.state)=($3,$4,'active')
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap)
  AND b.state='adopted' AND b.coverage_publication IS NOT NULL AND b.queried=o.observation
JOIN core.partition p ON (p.partition_no,p.epoch,p.write_state)=(b.partition_no,b.owner_epoch,'active')
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) a
  ON (a.head,a.digest)=(c.home_release_head,$5)
WHERE c.partition_no=0 AND c.target_prefix=$1 AND c.home_published_at IS NOT NULL AND a.head=$6
  AND c.state='handed' AND c.deadline>${databaseNow}+$7::bigint
  AND o.expires_at>=c.deadline AND o.state='open' AND o.consumer_bootstrap=o.observation
  AND r.state='active' AND r.physical_target=$8 AND t.incarnation=g.index_uuid`;

function readView(client: Pick<PoolClient, 'query'>, { target, release }: HomeViewScope, id?: string, minimum = 0) {
  const index = discoveryIndexName(target.prefix, target.generation);
  return client
    .query<{ id: string; cutAt: number; expiresAt: number; queried: string }>(
      `${liveView}${id ? ' AND c.bootstrap=$9' : ''} ORDER BY c.home_published_at DESC,c.bootstrap DESC LIMIT 1`,
      [
        target.prefix,
        target.generation,
        target.uuid,
        target.incarnation,
        release.digest,
        release.head,
        minimum,
        index,
        ...(id ? [id] : []),
      ],
    )
    .then(({ rows: [row] }) => {
      if (!row) return;
      const q = decode<PublicFilterQueriedObservation>(row.queried);
      if (
        q.snapshot.kind !== 'pit' ||
        q.snapshot.observation !== `0:${row.id}` ||
        q.consumer.physicalTarget !== index ||
        q.consumer.incarnation !== target.uuid ||
        q.consumer.meaningDigest !== release.digest ||
        !q.snapshot.pit
      )
        return;
      return { id: row.id, pit: q.snapshot.pit, cutAt: row.cutAt, expiresAt: row.expiresAt };
    });
}

export function readPublishedHomeView(pool: Pool, scope: HomeViewScope, deadline: number, id?: string, minimum = 0) {
  return withBoundedReadConnection(pool, deadline, (client) => readView(client, scope, id, minimum));
}

export function homeViewNeedsPublication(pool: Pool, scope: HomeViewScope, deadline: number) {
  return readPublishedHomeView(pool, scope, deadline, undefined, minimumOpeningLifetimeMs).then((view) => !view);
}

/** Transfer a genuine independent serving capture before its original reclaim time.
 * The normal PIT reclaimer and erasure inventory continue to own the physical reader. */
export async function publishHomeView(
  pool: Pool,
  scope: HomeViewScope,
  queried: PublicFilterQueriedObservation,
  cutAt: number,
  deadline: number,
): Promise<boolean> {
  const { target, release } = scope;
  if (queried.snapshot.kind !== 'pit' || !homeOrderObservation(queried.snapshot.observation)) return false;
  const observation = queried.snapshot.observation;
  const index = discoveryIndexName(target.prefix, target.generation);
  if (
    queried.consumer.physicalTarget !== index ||
    queried.consumer.incarnation !== target.uuid ||
    queried.consumer.meaningDigest !== release.digest
  )
    return false;
  const expiresAt = cutAt + homeViewLifetimeMs;
  return withBoundedCommandConnection(pool, deadline, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    try {
      const {
        rows: [admission],
      } = await client.query<{ locked: boolean }>(
        'SELECT pg_try_advisory_xact_lock(hashtextextended($1,743)) AS locked',
        [target.prefix],
      );
      if (!admission?.locked || (await readView(client, scope, undefined, minimumOpeningLifetimeMs))) {
        await client.query('COMMIT');
        return false;
      }
      const result = await client.query(
        `WITH ready AS MATERIALIZED (
          SELECT o.partition_no,o.registration FROM search.public_filter_observation o
          JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
          JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
          JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation)=(0,$1,$2)
            AND (g.index_uuid,g.incarnation,g.state)=($3,$4,'active')
          JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) a
            ON (a.head,a.digest)=($5,$6)
          WHERE (o.partition_no,o.observation,o.state)=(0,$7,'open') AND o.queried=$8
            AND o.consumer_bootstrap=o.observation AND o.consumer_work IS NOT NULL AND o.expires_at>=$10
            AND r.physical_target=$11 AND t.incarnation=g.index_uuid AND r.state='active'
          FOR SHARE OF o,r,g
        ) UPDATE search.public_filter_pit_claim c SET home_published_at=$9,home_release_head=$5,
          deadline=$10,retry_after=$10 FROM ready r
        WHERE (c.partition_no,c.registration,c.bootstrap)=(r.partition_no,r.registration,substring($7 from 3)::uuid)
          AND c.target_prefix=$1 AND c.state='handed' AND c.home_published_at IS NULL AND c.member_until IS NULL
          AND c.deadline>${databaseNow} AND $10>${databaseNow}+${minimumOpeningLifetimeMs} RETURNING c.bootstrap`,
        [
          target.prefix,
          target.generation,
          target.uuid,
          target.incarnation,
          release.head,
          release.digest,
          observation,
          encode(queried),
          cutAt,
          expiresAt,
          index,
        ],
      );
      await client.query('COMMIT');
      return result.rowCount === 1;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

export function isHomeViewCursor(value: string | undefined): value is string {
  return value?.startsWith(viewCursorPrefix) === true;
}

const cursorBinding = (binding: SearchCursorBinding) => ({ ...binding, operation: 'feed.home.discovery-name-v1' });

export async function encodeHomeViewCursor(
  keys: KeyRing,
  binding: SearchCursorBinding,
  scope: HomeViewScope,
  view: HomeView,
  after: readonly SearchSortValue[],
  now: number,
) {
  return (
    viewCursorPrefix +
    (await encodeSearchCursor(
      keys,
      cursorBinding(binding),
      {
        generation: scope.target.generation,
        after: [view.id, view.expiresAt, ...after],
      },
      now,
    ))
  );
}

export async function decodeHomeViewCursor(
  keys: KeyRing,
  binding: SearchCursorBinding,
  scope: HomeViewScope,
  cursor: string,
  now: number,
) {
  const token = await decodeSearchCursor(keys, cursorBinding(binding), cursor.slice(viewCursorPrefix.length), now);
  if (!token.ok) throw new ProblemError(token.reason === 'expired' ? 'search_restart_required' : 'invalid_cursor');
  const [id, expiresAt, ...after] = token.after;
  if (
    typeof id !== 'string' ||
    !homeOrderObservation(`0:${id}`) ||
    typeof expiresAt !== 'number' ||
    !Number.isSafeInteger(expiresAt) ||
    after.length !== 4
  )
    throw new ProblemError('invalid_cursor');
  if (token.generation !== scope.target.generation || expiresAt <= Date.now())
    throw new ProblemError('search_restart_required');
  return { id, expiresAt, after };
}

/** The connection is held only while acquiring and using this particular engine
 * context. No owner hydration or HTTP disclosure runs under the advisory hold. */
export function readHomeViewPage(input: {
  pool: Pool;
  search: OpenSearch;
  registry: DiscoveryRegistry;
  scope: HomeViewScope;
  view: HomeView;
  query: Record<string, unknown>;
  after?: readonly SearchSortValue[];
  size: number;
  deadline: number;
}): Promise<readonly DiscoveryEngineHit[]> {
  const { pool, search, registry, scope, view, query, after, size } = input;
  const deadline = Math.min(input.deadline, view.expiresAt);
  return withBoundedCommandConnection(pool, deadline + 250, async (client) => {
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY');
    try {
      const {
        rows: [admission],
      } = await client.query<{ locked: boolean }>(lockHomeOrderRead, [`0:${view.id}`]);
      const current = admission?.locked && (await readView(client, scope, view.id));
      if (!current || current.pit !== view.pit || current.expiresAt !== view.expiresAt || Date.now() >= deadline)
        throw new ProblemError('search_restart_required');
      const response = await search.request<{ pit_id?: string }>(
        'POST',
        '/_search',
        {
          query,
          pit: { id: view.pit },
          _source: HOME_ORDER_SOURCE_FIELDS,
          sort: discoveryNameSort,
          docvalue_fields: discoveryNameSortFields,
          size,
          track_total_hits: false,
          ...(after && { search_after: after }),
        },
        {
          timeoutMs: Math.max(1, deadline - Date.now()),
          opaqueId: homeOrderTaskGroup(`0:${view.id}`),
          query: {
            allow_partial_search_results: false,
            search_type: 'dfs_query_then_fetch',
            cancel_after_time_interval: `${Math.max(1, deadline - Date.now())}ms`,
          },
        },
      );
      if (response.status !== 200 || response.body?.pit_id !== view.pit || Date.now() >= deadline)
        throw new ProblemError('search_restart_required');
      const index = discoveryIndexName(scope.target.prefix, scope.target.generation);
      const hits = readProjectedDiscoveryHits(response.body, registry, index, {
        size,
        sort: 'name',
        includeMatched: false,
        ...(after && { after }),
      });
      if (hits.some(({ key }) => key.owner !== 'semantic' || !kinds.has(key.kind)))
        throw new ProblemError('search_restart_required');
      return hits;
    } catch (error) {
      if (Date.now() >= view.expiresAt || (error instanceof OpenSearchError && error.status === 404))
        throw new ProblemError('search_restart_required');
      throw error;
    } finally {
      await client.query('ROLLBACK');
    }
  });
}

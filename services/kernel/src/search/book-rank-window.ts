import canonicalize from 'canonicalize';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { rankRestoreLineage } from './discovery-rank-birth.ts';
import { bookRankGrantCurrentForDisclosure } from './book-rank-grant-custody.ts';
import type { BookRankWindowCursor } from './discovery-service.ts';
import type { DiscoveryEngineHit } from './discovery.ts';
import { encode } from './public-filter-codec.ts';
import { appendPayload, readSegmentReplay } from './public-filter-preparation-segment.ts';
import { retainBookRankWindowExpiry } from './public-preparation-store.ts';
import { lockPublicationAdmission } from './publication-admission.ts';

export const BOOK_RANK_WINDOW_LIMIT = 32;
const lifetimeMs = 15 * 60_000;
const restart = () => new ProblemError('search_restart_required');

type Consumer = BookRankWindowCursor['queried']['consumer'];
type Grant = Readonly<{ id: string; index: string; erasureRevision: string; registration: string }>;
type SavedWindow = {
  id: string;
  erasureRevision: string;
  registration: string;
  writerRevision: string;
  parentDigest: string;
  requestDigest: string;
  attempt: string;
  rawDigest: string;
  rawCount: number;
};

export function bookRankParentDigest(parent: string): string {
  return createHash('sha256').update(parent).digest('hex');
}

function rawDigest(hits: readonly DiscoveryEngineHit[]): string {
  return createHash('sha256').update(canonicalize(hits)!).digest('hex');
}

export function newBookRankWindowCursor(consumer: Consumer, consumed: number): BookRankWindowCursor {
  const build = randomUUID();
  return {
    queried: { consumer, snapshot: { kind: 'prepared', observation: `0:${build}`, build, generation: 1n } },
    execution: build,
    consumed,
  };
}

/** Retain the original verified rank only when a current page has an eligible successor. */
export async function adoptBookRankWindow(
  pool: Pool,
  input: Readonly<{
    cursor: BookRankWindowCursor;
    grant: Grant;
    prefix: string;
    attempt: string;
    requestDigest: string;
    parentDigest: string;
    hits: readonly DiscoveryEngineHit[];
    deadline: number;
  }>,
): Promise<void> {
  const { cursor, grant, prefix, attempt, requestDigest, parentDigest, hits, deadline } = input;
  const { queried, execution: build } = cursor;
  const { snapshot, consumer } = queried;
  if (
    snapshot.kind !== 'prepared' ||
    snapshot.observation !== `0:${build}` ||
    snapshot.build !== build ||
    snapshot.generation !== 1n ||
    grant.index !== consumer.physicalTarget
  )
    throw restart();
  const raw = hits.map((hit, rawOrdinal) => ({
    rawOrdinal,
    outputOrdinal: rawOrdinal,
    payload: { hit, owner: { original: hit.key.id, terminal: hit.key.id } },
  }));
  const expiresAt = Date.now() + lifetimeMs;
  const { registration } = grant;
  await withBoundedCommandConnection(
    pool,
    deadline,
    async (client) => {
      await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      let committed = false;
      try {
        await client.query(lockPublicationAdmission, [grant.index]);
        // Erasure can enumerate or fence a window only if its adoption committed before this cut.
        const admission = await client.query(
          'SELECT 1 FROM search.book_rank_admission WHERE singleton AND erasure_revision=$1 FOR SHARE',
          [grant.erasureRevision],
        );
        if (!admission.rowCount || !(await bookRankGrantCurrentForDisclosure(client, grant, grant.erasureRevision)))
          throw restart();
        const {
          rows: [window],
        } = await client.query<{ written: boolean }>(
          `SELECT search.write_book_rank_window($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) AS written`,
          [
            registration,
            grant.index,
            consumer.incarnation,
            encode(consumer),
            build,
            encode(queried),
            encode({ observation: snapshot.observation }),
            encode([]),
            expiresAt,
            grant.id,
            attempt,
            requestDigest,
            parentDigest,
            rawDigest(hits),
            appendPayload(raw),
          ],
        );
        if (!window?.written || !(await retainBookRankWindowExpiry(client, prefix, queried, registration, expiresAt)))
          throw restart();
        if ((await client.query('COMMIT')).command !== 'COMMIT') throw restart();
        committed = true;
      } catch (error) {
        if (
          error instanceof Error &&
          'constraint' in error &&
          error.constraint === 'book_rank_window_grant_id_attempt_key'
        )
          throw restart();
        throw error;
      } finally {
        if (!committed) await client.query('ROLLBACK').catch(() => undefined);
      }
    },
    { isUncertainSettledQueryError: () => true },
  );
}

export async function readCurrentBookRankWindow(
  client: PoolClient,
  { queried, execution, consumed }: BookRankWindowCursor,
  deadline: number,
): Promise<SavedWindow | undefined> {
  const { consumer, snapshot } = queried;
  if (
    snapshot.kind !== 'prepared' ||
    snapshot.generation !== 1n ||
    snapshot.observation !== `0:${execution}` ||
    snapshot.build !== execution ||
    !Number.isInteger(consumed) ||
    consumed < 1 ||
    consumed >= BOOK_RANK_WINDOW_LIMIT
  )
    return;
  const {
    rows: [window],
  } = await client.query<SavedWindow>(
    `SELECT g.id,g.erasure_revision::text AS "erasureRevision",o.registration,
       writer.revision::text AS "writerRevision",
       w.parent_digest AS "parentDigest",w.request_digest AS "requestDigest",w.attempt,
       w.raw_digest AS "rawDigest",w.raw_count AS "rawCount"
     FROM search.book_rank_window w
     JOIN search.public_filter_observation o USING (partition_no,observation)
     JOIN search.book_rank_grant g ON g.id=w.grant_id
     JOIN search.book_rank_admission a ON a.singleton AND a.erasure_revision=g.erasure_revision
     JOIN search.generation_publication_lock writer ON writer.physical_target=g.physical_target
     JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
       (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
     JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(o.partition_no,o.registration)
     JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
     WHERE (w.partition_no,w.observation,o.prepared_build,o.queried,r.consumer)=(0,$1,$2,$3,$4)
       AND (r.physical_target,t.incarnation)=(g.physical_target,g.index_uuid)
       AND (r.physical_target,t.incarnation)=($5,$6)
       AND g.activation_receipt IS NOT NULL AND o.registration=g.publication->>'registration'
       AND o.expires_at>greatest($7::bigint,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
       AND o.prepared_generation=1 AND o.state='open' AND o.consumer_bootstrap IS NULL
       AND r.state='active' AND p.state='active' AND p.segment_state='complete'
       AND p.population_job IS NULL AND p.raw_exhausted AND (p.raw_count,p.output_count)=(w.raw_count,w.raw_count)
       AND w.raw_count>$8`,
    [
      snapshot.observation,
      execution,
      encode(queried),
      encode(consumer),
      consumer.physicalTarget,
      consumer.incarnation,
      Math.ceil(deadline),
      consumed,
    ],
  );
  return window;
}

export function isBookHit(value: unknown, target: string): value is DiscoveryEngineHit {
  if (!value || typeof value !== 'object') return false;
  const hit = value as Partial<DiscoveryEngineHit>;
  return (
    hit.index === target &&
    hit.key?.owner === 'semantic' &&
    hit.key.kind === 'schema:Book' &&
    typeof hit.key.id === 'string' &&
    Number.isInteger(hit.key.route) &&
    routeOf(hit.key.id) === hit.key.route &&
    typeof hit.sourcePosition === 'string' &&
    typeof hit.revision === 'string' &&
    Array.isArray(hit.matched) &&
    hit.matched.every((name) => typeof name === 'string') &&
    Array.isArray(hit.sort) &&
    hit.sort.length > 0 &&
    hit.sort.every((item) => item === null || typeof item === 'string' || Number.isFinite(item))
  );
}

export async function readBookRankWindowHits(client: PoolClient, cursor: BookRankWindowCursor, window: SavedWindow) {
  const replay = await readSegmentReplay(
    (statement, values) => client.query(statement, values),
    { partition: 0, registration: window.registration, build: cursor.execution, generation: 1n },
    0,
    window.rawCount,
  );
  if (replay.rows.length !== window.rawCount) throw restart();
  const hits: DiscoveryEngineHit[] = [];
  const ids = new Set<string>();
  for (const [ordinal, row] of replay.rows.entries()) {
    const hit = row.payload?.hit;
    if (
      row.raw_ordinal !== ordinal ||
      row.output_ordinal !== ordinal ||
      !isBookHit(hit, cursor.queried.consumer.physicalTarget) ||
      row.payload.owner?.original !== hit.key.id ||
      row.payload.owner.terminal !== hit.key.id ||
      ids.has(hit.key.id)
    )
      throw restart();
    hits.push(hit);
    ids.add(hit.key.id);
  }
  if (rawDigest(hits) !== window.rawDigest) throw restart();
  return hits;
}

/** Only use after replaying an exhaustive, authenticated rank. Every raw original,
 * even a consumed or filtered row, must still have its exact settled copy.
 * A history loss or unknown identity writer invalidates the whole window. */
export function retainedBookCopiesSql(source: 'prepared' | 'stock') {
  const coordinates =
    source === 'prepared'
      ? "($10::text,$15::text,issued.publication->'cut',$16::jsonb)"
      : '($4::text,$5::text,stock."originalCut",$19::jsonb)';
  return `EXISTS (
    WITH retained(physical,index_uuid,original,hits) AS (
      VALUES ${coordinates}
    ), allocation AS MATERIALIZED (
      SELECT r.*,g.prefix,g.generation
      FROM retained r
      JOIN search.discovery_generation g ON g.partition_no=0
        AND g.prefix=regexp_replace(r.physical,'discovery-g[1-9][0-9]*$','')
        AND g.generation=substring(r.physical from 'discovery-g([1-9][0-9]*)$')::bigint
        AND g.index_uuid=r.index_uuid AND g.incarnation::text=r.original->>'allocation'
        AND g.state IN ('ready','active','retiring')
      JOIN dbos.workflow_writer_fence_domain d ON d.singleton
        AND (r.original->>'lineage')=(${rankRestoreLineage}||'/book-facets-v1')
      WHERE jsonb_array_length(r.original->'lanes')=4
        AND jsonb_array_length(r.hits) BETWEEN 2 AND ${BOOK_RANK_WINDOW_LIMIT}
        AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=r.physical)
    )
    SELECT FROM allocation a WHERE (
      SELECT count(*) FROM generate_series(0,3) l(lane)
      LEFT JOIN search.public_filter_repair_authority clock ON (clock.physical_target,clock.lane)=(a.physical,l.lane)
      WHERE (a.original->'lanes'->>l.lane)::bigint
        BETWEEN coalesce(clock.book_rank_floor,0) AND coalesce(clock.book_rank_tip,0)
    )=4 AND NOT EXISTS (
      SELECT FROM jsonb_to_recordset(a.hits) h(route integer,id uuid,version text)
      WHERE (SELECT c.settled AND NOT c.deleted AND c.position::text=h.version
          AND c.book_rank_revision<=(a.original->'lanes'->>((h.route/16)%4))::bigint
        FROM search.discovery_copy c
        WHERE (c.route,c.source_id,c.prefix,c.generation,c.kind)=(h.route,h.id,a.prefix,a.generation,'schema:Book')
      ) IS NOT TRUE
    )
  )`;
}

export function retainedBookCopies(hits: readonly DiscoveryEngineHit[]) {
  return JSON.stringify(
    hits.map(({ key, sourcePosition }) => ({ route: key.route, id: key.id, version: sourcePosition })),
  );
}

/** Recheck mutable custody and all original copies on the Source disclosure snapshot. */
export async function bookRankWindowCurrent(
  client: PoolClient,
  {
    cursor,
    window,
    hits,
    deadline,
  }: Readonly<{
    cursor: BookRankWindowCursor;
    window: SavedWindow;
    hits: readonly DiscoveryEngineHit[];
    deadline: number;
  }>,
): Promise<boolean> {
  const { queried, execution } = cursor;
  const { consumer, snapshot } = queried;
  if (snapshot.kind !== 'prepared' || hits.length !== window.rawCount || rawDigest(hits) !== window.rawDigest)
    return false;
  const result = await client.query(
    `SELECT 1 FROM search.book_rank_window w
     JOIN search.public_filter_observation o USING (partition_no,observation)
     JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
       (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
     JOIN search.book_rank_admission a ON a.singleton AND a.erasure_revision=$9
     JOIN search.book_rank_grant issued ON issued.id=w.grant_id AND issued.erasure_revision=a.erasure_revision
       AND (issued.physical_target,issued.index_uuid)=($10,$15) AND issued.activation_receipt IS NOT NULL
     JOIN search.generation_publication_lock writer
       ON (writer.physical_target,writer.revision)=($10,$11)
     WHERE (w.partition_no,w.observation,w.grant_id,w.attempt)=(0,$1,$2,$3)
       AND (w.request_digest,w.parent_digest,w.raw_digest,w.raw_count)=($4,$5,$6,$7)
       AND (o.registration,o.prepared_build,o.prepared_generation,o.queried)=($8,$12,1,$13)
       AND o.expires_at>greatest($14::bigint,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
       AND o.state='open' AND o.consumer_bootstrap IS NULL
       AND p.state='active' AND p.segment_state='complete' AND p.population_job IS NULL
       AND p.raw_exhausted AND (p.raw_count,p.output_count)=(w.raw_count,w.raw_count)
       AND ${retainedBookCopiesSql('prepared')}`,
    [
      snapshot.observation,
      window.id,
      window.attempt,
      window.requestDigest,
      window.parentDigest,
      window.rawDigest,
      window.rawCount,
      window.registration,
      window.erasureRevision,
      consumer.physicalTarget,
      window.writerRevision,
      execution,
      encode(queried),
      Math.ceil(deadline),
      consumer.incarnation,
      retainedBookCopies(hits),
    ],
  );
  return result.rowCount === 1;
}

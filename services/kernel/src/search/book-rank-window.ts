import canonicalize from 'canonicalize';
import { createHash, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { bookRankGrantCurrentForDisclosure } from './book-rank-grant-custody.ts';
import type { BookRankWindowCursor } from './discovery-service.ts';
import type { DiscoveryEngineHit } from './discovery.ts';
import { encode } from './public-filter-codec.ts';
import { insertSegmentRows, readSegmentReplay } from './public-filter-preparation-segment.ts';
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
  stableCut: Readonly<Record<string, unknown>> | null;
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
  if (snapshot.kind !== 'prepared' || grant.index !== consumer.physicalTarget) throw restart();
  const count = hits.length;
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
        const registered = await client.query(
          `SELECT 1 FROM search.public_filter_registration r
         JOIN search.public_filter_target t USING (partition_no,physical_target)
         WHERE (r.partition_no,r.id,r.physical_target,r.consumer,t.incarnation)=(0,$1,$2,$3,$4)
           AND r.state='active'`,
          [registration, grant.index, encode(consumer), consumer.incarnation],
        );
        if (!registered.rowCount) throw restart();
        await client.query(
          `INSERT INTO search.public_filter_prepared
         (partition_no,registration,build,generation,rows,segment_state,raw_count,output_count,raw_exhausted)
         VALUES(0,$1,$2,1,$3,'complete',$4,$4,true)`,
          [registration, build, encode([]), count],
        );
        await client.query(
          `INSERT INTO search.public_filter_observation
         (partition_no,observation,registration,queried,covered,expires_at,state,prepared_build,prepared_generation)
         VALUES(0,$1,$2,$3,$4,$5,'open',$6,1)`,
          [
            snapshot.observation,
            registration,
            encode(queried),
            encode({ observation: snapshot.observation }),
            expiresAt,
            build,
          ],
        );
        const adopted = await client.query(
          `INSERT INTO search.book_rank_window
         (partition_no,observation,grant_id,attempt,request_digest,parent_digest,raw_digest,raw_count)
         VALUES(0,$1,$2,$3,$4,$5,$6,$7) ON CONFLICT (grant_id,attempt) DO NOTHING`,
          [snapshot.observation, grant.id, attempt, requestDigest, parentDigest, rawDigest(hits), count],
        );
        if (
          adopted.rowCount !== 1 ||
          (await insertSegmentRows(
            (statement, values) => client.query(statement, values),
            { partition: 0, registration, build, generation: 1n },
            raw,
          )) !== count ||
          !(await retainBookRankWindowExpiry(client, prefix, queried, registration, expiresAt))
        )
          throw restart();
        if ((await client.query('COMMIT')).command !== 'COMMIT') throw restart();
        committed = true;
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
       w.raw_digest AS "rawDigest",w.raw_count AS "rawCount",
       CASE WHEN search.discovery_book_rank_copy_cut(g.physical_target,g.index_uuid)=g.publication->'cut'
         THEN g.publication->'cut' END AS "stableCut"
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

function isBookHit(value: unknown, target: string): value is DiscoveryEngineHit {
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

/** Recheck mutable custody and the compared cut on the same snapshot as the original Source parent. */
export async function bookRankWindowCutCurrent(
  client: PoolClient,
  {
    cursor,
    window,
    capture,
    current,
    deadline,
  }: Readonly<{
    cursor: BookRankWindowCursor;
    window: SavedWindow;
    capture: string;
    current: Readonly<Record<string, unknown>>;
    deadline: number;
  }>,
): Promise<boolean> {
  const { queried, execution } = cursor;
  const { consumer, snapshot } = queried;
  if (snapshot.kind !== 'prepared') return false;
  // The opening validated the immutable grant. The caller's Source parent proof
  // revalidates the registration and target on this same disclosure snapshot.
  const result = await client.query(
    `SELECT 1 FROM search.book_rank_window w
     JOIN search.public_filter_observation o USING (partition_no,observation)
     JOIN search.public_filter_prepared p ON (p.partition_no,p.registration,p.build,p.generation)=
       (o.partition_no,o.registration,o.prepared_build,o.prepared_generation)
     JOIN search.book_rank_admission a ON a.singleton AND a.erasure_revision=$9
     JOIN search.generation_publication_lock writer
       ON (writer.physical_target,writer.revision)=($10,$11)
     WHERE (w.partition_no,w.observation,w.grant_id,w.attempt)=(0,$1,$2,$3)
       AND (w.request_digest,w.parent_digest,w.raw_digest,w.raw_count)=($4,$5,$6,$7)
       AND (o.registration,o.prepared_build,o.prepared_generation,o.queried)=($8,$12,1,$13)
       AND o.expires_at>greatest($14::bigint,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
       AND o.state='open' AND o.consumer_bootstrap IS NULL
       AND p.state='active' AND p.segment_state='complete' AND p.population_job IS NULL
       AND p.raw_exhausted AND (p.raw_count,p.output_count)=(w.raw_count,w.raw_count)
       AND CASE WHEN $18::jsonb @> '{"scope":true}'::jsonb
         THEN search.discovery_book_rank_registered_cut($10,$15,$16,$17)
         ELSE search.discovery_book_rank_copy_cut($10,$15)
       END=$18::jsonb`,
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
      encode(consumer),
      capture,
      JSON.stringify(current),
    ],
  );
  return result.rowCount === 1;
}

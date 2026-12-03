import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import { settledDiscoveryBookWithdrawalEvidence } from '../semantic/public-filter-discovery-book-withdrawals.ts';
import { absentBookRankFilter, type BookRankFilter } from './discovery-book-rank-filter.ts';

const settleBookWithdrawal = readFileSync(new URL('./discovery-settle-book-withdrawal.sql', import.meta.url), 'utf8');
const publishBookWithdrawal = readFileSync(
  new URL('./discovery-publish-book-withdrawal.sql', import.meta.url),
  'utf8',
).replace('/* discovery-book-withdrawal-evidence */', () => settledDiscoveryBookWithdrawalEvidence);

/** Called under physical writer custody after the Book delete is search-visible. */
export async function settleDiscoveryBookWithdrawal(
  client: Pick<PoolClient, 'query'>,
  { route, id }: { route: number; id: string },
  { prefix, generation, uuid, incarnation }: { prefix: string; generation: number; uuid: string; incarnation: string },
  position: bigint,
): Promise<void> {
  const values = [route, id, prefix, generation, String(position), uuid, incarnation];
  await client.query({
    name: 'search_settle_discovery_book_withdrawal_v1',
    text: settleBookWithdrawal,
    values,
  });
  await client.query({
    name: 'search_publish_discovery_book_withdrawal_v1',
    text: publishBookWithdrawal,
    values,
  });
}

type CopyKey = { route: number; id: string; kind: string };
type CopyTarget = { prefix: string; generation: number };
type DiscoveryCopy = {
  retained: boolean;
  position: string;
  revision: string;
  settled: boolean;
  deleted: boolean;
  bookWriteAttempt: string | null;
};

/** Take the copy high water under the physical writer's existing custody. A refusal
 * returns the original row in the same statement so callers can grade replay exactly. */
export async function retainDiscoveryCopyIntent(
  client: Pick<PoolClient, 'query'>,
  { route, id, kind }: CopyKey,
  { prefix, generation }: CopyTarget,
  {
    position,
    revision,
    deleted,
    repair,
    bookRankFilter,
    bookBirth,
  }: {
    position: bigint;
    revision: bigint;
    deleted: boolean;
    repair: boolean;
    bookRankFilter?: BookRankFilter;
    /** Only the original ordinary relay can nominate its matching source birth. */
    bookBirth?: true;
  },
): Promise<DiscoveryCopy | undefined> {
  const absentBook = kind === 'schema:Book' ? JSON.stringify(absentBookRankFilter) : null;
  const intended =
    kind !== 'schema:Book' ? null : deleted ? absentBook : bookRankFilter ? JSON.stringify(bookRankFilter) : null;
  const { rows } = await client.query<DiscoveryCopy>(
    `WITH intent AS (
       INSERT INTO search.discovery_copy AS copy
         (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_write_attempt,
          book_rank_filter,book_rank_previous_filter)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,
         CASE WHEN $5='schema:Book' AND NOT $8 THEN gen_random_uuid() END, $10::jsonb,
         CASE WHEN $12::boolean THEN (
           SELECT $11::jsonb FROM semantic.subject s CROSS JOIN dbos.workflow_writer_fence_domain restore
           WHERE (s.route,s.subject_id,s.type)=($1,$2,'schema:Book') AND restore.singleton
             AND s.book_birth_lineage=core.subject_retention_store_v1()||'/'||restore.restore_generation::text
             AND NOT EXISTS (
               SELECT FROM search.discovery_copy prior
               WHERE (prior.route,prior.source_id,prior.prefix,prior.generation,prior.kind)=($1,$2,$3,$4,$5))
             AND NOT EXISTS (
               SELECT FROM search.public_filter_repair_authority a
               WHERE (a.physical_target,a.lane)=($3||'discovery-g'||$4::bigint,($1::integer/16)%4) AND a.book_rank_floor>0)
             AND NOT EXISTS (
               SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$3||'discovery-g'||$4::bigint)
         ) END)
       ON CONFLICT(route,source_id,prefix,generation,kind) DO UPDATE
       SET position=EXCLUDED.position,revision=GREATEST(copy.revision,EXCLUDED.revision),
           deleted=EXCLUDED.deleted,settled=false,book_withdrawal_epoch=NULL,book_withdrawal_position=NULL,
           book_withdrawal_revision=NULL,book_withdrawal_command=NULL,
           book_write_attempt=EXCLUDED.book_write_attempt,
           book_rank_filter=EXCLUDED.book_rank_filter,
           book_rank_previous_filter=CASE
             WHEN copy.settled THEN CASE WHEN copy.deleted THEN $11::jsonb ELSE copy.book_rank_filter END
             WHEN copy.position=EXCLUDED.position AND copy.deleted=EXCLUDED.deleted
               AND copy.book_rank_filter=EXCLUDED.book_rank_filter THEN copy.book_rank_previous_filter
             ELSE NULL
           END
       WHERE copy.position<=EXCLUDED.position
         AND (EXCLUDED.revision=0 OR copy.revision<=EXCLUDED.revision)
         AND (copy.position<>EXCLUDED.position OR NOT copy.deleted OR EXCLUDED.deleted)
         AND (copy.position<>EXCLUDED.position OR NOT copy.settled OR $9::boolean)
       RETURNING true AS retained,position::text,revision::text,settled,deleted,book_write_attempt::text AS "bookWriteAttempt"
     )
     SELECT * FROM intent
     UNION ALL
     SELECT false,position::text,revision::text,settled,deleted,NULL::text FROM search.discovery_copy
     WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,$5)
       AND NOT EXISTS (SELECT FROM intent)`,
    [
      route,
      id,
      prefix,
      generation,
      kind,
      String(position),
      String(revision),
      deleted,
      repair,
      intended,
      absentBook,
      kind === 'schema:Book' && !deleted && !repair && bookBirth === true,
    ],
  );
  return rows[0];
}

/** The caller holds physical writer custody and has qualified the visible effect.
 * A later Book intent can reuse the external version, so match its exact attempt. */
export async function settleDiscoveryCopyIntent(
  client: Pick<PoolClient, 'query'>,
  { route, id, kind }: CopyKey,
  { prefix, generation }: CopyTarget,
  position: bigint,
  bookWriteAttempt: string | null,
): Promise<boolean> {
  const result = await client.query(
    `UPDATE search.discovery_copy SET settled=true
     WHERE (route,source_id,prefix,generation,kind,position)=($1,$2,$3,$4,$5,$6)
       AND NOT settled
       AND (kind <> 'schema:Book' OR book_write_attempt=$7::uuid)`,
    [route, id, prefix, generation, kind, String(position), bookWriteAttempt],
  );
  return result.rowCount === 1;
}

/** Settle a verified birth batch only when every Book still has its original write attempt. */
export async function settleDiscoveryBookBirthIntents(
  client: Pick<PoolClient, 'query'>,
  { prefix, generation }: CopyTarget,
  entries: readonly { key: Pick<CopyKey, 'route' | 'id'>; version: bigint; bookWriteAttempt: string | null }[],
): Promise<boolean> {
  const input = entries.map(({ key, version, bookWriteAttempt }) => ({
    route: key.route,
    source_id: key.id,
    position: String(version),
    attempt: bookWriteAttempt,
  }));
  const result = await client.query({
    name: 'search_settle_discovery_book_births_v1',
    text: `WITH requested AS MATERIALIZED (
      SELECT * FROM jsonb_to_recordset($3::jsonb) AS i(route integer,source_id uuid,position bigint,attempt uuid)
    ), locked AS MATERIALIZED (
      SELECT c.route,c.source_id FROM requested i JOIN search.discovery_copy c
        ON (c.route,c.source_id,c.prefix,c.generation,c.kind)=(i.route,i.source_id,$1,$2,'schema:Book')
      WHERE NOT c.deleted AND NOT c.settled AND (c.position,c.book_write_attempt)=(i.position,i.attempt)
      ORDER BY c.route,c.source_id FOR UPDATE OF c
    ), complete AS (
      SELECT count(DISTINCT (route,source_id))=(SELECT count(*) FROM requested) AS matched FROM locked
    )
    UPDATE search.discovery_copy c SET settled=true FROM locked l CROSS JOIN complete
    WHERE complete.matched AND (c.route,c.source_id,c.prefix,c.generation,c.kind)=(l.route,l.source_id,$1,$2,'schema:Book')`,
    values: [prefix, generation, JSON.stringify(input)],
  });
  return result.rowCount === entries.length;
}

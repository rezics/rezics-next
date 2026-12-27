import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import { settledDiscoveryBookWithdrawalEvidence } from '../semantic/public-filter-discovery-book-withdrawals.ts';
import { absentBookRankFilter, type BookRankFilter } from './discovery-book-rank-filter.ts';

const settleBookWithdrawal = readFileSync(new URL('./discovery-settle-book-withdrawal.sql', import.meta.url), 'utf8');
const publishBookWithdrawal = readFileSync(
  new URL('./discovery-publish-book-withdrawal.sql-fragment', import.meta.url),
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

const originalBookHadNoPreviousFilter = `EXISTS (
  SELECT FROM semantic.subject s CROSS JOIN dbos.workflow_writer_fence_domain restore
  WHERE (s.route,s.subject_id,s.type)=(b.route,b.source_id,'schema:Book') AND restore.singleton
    AND s.book_birth_lineage=core.subject_retention_store_v1()||'/'||restore.restore_generation::text
) AND NOT EXISTS (
  SELECT FROM search.public_filter_repair_authority a
  WHERE (a.physical_target,a.lane)=(b.physical_target,(b.route/16)%4) AND a.book_rank_floor>0
) AND NOT EXISTS (
  SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=b.physical_target
)`;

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
    creditReplay,
  }: {
    position: bigint;
    revision: bigint;
    deleted: boolean;
    repair: boolean;
    bookRankFilter?: BookRankFilter;
    /** Only the original ordinary relay can nominate its matching source birth. */
    bookBirth?: true;
    /** Inspect an existing equal Book attempt without updating it. Only the inspected attempt can be retried. */
    creditReplay?: 'inspect' | { retry: string };
  },
): Promise<DiscoveryCopy | undefined> {
  if (creditReplay && (kind !== 'schema:Book' || deleted || repair || bookBirth || revision !== 0n))
    throw new TypeError('Credit replay requires an ordinary positive Book');
  const absentBook = kind === 'schema:Book' ? JSON.stringify(absentBookRankFilter) : null;
  const intended =
    kind !== 'schema:Book' ? null : deleted ? absentBook : bookRankFilter ? JSON.stringify(bookRankFilter) : null;
  // Keep the ordinary statement and its twelve parameters unchanged. Only the retry
  // binds a thirteenth value. Reusing the old attempt in an UPDATE would clear it.
  const retry = typeof creditReplay === 'object' ? creditReplay.retry : undefined;
  const condition =
    creditReplay === 'inspect'
      ? ' AND copy.position<>EXCLUDED.position'
      : retry !== undefined
        ? ' AND copy.position=EXCLUDED.position AND copy.book_write_attempt=$13::uuid'
        : '';
  const refusedAttempt =
    creditReplay === 'inspect'
      ? 'CASE WHEN position=$6 AND NOT settled AND NOT deleted AND revision=0 THEN book_write_attempt::text END'
      : 'NULL::text';
  const { rows } = await client.query<DiscoveryCopy>(
    `WITH intent AS (
       INSERT INTO search.discovery_copy AS copy
         (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_write_attempt,
          book_rank_filter,book_rank_previous_filter)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,
         CASE WHEN $5='schema:Book' AND NOT $8 THEN gen_random_uuid() END, $10::jsonb,
         CASE WHEN $12::boolean THEN (
           SELECT $11::jsonb FROM (VALUES ($1::integer,$2::uuid,$3||'discovery-g'||$4::bigint))
             b(route,source_id,physical_target)
           WHERE ${originalBookHadNoPreviousFilter} AND NOT EXISTS (
               SELECT FROM search.discovery_copy prior
               WHERE (prior.route,prior.source_id,prior.prefix,prior.generation,prior.kind)=($1,$2,$3,$4,$5))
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
         AND (copy.position<>EXCLUDED.position OR NOT copy.settled OR $9::boolean)${condition}
       RETURNING true AS retained,position::text,revision::text,settled,deleted,book_write_attempt::text AS "bookWriteAttempt"
     )
     SELECT * FROM intent
     UNION ALL
     SELECT false,position::text,revision::text,settled,deleted,${refusedAttempt} FROM search.discovery_copy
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
      ...(retry !== undefined ? [retry] : []),
    ],
  );
  return rows[0];
}

export type BookBirthIntent = {
  key: Pick<CopyKey, 'route' | 'id'>;
  position: bigint;
  rankFilter: BookRankFilter;
};

/** Insert first intents under the existing physical and home custody. Prior copies
 * need the ordinary high-water and exact replay checks, with zero group mutations. */
export async function retainFreshDiscoveryBooks(
  client: Pick<PoolClient, 'query'>,
  { prefix, generation }: CopyTarget,
  births: readonly BookBirthIntent[],
  source: 'birth' | 'population',
): Promise<ReadonlyMap<string, string> | undefined> {
  const input = births.map(({ key, position, rankFilter }) => ({
    route: key.route,
    source_id: key.id,
    position: String(position),
    rank_filter: rankFilter,
  }));
  const { rows } = await client.query<{
    admitted: boolean;
    attempts: { id: string; attempt: string; position: string }[];
  }>({
    name: 'search_retain_fresh_discovery_books_v3',
    text: `WITH requested AS MATERIALIZED (
      SELECT i.*,$1||'discovery-g'||$2::bigint AS physical_target
      FROM jsonb_to_recordset($3::jsonb) i(route integer,source_id uuid,position bigint,rank_filter jsonb)
    ), fresh AS MATERIALIZED (
      -- A current copy is a singleton by the complete copy primary key.
      -- Keep absence tied to that key even when a generation is growing.
      SELECT b.* FROM requested b WHERE (
        SELECT 1 FROM search.discovery_copy p
        WHERE (p.route,p.source_id,p.prefix,p.generation,p.kind)=(b.route,b.source_id,$1,$2,'schema:Book')
        LIMIT 1
      ) IS NULL
    ), lanes AS (
      SELECT DISTINCT (route/16)%4 AS lane FROM fresh
      WHERE (SELECT count(*) FROM fresh)=(SELECT count(*) FROM requested)
    ), authority AS MATERIALIZED (
      SELECT a.lane,a.book_rank_floor FROM search.public_filter_repair_authority a JOIN lanes USING (lane)
      WHERE $5::boolean AND a.physical_target=$1||'discovery-g'||$2::bigint
      ORDER BY a.lane FOR NO KEY UPDATE OF a NOWAIT
    ), admission AS (
      SELECT (SELECT count(*) FROM lanes)>0
        AND ((SELECT count(*) FROM lanes)=1 OR (SELECT count(*) FROM lanes)=(SELECT count(*) FROM authority))
        AS admitted
    ), retained AS (
      INSERT INTO search.discovery_copy
        (route,source_id,prefix,generation,kind,position,book_write_attempt,book_rank_filter,book_rank_previous_filter)
      SELECT b.route,b.source_id,$1,$2,'schema:Book',b.position,gen_random_uuid(),b.rank_filter,
        CASE WHEN $5::boolean AND COALESCE(a.book_rank_floor,0)=0 AND ${originalBookHadNoPreviousFilter} THEN $4::jsonb END
      FROM fresh b LEFT JOIN authority a ON a.lane=(b.route/16)%4
      WHERE (SELECT admitted FROM admission)
      ORDER BY (b.route/16)%4,b.route,b.source_id
      ON CONFLICT (route,source_id,prefix,generation,kind) DO NOTHING
      RETURNING source_id::text AS id,book_write_attempt::text AS attempt,position::text AS position
    )
    SELECT admitted,COALESCE((SELECT jsonb_agg(to_jsonb(r)) FROM retained r),'[]'::jsonb) AS attempts
    FROM admission`,
    values: [prefix, generation, JSON.stringify(input), JSON.stringify(absentBookRankFilter), source === 'birth'],
  });
  const receipt = rows[0];
  if (receipt?.admitted === false && receipt.attempts.length === 0) return undefined;
  if (receipt?.admitted !== true || receipt.attempts.length !== births.length)
    throw new Error('Discovery Book intent receipt is incomplete');
  const attempts = new Map(receipt.attempts.map((entry) => [entry.id, entry]));
  return new Map(
    input.map(({ source_id, position }) => {
      const entry = attempts.get(source_id);
      if (entry?.position !== position || !entry.attempt) throw new Error('Discovery Book intent receipt changed');
      return [source_id, entry.attempt];
    }),
  );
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

export type BookCopySettlement = {
  key: Pick<CopyKey, 'route' | 'id'>;
  version: bigint;
  bookWriteAttempt: string | null;
  /** Present only when the acknowledged write is also the exact search-visible winner. */
  visibleWrite?: { sequence: number; primaryTerm: number; indexUuid: string; allocation: string };
};

/** Settle each home only when all of its copies still have their original attempts.
 * The caller holds physical writer custody and has qualified the visible copies. */
export async function settleDiscoveryBookCopyGroups(
  client: Pick<PoolClient, 'query'>,
  { prefix, generation }: CopyTarget,
  groups: readonly (readonly BookCopySettlement[])[],
): Promise<ReadonlySet<number>> {
  const input = groups.flatMap((entries, group_no) =>
    entries.map(({ key, version, bookWriteAttempt, visibleWrite }) => ({
      group_no,
      route: key.route,
      source_id: key.id,
      position: String(version),
      attempt: bookWriteAttempt,
      ...(visibleWrite && {
        write_sequence: visibleWrite.sequence,
        write_term: visibleWrite.primaryTerm,
        write_index_uuid: visibleWrite.indexUuid,
        write_allocation: visibleWrite.allocation,
      }),
    })),
  );
  if (input.length === 0) return new Set();
  // Copy triggers update shared rank lanes. Lock participating lanes in order before updating
  // any copies across homes, while a single-home command keeps the original trigger lock path.
  const { rows } = await client.query<{ group_no: number }>({
    name: 'search_settle_discovery_book_copy_groups_v2',
    text: `WITH requested AS MATERIALIZED (
      SELECT * FROM jsonb_to_recordset($3::jsonb) AS i(
        group_no integer,route integer,source_id uuid,position bigint,attempt uuid,
        write_sequence bigint,write_term bigint,write_index_uuid text,write_allocation uuid)
    ), unique_keys AS (
      SELECT route,source_id FROM requested GROUP BY route,source_id HAVING count(*)=1
    ), locked AS MATERIALIZED (
      SELECT i.group_no,c.route,c.source_id,i.write_sequence,i.write_term,i.write_index_uuid,i.write_allocation
      FROM requested i JOIN unique_keys u USING (route,source_id)
      JOIN search.discovery_copy c
        ON (c.route,c.source_id,c.prefix,c.generation,c.kind)=(i.route,i.source_id,$1,$2,'schema:Book')
      WHERE NOT c.deleted AND NOT c.settled AND (c.position,c.book_write_attempt)=(i.position,i.attempt)
      ORDER BY c.route,c.source_id FOR UPDATE OF c
    ), complete AS (
      SELECT r.group_no FROM (SELECT group_no,count(*) AS size FROM requested GROUP BY group_no) r
      JOIN (SELECT group_no,count(*) AS size FROM locked GROUP BY group_no) l USING (group_no,size)
    ), eligible AS MATERIALIZED (
      SELECT l.* FROM locked l JOIN complete USING (group_no)
    ), lanes AS (
      SELECT DISTINCT (route/16)%4 AS lane FROM eligible
      WHERE (SELECT count(DISTINCT group_no) FROM eligible)>1
    ), authority AS MATERIALIZED (
      SELECT a.lane FROM search.public_filter_repair_authority a JOIN lanes USING (lane)
      WHERE a.physical_target=$1||'discovery-g'||$2::bigint
      ORDER BY a.lane FOR NO KEY UPDATE OF a
    ), applied AS (
      UPDATE search.discovery_copy c SET settled=true,
        (book_write_sequence,book_write_primary_term,book_write_index_uuid,book_write_allocation)=
        (e.write_sequence,e.write_term,e.write_index_uuid,e.write_allocation) FROM eligible e
      WHERE (c.route,c.source_id,c.prefix,c.generation,c.kind)=(e.route,e.source_id,$1,$2,'schema:Book')
        AND (SELECT count(*) FROM authority)=(SELECT count(*) FROM lanes)
      RETURNING e.group_no
    )
    SELECT DISTINCT group_no FROM applied`,
    values: [prefix, generation, JSON.stringify(input)],
  });
  return new Set(rows.map(({ group_no }) => group_no));
}

export async function settleDiscoveryBookCopyIntents(
  client: Pick<PoolClient, 'query'>,
  target: CopyTarget,
  entries: readonly BookCopySettlement[],
): Promise<boolean> {
  return entries.length === 0 || (await settleDiscoveryBookCopyGroups(client, target, [entries])).has(0);
}

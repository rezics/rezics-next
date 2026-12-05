import type { PoolClient } from 'pg';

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
  { position, revision, deleted, repair }: { position: bigint; revision: bigint; deleted: boolean; repair: boolean },
): Promise<DiscoveryCopy | undefined> {
  const { rows } = await client.query<DiscoveryCopy>(
    `WITH intent AS (
       INSERT INTO search.discovery_copy AS copy
         (route,source_id,prefix,generation,kind,position,revision,deleted,settled,book_write_attempt)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false,
         CASE WHEN $5='schema:Book' AND NOT $8 THEN gen_random_uuid() END)
       ON CONFLICT(route,source_id,prefix,generation,kind) DO UPDATE
       SET position=EXCLUDED.position,revision=GREATEST(copy.revision,EXCLUDED.revision),
           deleted=EXCLUDED.deleted,settled=false,book_write_attempt=EXCLUDED.book_write_attempt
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
    [route, id, prefix, generation, kind, String(position), String(revision), deleted, repair],
  );
  return rows[0];
}

export type BookCopySettlement = {
  key: Pick<CopyKey, 'route' | 'id'>;
  version: bigint;
  bookWriteAttempt: string | null;
};

/** Settle each home only when all of its copies still have their original attempts.
 * The caller holds physical writer custody and has qualified the visible copies. */
export async function settleDiscoveryBookCopyGroups(
  client: Pick<PoolClient, 'query'>,
  { prefix, generation }: CopyTarget,
  groups: readonly (readonly BookCopySettlement[])[],
): Promise<ReadonlySet<number>> {
  const input = groups.flatMap((entries, group_no) =>
    entries.map(({ key, version, bookWriteAttempt }) => ({
      group_no,
      route: key.route,
      source_id: key.id,
      position: String(version),
      attempt: bookWriteAttempt,
    })),
  );
  if (input.length === 0) return new Set();
  // Copy triggers update shared rank lanes. Lock participating lanes in order before updating
  // any copies across homes, while a single-home command keeps the original trigger lock path.
  const { rows } = await client.query<{ group_no: number }>({
    name: 'search_settle_discovery_book_copy_groups_v1',
    text: `WITH requested AS MATERIALIZED (
      SELECT * FROM jsonb_to_recordset($3::jsonb) AS i(
        group_no integer,route integer,source_id uuid,position bigint,attempt uuid)
    ), unique_keys AS (
      SELECT route,source_id FROM requested GROUP BY route,source_id HAVING count(*)=1
    ), locked AS MATERIALIZED (
      SELECT i.group_no,c.route,c.source_id FROM requested i JOIN unique_keys u USING (route,source_id)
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
      UPDATE search.discovery_copy c SET settled=true FROM eligible e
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

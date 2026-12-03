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
/** Settle verified Book copies only when every copy still has its original write attempt. */
export async function settleDiscoveryBookCopyIntents(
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
    name: 'search_settle_discovery_book_copies_v1',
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

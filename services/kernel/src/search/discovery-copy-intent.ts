import { readFileSync } from 'node:fs';
import type { PoolClient } from 'pg';
import { settledDiscoveryBookWithdrawalEvidence } from '../semantic/public-filter-discovery-book-withdrawals.ts';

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

type DiscoveryCopy = {
  retained: boolean;
  position: string;
  revision: string;
  settled: boolean;
  deleted: boolean;
};

/** Take the copy high water under the physical writer's existing custody. A refusal
 * returns the original row in the same statement so callers can grade replay exactly. */
export async function retainDiscoveryCopyIntent(
  client: Pick<PoolClient, 'query'>,
  { route, id, kind }: { route: number; id: string; kind: string },
  { prefix, generation }: { prefix: string; generation: number },
  { position, revision, deleted, repair }: { position: bigint; revision: bigint; deleted: boolean; repair: boolean },
): Promise<DiscoveryCopy | undefined> {
  const { rows } = await client.query<DiscoveryCopy>(
    `WITH intent AS (
       INSERT INTO search.discovery_copy AS copy
         (route,source_id,prefix,generation,kind,position,revision,deleted,settled)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,false)
       ON CONFLICT(route,source_id,prefix,generation,kind) DO UPDATE
       SET position=EXCLUDED.position,revision=GREATEST(copy.revision,EXCLUDED.revision),
           deleted=EXCLUDED.deleted,settled=false,book_withdrawal_epoch=NULL,book_withdrawal_position=NULL,
           book_withdrawal_revision=NULL,book_withdrawal_command=NULL
       WHERE copy.position<=EXCLUDED.position
         AND (EXCLUDED.revision=0 OR copy.revision<=EXCLUDED.revision)
         AND (copy.position<>EXCLUDED.position OR NOT copy.deleted OR EXCLUDED.deleted)
         AND (copy.position<>EXCLUDED.position OR NOT copy.settled OR $9::boolean)
       RETURNING true AS retained,position::text,revision::text,settled,deleted
     )
     SELECT * FROM intent
     UNION ALL
     SELECT false,position::text,revision::text,settled,deleted FROM search.discovery_copy
     WHERE (route,source_id,prefix,generation,kind)=($1,$2,$3,$4,$5)
       AND NOT EXISTS (SELECT FROM intent)`,
    [route, id, prefix, generation, kind, String(position), String(revision), deleted, repair],
  );
  return rows[0];
}

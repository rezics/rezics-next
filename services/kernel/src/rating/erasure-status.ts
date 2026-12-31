import type { RatingCapabilities } from './contract/capabilities.ts';
import type { Pool, PoolClient } from 'pg';
import { currentCommand, noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withConnection } from '../database/pool.ts';
import lockHome from './erasure-home.sql';
import readStatus from './erasure-status-read.sql';
import acknowledgePage from './erasure-status-ack.sql';

export type RatingErasureStatus = { done: boolean; hadVotes: boolean };

/** One status statement with only indexed existence probes in the voter's partition. */
export async function readRatingErasureDone(deps: { pool: Pool }, accountId: string): Promise<RatingErasureStatus> {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid rating erasure account');
  const row = await withConnection(deps.pool, (client) => readStatus.run(client, { route, voter_id: accountId }));
  if (!row) throw new Error('Rating erasure status returned no result');
  return { done: row.done, hadVotes: row.hadVotes };
}

/** Community checks in its receiving command. Native Access checks a raw
 * PostgreSQL transaction on the selected controller row. Both paths lock
 * the active account home, current transition and routing generation. */
export function verifyRatingErasureDone(tx: CommandTransaction, accountId: string): Promise<RatingErasureStatus>;
export function verifyRatingErasureDone(
  tx: PoolClient,
  accountId: string,
  source: 'native-access',
): Promise<RatingErasureStatus>;
export async function verifyRatingErasureDone(
  tx: CommandTransaction,
  accountId: string,
  source?: 'native-access',
): Promise<RatingErasureStatus> {
  const route = routeOf(accountId);
  if (route === null || (source !== 'native-access' && currentCommand(tx).partition !== partitionOf(route)))
    throw new TypeError('Invalid rating erasure receipt partition');
  const key = { route, voter_id: accountId };
  const home = await lockHome.run(tx, key);
  if (home?.nextPartition !== 4096) return { done: false, hadVotes: false };
  const row = await readStatus.run(tx, key);
  if (!row || row.hadVotes !== home.hadVotes) throw new Error('Rating erasure witness changed');
  return { done: row.done, hadVotes: row.hadVotes };
}

/** Called only after every target-partition command for this page has committed. */
export async function acknowledgeRatingErasurePage(
  pool: Pool,
  voterId: string,
  pageId: string,
  capabilities?: RatingCapabilities,
): Promise<void> {
  const route = routeOf(voterId);
  if (route === null || routeOf(pageId) === null) throw new TypeError('Invalid rating erasure page');
  const outcome = await (capabilities?.command ?? runCommand)(
    pool,
    { maintenance: true, partition: partitionOf(route) },
    async (tx) => {
      const removed = await acknowledgePage.run(tx, { route, voter_id: voterId, page_id: pageId });
      if (removed === null) return noEffect(null);
      return {
        value: null,
        events: [{ type: 'com.rezics.rating.erasure-page.applied.v1', subject: voterId, data: { voterId, pageId } }],
      };
    },
  );
  if (!outcome) throw new Error('Voter partition is unavailable while acknowledging rating erasure');
}

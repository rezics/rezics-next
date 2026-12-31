import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partyPartition } from './party-partition.ts';
import late from './account-erasure-late.sql';
import coverage from './account-erasure-coverage.sql';

/** Minimized sources lose the account before their late acknowledgement.
 * Reopen only an exact, still outstanding locator for the same native barrier. */
export async function lateOwners(pool: Pool, ownerRoute: number, locator: string, max = 1) {
  return partyPartition(pool, ownerRoute, async (client) => {
    const placement = await client.query<{ ready: boolean }>(coverage.sql);
    if (!placement.rows[0]?.ready) throw new Error('Late erasure requires complete partition coverage');
    const result = await client.query<{ account_id: string }>(late.sql, nativeQueryValues(late, { locator }));
    if (result.rows.length > max) throw new Error('Ambiguous late Content locator');
    return result.rows.map((row) => row.account_id);
  });
}

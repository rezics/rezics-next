import type { PoolClient } from 'pg';

/** Erase the version 1 grant and its linked correction in the caller's fenced transaction. */
export async function eraseContributionTrackV1(client: Pick<PoolClient, 'query'>, accountId: string): Promise<void> {
  await client.query(
    "DELETE FROM progression.xp_entry WHERE account_id = $1 AND track = 'contribution' AND version = 1",
    [accountId],
  );
}

import type { PoolClient } from 'pg';
import { partitionOf, routeOf } from '../../route/route.ts';

/** Lock the private Achievement write's native account homes on the caller's transaction. */
export async function lockNativeAchievementAccounts(
  transaction: Pick<PoolClient, 'query'>,
  { node, accountIds }: Readonly<{ node: string; accountIds: readonly string[] }>,
): Promise<'allowed' | 'denied' | 'unavailable'> {
  if (accountIds.length < 1 || accountIds.length > 2 || !node.trim() || node.length > 255)
    throw new TypeError('Invalid native Achievement account admission');
  const keys: { id: string; route: number }[] = [];
  for (const id of [...new Set(accountIds.map((accountId) => accountId.toLowerCase()))]) {
    const route = routeOf(id);
    if (route === null) return 'denied';
    keys.push({ id, route });
  }
  keys.sort((left, right) => left.route - right.route || left.id.localeCompare(right.id));

  // Partition locks precede account locks in native lifecycle and grant commands.
  const homes = [...new Set([0, ...keys.map(({ route }) => partitionOf(route))])];
  const locked = await transaction.query(
    `SELECT partition_no FROM core.partition
     WHERE partition_no = ANY($1::integer[]) AND node = $2 AND write_state = 'active'
     ORDER BY partition_no FOR SHARE`,
    [homes, node],
  );
  if (locked.rows.length !== homes.length) return 'unavailable';

  for (const { id, route } of keys) {
    const account = await transaction.query<{ state: string; fenced: boolean }>(
      `SELECT state, authn_fenced AS fenced FROM access.account
       WHERE route = $1 AND account_id = $2 FOR SHARE`,
      [route, id],
    );
    const current = account.rows[0];
    if (current?.state !== 'active' || current.fenced) return 'denied';
  }
  return 'allowed';
}

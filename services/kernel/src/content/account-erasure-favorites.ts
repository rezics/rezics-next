import type { Pool } from 'pg';
import { noEffect, runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { markAccountErasureFound } from './account-erasure-progress.ts';
import { lockErasureFence } from './erasure-fence.ts';

const pageSize = 50;

export async function eraseAccountFavoritesPage(pool: Pool, accountId: string) {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid Content favorite account');

  const { value } = await runCommand(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
    if (!(await lockErasureFence(tx, accountId))) throw new Error('Favorite erasure requires a closed fence');

    // Once the fence closes, the owner prefix shrinks with each committed page.
    const { rowCount } = await tx.query(
      `WITH page AS MATERIALIZED (
         SELECT favorite_id FROM content.favorite
         WHERE route=$1 AND account_id=$2
         ORDER BY favorite_id LIMIT $3
       )
       DELETE FROM content.favorite AS favorite USING page
       WHERE favorite.route=$1 AND favorite.account_id=$2 AND favorite.favorite_id=page.favorite_id`,
      [route, accountId, pageSize],
    );
    if (rowCount) await markAccountErasureFound(tx, accountId, 'content');
    return noEffect(rowCount ?? 0);
  });
  return { removed: value, more: value === pageSize };
}

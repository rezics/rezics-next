import type { Pool } from 'pg';
import { CommandUnavailableError } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { categoryId } from './realm-category-derivation.ts';
import { REALM_CATEGORY_KEYS, type RealmCategory } from './realm-categories.ts';

type RealmCategoryIdentity = Readonly<{ id: string; realmId: string; key: RealmCategory }>;

/** Verify a stored identity. The caller owns current Realm and Subject disclosure. */
export async function readRealmCategoryById(
  pool: Pool,
  id: string,
  deadline: number,
): Promise<RealmCategoryIdentity | null> {
  const route = routeOf(id);
  if (route === null) return null;
  return withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    const partitionNo = partitionOf(route);
    const partition = await readPartition(client, partitionNo);
    if (!partition || partition.writeState === 'moved') throw new CommandUnavailableError('moved', partitionNo);
    const result = await client.query<RealmCategoryIdentity>(
      `SELECT category_id AS id, realm_id AS "realmId", category_key AS key
       FROM community.realm_category WHERE route = $1 AND category_id = $2`,
      [route, id],
    );
    const category = result.rows[0];
    if (!category || !REALM_CATEGORY_KEYS.includes(category.key) || routeOf(category.realmId) !== route) return null;
    return categoryId(category.realmId, category.key, route) === id ? category : null;
  });
}

export async function readRealmCategoryIdentity(
  pool: Pool,
  realmId: string,
  key: RealmCategory,
  deadline: number,
): Promise<RealmCategoryIdentity | null> {
  const route = routeOf(realmId);
  if (route === null || !REALM_CATEGORY_KEYS.includes(key)) return null;
  const value = await readRealmCategoryById(pool, categoryId(realmId, key, route), deadline);
  return value?.realmId === realmId && value.key === key ? value : null;
}

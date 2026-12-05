import type { Pool } from 'pg';
import { CommandUnavailableError, type CommandTransaction } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import { derivedId, partitionOf, routeOf } from '../route/route.ts';
import { REALM_CHARACTERS_CATEGORY, type RealmCategory } from './realm-categories.ts';

type RealmCategoryIdentity = Readonly<{ id: string; realmId: string; key: RealmCategory }>;

function categoryId(realmId: string, key: RealmCategory, route: number) {
  return derivedId(realmId, `realm-category:${key}`, route);
}

export async function createRealmCategories(tx: CommandTransaction, realm: Readonly<{ route: number; id: string }>) {
  await tx.query(
    'INSERT INTO community.realm_category (route, category_id, realm_id, category_key) VALUES ($1, $2, $3, $4)',
    [realm.route, categoryId(realm.id, REALM_CHARACTERS_CATEGORY, realm.route), realm.id, REALM_CHARACTERS_CATEGORY],
  );
}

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
    return result.rows[0] ?? null;
  });
}

export async function readRealmCategoryIdentity(
  pool: Pool,
  realmId: string,
  key: RealmCategory,
  deadline: number,
): Promise<RealmCategoryIdentity | null> {
  const route = routeOf(realmId);
  if (route === null) return null;
  const value = await readRealmCategoryById(pool, categoryId(realmId, key, route), deadline);
  return value?.realmId === realmId && value.key === key ? value : null;
}

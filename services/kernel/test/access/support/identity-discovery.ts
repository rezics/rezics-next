import { expect } from 'bun:test';
import type { Pool } from 'pg';
import { discoverErasurePage } from '../../../src/access/erasure-progress.ts';
import { routeOf } from '../../../src/route/route.ts';

/** Run only after the owning fixture has finished using its account.
 * A genuine deferred receipt cannot be seeded as a bare inventory row. */
export async function expectIdentityDiscovery(
  pool: Pool,
  accountId: string,
  store: string,
  role: string,
  key: string[],
) {
  await pool.query(
    `INSERT INTO access.erasure(route,account_id,version,at) VALUES ($1,$2,1,now())
     ON CONFLICT (route,account_id) DO NOTHING`,
    [routeOf(accountId), accountId],
  );
  const read = (page: number) => discoverErasurePage(pool, { accountId, store, role, page });
  const first = await read(0);
  const found = first.done ? first : await read(1);
  expect(found.keys).toContainEqual(key);
  expect(found.done).toBe(true);
  expect(await read(found.page)).toEqual(found);
}

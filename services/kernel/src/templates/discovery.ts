import type { PoolClient } from 'pg';
import { readNativeAccountStates } from '../access/account-authority.ts';
import pageKeys from './discovery-page.sql';
import currentTemplates from './discovery-read.sql';
import emptyHomes from './discovery-empty.sql';

const firstId = '00000000-0000-0000-0000-000000000000';

type Key = Readonly<{ route: number; id: string }>;

/** Keep the raw frontier independent of later owner withdrawals. */
export function readTemplateKeys(client: PoolClient, partition: number, after: Key | null, size: number) {
  return pageKeys.run(client, {
    home: partition,
    after_route: after?.route ?? partition * 16,
    after_id: after?.id ?? firstId,
    size,
  });
}

/** Both reads use the caller's snapshot. Validate every routed row before filtering inactive owners. */
export async function readPublishedTemplates(client: PoolClient, keys: readonly Key[]) {
  const rows = await currentTemplates.run(client, { routes: keys.map((k) => k.route), ids: keys.map((k) => k.id) });
  const owners = [...new Set(rows.map((row) => row.ownerId))];
  const active = new Set<string>();
  if (owners.length) {
    for (const owner of await readNativeAccountStates(client, owners)) {
      if (owner.state === 'active' && owner.fenced === false) active.add(owner.id);
    }
  }
  return { rows, active };
}

export async function readEmptyTemplatePages(
  client: PoolClient,
  homes: readonly number[],
  stamps: ReadonlyMap<number, bigint>,
) {
  const rows = await emptyHomes.run(client, { homes: [...homes] });
  const pages = new Map<number, { position: bigint }>();
  for (const { home } of rows) {
    if (home === null || !stamps.has(home)) throw new TypeError('Invalid template home observation');
    pages.set(home, { position: stamps.get(home)! });
  }
  return pages;
}

import type { Pool } from 'pg';
import { accessCheck } from './domain-ports.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { discoveryReadLifetimeOptions } from './discovery-read-options.ts';
import { realmReadEligibility } from './realm-read.ts';
import read from './discovery-source-read.sql';

/** Original qualification evidence only. This is not a current disclosure/fence decision. */
export type RealmDiscoveryBinding = Readonly<{
  realmId: string;
  realmEpoch: string;
}>;

/** Released exact Realm reads at the originating command's T. Anonymous
 * Access checks are independent of the initiating account's grants/membership.
 * Never call while holding a source command transaction or another home.
 */
export async function prepareRealmDiscoverySource(
  deps: Readonly<{ pool: Pool; access: Access }>,
  realmId: string,
  time: AuthoritativeTime,
  deadline: number,
): Promise<RealmDiscoveryBinding | null> {
  const route = routeOf(realmId);
  if (route === null) return null;
  const realm = { route, id: realmId };
  const context = { pool: deps.pool, deadline };
  const realmCheck = await accessCheck(
    deps.access,
    { kind: 'anonymous' },
    'realm:read',
    { ...realm, eligibility: realmReadEligibility(realm) },
    context,
  );
  const realmPartition = partitionOf(route);
  const current = await withBoundedReadConnection(
    deps.pool,
    deadline,
    async (client) => {
      const partition = await readPartition(client, realmPartition);
      if (!partition || partition.writeState === 'moved') return null;
      const row = await read.run(client, { route, realm_id: realmId, at: authoritativeTimeValue(time) });
      return row && (await realmCheck(client, time)) ? row : null;
    },
    discoveryReadLifetimeOptions(realmPartition),
  );
  return current ? Object.freeze({ realmId, realmEpoch: current.realm_epoch }) : null;
}

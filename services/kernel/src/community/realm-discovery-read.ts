import type { PoolClient } from 'pg';
import { deadlineClient, within, prepareReadDecisions } from './domain-ports.ts';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { authoritativeTimeValue, mintReadTime } from '../command/command.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import type { ReadDecisions } from '../request/access.ts';
import { readRealmPresentationHeads } from './active-realm-head.ts';
import { discoveryDescription } from './contract/index.ts';
import { readRealmDiscoveryGate } from './discovery-source.ts';
import { realmPresentation } from './presentation.ts';
import { realmViewerActionResource } from './realm-read.ts';
import { readActiveRealmAddressClaims } from './realm-address.ts';
import type { IndexedRealm, RealmDiscoveryDependencies, RealmDiscoveryKey } from './realm-discovery.ts';

type Client = Pick<PoolClient, 'query'>;
type Card = {
  indexed: IndexedRealm;
  avatarMediaId: string | null;
  binding: string;
};

/** One native partition/position and owner snapshot, released before foreign reads. */
export async function realmDiscoverySnapshot<T>(
  deps: RealmDiscoveryDependencies,
  partition: number,
  deadline: number,
  read: (client: Client, anchor: Partition) => Promise<T>,
): Promise<T> {
  return within(deadline, () =>
    withConnection(deps.pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      await beginTransaction(connection, client, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      try {
        const anchor = await readPartition(client, partition);
        if (!anchor) throw new CommandUnavailableError('contention', partition);
        if (anchor.writeState !== 'active')
          throw new CommandUnavailableError(anchor.writeState, partition, anchor.movedTo);
        const result = await read(client, anchor);
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await rollbackTransaction(connection);
        throw error;
      }
    }),
  );
}

export function prepareRealmDiscovery(deps: RealmDiscoveryDependencies, deadline: number) {
  return prepareReadDecisions(deps.access, {
    actor: { kind: 'anonymous' },
    actions: new Set(['realm:read']),
    context: { pool: deps.pool, deadline },
  });
}

/** Resolve bounded native Realm keys and their current anonymous read authority. */
export async function realmDiscoveryRound(
  deps: RealmDiscoveryDependencies,
  decisions: ReadDecisions,
  partition: number,
  input: readonly RealmDiscoveryKey[] | { after: RealmDiscoveryKey | null; limit: number },
  deadline: number,
) {
  return realmDiscoverySnapshot(deps, partition, deadline, async (client, anchor) => {
    let requested: readonly RealmDiscoveryKey[];
    let next: RealmDiscoveryKey | null = null;
    if ('limit' in input) {
      const rows = (
        await client.query<RealmDiscoveryKey>(
          `SELECT route,realm_id AS id FROM community.realm
         WHERE route >= $1 AND route < $2 AND (route,realm_id)>($3::integer,$4::uuid)
         ORDER BY route,realm_id LIMIT $5`,
          [
            partition * 16,
            (partition + 1) * 16,
            input.after?.route ?? -1,
            input.after?.id ?? '00000000-0000-0000-0000-000000000000',
            input.limit + 1,
          ],
        )
      ).rows;
      requested = rows.slice(0, input.limit);
      next = rows.length > input.limit ? requested.at(-1)! : null;
    } else requested = input;
    const cards = new Map<string, Card>();
    if (!requested.length) return { position: anchor.position, cards, next };
    const time = await mintReadTime(client, deps.clock);
    const at = authoritativeTimeValue(time);
    const realms = await readRealmPresentationHeads(client, requested);
    const allowed = await decisions.decide(
      client,
      {
        action: 'realm:read',
        resourceType: 'community.realm',
        ids: requested.map((key) => key.id),
        eligibility: async (connection, ids, instant) => ({
          ...Object.fromEntries(ids.map((id) => [id, false])),
          ...(await realmViewerActionResource.read(connection, ids, instant)),
        }),
      },
      time,
    );
    const byId = new Map(realms.map((realm) => [realm.realm_id, realm]));
    const addressed = realms.flatMap((realm) =>
      realm.address && allowed[realm.realm_id]?.allowed ? [{ realmId: realm.realm_id, address: realm.address }] : [],
    );
    const claims = await readActiveRealmAddressClaims(client, addressed);
    for (const key of requested) {
      const realm = byId.get(key.id);
      if (
        !realm ||
        realm.visibility !== 'public' ||
        !allowed[key.id]?.allowed ||
        Date.parse(realm.created_at) > Date.parse(at) ||
        Date.parse(realm.revision_created_at) > Date.parse(at)
      )
        continue;
      const gate = await readRealmDiscoveryGate(client, key.id);
      if (!gate?.settled) continue;
      const presentation = realmPresentation(realm.presentation);
      const address = realm.address && claims.has(JSON.stringify([key.id, realm.address])) ? realm.address : null;
      cards.set(key.id, {
        indexed: {
          id: key.id,
          address,
          title: realm.title,
          name: realm.title,
          description: discoveryDescription(realm.summary),
          revision: realm.head_revision_id,
        },
        avatarMediaId: presentation?.avatarMediaId ?? null,
        binding: JSON.stringify([
          anchor.epoch,
          realm.head_revision_id,
          realm.lifecycle_version,
          realm.context_id,
          address,
          gate,
        ]),
      });
    }
    return { position: anchor.position, cards, next };
  });
}

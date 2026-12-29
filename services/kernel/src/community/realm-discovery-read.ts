import type { PoolClient } from 'pg';
import { deadlineClient, within } from './domain-ports.ts';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { mintReadTime } from '../command/command.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import type { ReadDecisions } from '../request/access.ts';
import { readRealmPreviews } from './realm-preview.ts';
import { readRealmDiscoveryGate } from './discovery-source.ts';
import type { RealmPolicy } from './realm-policy.ts';
import type { IndexedRealm, RealmDiscoveryDependencies, RealmDiscoveryKey } from './realm-discovery.ts';

type Client = Pick<PoolClient, 'query'>;
type Card = {
  indexed: IndexedRealm;
  visibility: RealmPolicy['visibility'];
  joinPolicy: RealmPolicy['joinPolicy'];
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

/** Resolve bounded native Realm keys against their current public listing policy. */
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
    const introductions = await readRealmPreviews(client, decisions, requested, time, 'directory');
    for (const key of requested) {
      const realm = introductions.get(key.id);
      if (!realm) continue;
      const gate = await readRealmDiscoveryGate(client, key.id);
      if (!gate?.settled) continue;
      const { address, title, visibility, joinPolicy } = realm.preview;
      cards.set(key.id, {
        indexed: {
          id: key.id,
          address,
          title,
          name: title,
          description: realm.description,
          revision: realm.revision,
        },
        visibility,
        joinPolicy,
        avatarMediaId: realm.avatarMediaId,
        binding: JSON.stringify([anchor.epoch, realm.revision, realm.lifecycleVersion, realm.contextId, address, gate]),
      });
    }
    return { position: anchor.position, cards, next };
  });
}

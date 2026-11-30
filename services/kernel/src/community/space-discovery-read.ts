import type { PoolClient } from 'pg';
import { within, prepareReadDecisions } from './domain-ports.ts';
import { withActiveDiscoveryPartitions } from './discovery-snapshot.ts';
import { authoritativeTimeValue, mintReadTime } from '../command/command.ts';
import type { Partition } from '../partition/partition.ts';
import { readActiveContextRevisions } from '../semantic/context.ts';
import type { ReadDecisions } from '../request/access.ts';
import realmRows from '../content/community-presentation-realms.sql';
import { discoveryDescription } from './contract/index.ts';
import { readRealmDiscoveryGates } from './discovery-source.ts';
import { realmPresentation } from './presentation.ts';
import { realmViewerActionResource } from './realm-read.ts';
import { spaceViewerActionResource } from './space-read.ts';
import { partitionOf } from '../route/route.ts';
import hostRows from './space-discovery-hosts.sql';
import type { IndexedSpace, SpaceDiscoveryDependencies, SpaceDiscoveryKey } from './space-discovery.ts';

type Client = Pick<PoolClient, 'query'>;
type Card = {
  indexed: IndexedSpace;
  avatarMediaId: string | null;
  binding: string;
};

/** Check each requested home on the same physical snapshot as its current rows. */
async function spaceDiscoverySnapshotForHomes<T>(
  deps: SpaceDiscoveryDependencies,
  partitions: readonly number[],
  deadline: number,
  read: (client: Client, anchors: ReadonlyMap<number, Partition>) => Promise<T>,
): Promise<T> {
  return within(deadline, () => withActiveDiscoveryPartitions(deps.pool, partitions, deadline, 'contention', read));
}

export function spaceDiscoverySnapshot<T>(
  deps: SpaceDiscoveryDependencies,
  partition: number,
  deadline: number,
  read: (client: Client, anchor: Partition) => Promise<T>,
) {
  return spaceDiscoverySnapshotForHomes(deps, [partition], deadline, (client, anchors) =>
    read(client, anchors.get(partition)!),
  );
}

export function prepareSpaceDiscovery(deps: SpaceDiscoveryDependencies, deadline: number) {
  return prepareReadDecisions(deps.access, {
    actor: { kind: 'anonymous' },
    actions: new Set(['space:read', 'realm:read']),
    context: { pool: deps.pool, deadline },
  });
}

/** Current native readers own text, lifecycle and anonymous eligibility. An
 * occupied protected/removed Realm slot never becomes a standalone Space.
 */
export async function spaceDiscoveryRound(
  deps: SpaceDiscoveryDependencies,
  decisions: ReadDecisions,
  partition: number,
  input: readonly SpaceDiscoveryKey[] | { after: SpaceDiscoveryKey | null; limit: number },
  deadline: number,
) {
  return spaceDiscoverySnapshotForHomes(deps, [partition], deadline, async (client, anchors) => {
    let requested: readonly SpaceDiscoveryKey[];
    let next: SpaceDiscoveryKey | null = null;
    if ('limit' in input) {
      const rows = (
        await client.query<SpaceDiscoveryKey>(
          `SELECT route,space_id AS id FROM community.space
         WHERE route >= $1 AND route < $2 AND (route,space_id)>($3::integer,$4::uuid)
         ORDER BY route,space_id LIMIT $5`,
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
    const cards = await readSpaceCards(deps, decisions, client, requested, anchors);
    return { position: anchors.get(partition)!.position, cards, next };
  });
}

export function readSpaceDiscoveryCardBatch(
  deps: SpaceDiscoveryDependencies,
  decisions: ReadDecisions,
  keys: readonly SpaceDiscoveryKey[],
  deadline: number,
) {
  const partitions = [...new Set(keys.map(({ route }) => partitionOf(route)))];
  return spaceDiscoverySnapshotForHomes(deps, partitions, deadline, (client, anchors) =>
    readSpaceCards(deps, decisions, client, keys, anchors),
  );
}

async function readSpaceCards(
  deps: SpaceDiscoveryDependencies,
  decisions: ReadDecisions,
  client: Client,
  requested: readonly SpaceDiscoveryKey[],
  anchors: ReadonlyMap<number, Partition>,
) {
  const cards = new Map<string, Card>();
  if (!requested.length) return cards;
  const time = await mintReadTime(client, deps.clock);
  const at = authoritativeTimeValue(time);
  const hosts = await hostRows.run(client, { keys: JSON.stringify(requested), at });
  const spaces = new Map(hosts.map((host) => [host.space_id, host]));
  const occupied = requested.flatMap(({ id, route }) => {
    const realmId = spaces.get(id)?.realm_id;
    return realmId ? [{ route, id: realmId }] : [];
  });
  const realms = occupied.length
    ? await realmRows.run(client, {
        keys: JSON.stringify(occupied),
      })
    : [];
  const realmsById = new Map(realms.map((realm) => [realm.realm_id, realm]));
  const contexts = await readActiveContextRevisions(
    client,
    realms.map((realm) => realm.context_id),
  );
  const gates = await readRealmDiscoveryGates(
    client,
    realms.map((realm) => realm.realm_id),
  );
  const allowedSpaces = await decisions.decide(
    client,
    {
      action: 'space:read',
      resourceType: 'community.space',
      ids: requested.map((key) => key.id),
      eligibility: async (connection, ids, instant) => ({
        ...Object.fromEntries(ids.map((id) => [id, false])),
        ...(await spaceViewerActionResource.read(connection, ids, instant)),
      }),
    },
    time,
  );
  const allowedRealms = realms.length
    ? await decisions.decide(
        client,
        {
          action: 'realm:read',
          resourceType: 'community.realm',
          ids: realms.map((r) => r.realm_id),
          eligibility: async (connection, ids, instant) => ({
            ...Object.fromEntries(ids.map((id) => [id, false])),
            ...(await realmViewerActionResource.read(connection, ids, instant)),
          }),
        },
        time,
      )
    : {};
  for (const key of requested) {
    const space = spaces.get(key.id);
    if (!space || !allowedSpaces[key.id]?.allowed) continue;
    const realmId = space.realm_id;
    const realm = realmId ? realmsById.get(realmId) : undefined;
    const gate = realmId ? gates.get(realmId) : null;
    if (
      realmId &&
      (!realm ||
        realm.space_id !== key.id ||
        !contexts.has(realm.context_id) ||
        realm.visibility !== 'public' ||
        !allowedRealms[realmId]?.allowed ||
        Date.parse(realm.created_at) > Date.parse(at) ||
        Date.parse(realm.revision_created_at) > Date.parse(at) ||
        !gate?.settled)
    )
      continue;
    const presentation = realm ? realmPresentation(realm.presentation) : null;
    const binding = JSON.stringify([
      anchors.get(partitionOf(key.route))!.epoch,
      space.head_revision_id,
      space.lifecycle_version,
      realmId,
      realm?.head_revision_id,
      realm?.lifecycle_version,
      realm?.context_id,
      realm && contexts.get(realm.context_id),
      gate,
      presentation,
    ]);
    cards.set(key.id, {
      indexed: {
        id: key.id,
        realmId,
        address: space.address,
        title: space.title,
        realmTitle: realm?.title ?? null,
        name: realm?.title ?? space.title,
        description: discoveryDescription(realm?.summary ?? space.summary),
        revision: realm?.head_revision_id ?? space.head_revision_id,
      },
      avatarMediaId: presentation?.avatarMediaId ?? null,
      binding,
    });
  }
  return cards;
}

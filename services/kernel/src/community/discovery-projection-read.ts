import type { Pool } from 'pg';
import { mintReadTime } from '../command/command.ts';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { exactRealmPresentationImage, readRealmPresentationImages } from './domain-ports.ts';
import type { Access, ReadDecisions } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import realmRows from '../content/community-presentation-realms.sql';
import hostRows from './space-discovery-hosts.sql';
import { realmViewerActionResource } from './realm-read.ts';
import { realmPresentation } from './presentation.ts';
import { spaceViewerActionResource } from './space-read.ts';
import { readRealmDiscoveryGates } from './discovery-source.ts';
import { discoveryDescription } from './contract/index.ts';
import type { DiscoveryDependencies, DiscoveryRealm } from './discovery.ts';
import {
  DISCOVERY_PARTITION,
  discoverySnapshot,
  discoverySnapshots,
  stateColumns,
  type DiscoveryBudget,
  type DiscoveryState,
} from './discovery-projection-store.ts';

export type DiscoveryCandidate = DiscoveryState & { count: string };
export type DiscoveryCard = {
  value: DiscoveryRealm;
  avatarMediaId: string | null;
  binding: string;
};

export async function prepareDiscoveryAccess(pool: Pool, access: Access, deadline: number): Promise<ReadDecisions> {
  if (!access.prepareReadDecisions) throw new AccessUnavailableError('overloaded');
  return access.prepareReadDecisions({
    actor: { kind: 'anonymous' },
    actions: new Set(['realm:read', 'space:read']),
    context: { pool, deadline },
  });
}

/** Both directory and ranking require current anonymous Realm and host admission. */
export async function readPublicRealmCards(
  pool: Pool,
  decisions: ReadDecisions,
  ids: readonly string[],
  at: string,
  budget: DiscoveryBudget,
  rank?: { candidates: readonly DiscoveryCandidate[]; cutoff: string },
): Promise<Map<string, DiscoveryCard>> {
  const cards = new Map<string, DiscoveryCard>();
  if (!ids.length) return cards;
  const keys = ids.map((id) => {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Malformed Realm identity');
    return { id, route };
  });
  const partitions = [...new Set(keys.map(({ route }) => partitionOf(route)))];
  return discoverySnapshots(pool, partitions, budget, async (client, anchors) => {
    const heads = await realmRows.run(client, { keys: JSON.stringify(keys) });
    const time = await mintReadTime(client, () => new Date(at));
    const realms = await decisions.decide(
      client,
      {
        action: 'realm:read',
        resourceType: 'community.realm',
        ids,
        eligibility: async (connection, keys, time) => ({
          ...Object.fromEntries(keys.map((id) => [id, false])),
          ...(await realmViewerActionResource.read(connection, keys, time)),
        }),
      },
      time,
    );
    const hosts = new Map<string, number>();
    for (const head of heads) {
      const route = routeOf(head.space_id);
      if (route === null || partitionOf(route) !== partitionOf(head.route))
        throw new TypeError('Malformed Realm host identity');
      hosts.set(head.space_id, route);
    }
    const spaceIds = [...hosts.keys()];
    const spaces = hosts.size
      ? await hostRows.run(client, {
          keys: JSON.stringify([...hosts].map(([id, route]) => ({ id, route }))),
          at,
        })
      : [];
    const allowedSpaces = spaceIds.length
      ? await decisions.decide(
          client,
          {
            action: 'space:read',
            resourceType: 'community.space',
            ids: spaceIds,
            eligibility: async (connection, keys, time) => ({
              ...Object.fromEntries(keys.map((id) => [id, false])),
              ...(await spaceViewerActionResource.read(connection, keys, time)),
            }),
          },
          time,
        )
      : {};
    const eligibleRanks = rank ? await readEligibleRanks(client, ids, rank) : undefined;
    const headsById = new Map(heads.map((head) => [head.realm_id, head]));
    const spacesById = new Map(spaces.map((space) => [space.space_id, space]));
    for (const id of ids) {
      const head = headsById.get(id);
      const space = head && spacesById.get(head.space_id);
      if (
        (eligibleRanks && !eligibleRanks.has(id)) ||
        !head ||
        head.visibility !== 'public' ||
        !realms[head.realm_id]?.allowed ||
        !space ||
        !allowedSpaces[space.space_id]?.allowed ||
        space.realm_id !== head.realm_id ||
        Date.parse(head.created_at) > Date.parse(at) ||
        Date.parse(head.revision_created_at) > Date.parse(at)
      )
        continue;
      const presentation = realmPresentation(head.presentation);
      cards.set(head.realm_id, {
        value: {
          realmId: head.realm_id,
          spaceId: space.space_id,
          name: head.title,
          description: discoveryDescription(head.summary),
          avatar: null,
        },
        avatarMediaId: presentation.avatarMediaId,
        binding: JSON.stringify([
          anchors.get(partitionOf(head.route))!.epoch,
          head.lifecycle_version,
          head.head_revision_id,
          head.space_id,
          head.context_id,
          space.lifecycle_version,
          space.head_revision_id,
          presentation,
        ]),
      });
    }
    return cards;
  });
}

async function readEligibleRanks(
  client: Parameters<typeof readRealmDiscoveryGates>[0],
  ids: readonly string[],
  { candidates, cutoff }: { candidates: readonly DiscoveryCandidate[]; cutoff: string },
): Promise<Set<string>> {
  const gates = await readRealmDiscoveryGates(client, ids);
  return new Set(
    candidates
      .filter((candidate) => {
        const gate = gates.get(candidate.realm_id);
        return (
          gate?.settled &&
          candidate.settled &&
          candidate.realm_epoch === gate.realm_epoch &&
          candidate.applied_generation === gate.generation &&
          candidate.cutoff === cutoff
        );
      })
      .map(({ realm_id }) => realm_id),
  );
}

/** Fetch only the selected avatar of an admitted Realm, after releasing its source snapshot. */
export async function readDiscoveryAvatars(
  deps: DiscoveryDependencies,
  deadline: number,
  cards: ReadonlyMap<string, DiscoveryCard>,
) {
  const avatars = new Map<string, NonNullable<DiscoveryRealm['avatar']>>();
  for (const [realmId, card] of cards) {
    if (card.avatarMediaId === null) continue;
    const { avatar } = await readRealmPresentationImages(
      { pool: deps.pool, access: deps.access, clock: deps.clock },
      { realmId, avatarMediaId: card.avatarMediaId, bannerMediaId: null },
      { actor: { kind: 'anonymous' }, deadline },
    );
    if (avatar.state !== 'available') continue;
    const image = exactRealmPresentationImage(avatar.value);
    if (image && image.id === card.avatarMediaId && image.containerId === realmId) avatars.set(realmId, image);
  }
  return avatars;
}

/** Exact aggregate keys only; expiry and native source changes can invalidate a candidate between snapshots. */
export async function currentDiscoveryCandidates(
  pool: Pool,
  candidates: readonly DiscoveryCandidate[],
  budget: DiscoveryBudget,
): Promise<DiscoveryCandidate[]> {
  if (!candidates.length) return [];
  return discoverySnapshot(pool, DISCOVERY_PARTITION, budget, async (client) => {
    const rows = (
      await client.query<DiscoveryState>(
        `SELECT ${stateColumns} FROM community.discovery_realm
      WHERE route=0 AND realm_id=ANY($1::uuid[])`,
        [candidates.map((c) => c.realm_id)],
      )
    ).rows;
    return candidates.filter((candidate) =>
      rows.some(
        (row) =>
          row.realm_id === candidate.realm_id &&
          row.realm_epoch === candidate.realm_epoch &&
          row.applied_generation === candidate.applied_generation &&
          row.settled &&
          row.cutoff === candidate.cutoff &&
          row.popular === candidate.popular &&
          row.trending === candidate.trending,
      ),
    );
  });
}

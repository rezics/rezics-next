import type { Pool } from 'pg';
import { mintReadTime } from '../command/command.ts';
import { exactRealmPresentationImage, readRealmPresentationImages } from './domain-ports.ts';
import type { ReadDecisions } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readRealmPreviews } from './realm-preview.ts';
import { readRealmDiscoveryGate } from './discovery-source.ts';
import type { DiscoveryDependencies, DiscoveryRealm } from './discovery.ts';
import {
  DISCOVERY_PARTITION,
  discoverySnapshot,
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

/** Only explicitly listed, publicly readable Realms can publish activity to ranking. */
export async function readPublicRealmCards(
  pool: Pool,
  decisions: ReadDecisions,
  ids: readonly string[],
  at: string,
  budget: DiscoveryBudget,
  rank?: { candidates: readonly DiscoveryCandidate[]; cutoff: string },
): Promise<Map<string, DiscoveryCard>> {
  const ranked = rank && new Map(rank.candidates.map((candidate) => [candidate.realm_id, candidate]));
  const groups = new Map<number, string[]>();
  for (const id of ids) {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Malformed Realm identity');
    const partition = partitionOf(route);
    const group = groups.get(partition) ?? [];
    group.push(id);
    groups.set(partition, group);
  }
  const cards = new Map<string, DiscoveryCard>();
  for (const [partition, ids] of groups) {
    const visible = await discoverySnapshot(pool, partition, budget, async (client, epoch) => {
      const time = await mintReadTime(client, () => new Date(at));
      const previews = await readRealmPreviews(
        client,
        decisions,
        ids.map((id) => ({ id, route: routeOf(id)! })),
        time,
        rank ? 'rank' : 'directory',
      );
      const result: DiscoveryCard[] = [];
      for (const [id, card] of previews) {
        if (rank) {
          const candidate = ranked?.get(id);
          const gate = await readRealmDiscoveryGate(client, id);
          if (
            !candidate?.settled ||
            !gate?.settled ||
            candidate.realm_epoch !== gate.realm_epoch ||
            candidate.applied_generation !== gate.generation ||
            candidate.cutoff !== rank.cutoff
          )
            continue;
        }
        const { title, address, visibility, joinPolicy } = card.preview;
        result.push({
          value: {
            realmId: id,
            address,
            name: title,
            description: card.description,
            visibility,
            joinPolicy,
            avatar: null,
          },
          avatarMediaId: card.avatarMediaId,
          binding: JSON.stringify([
            epoch,
            card.revision,
            card.lifecycleVersion,
            card.contextId,
            address,
            card.avatarMediaId,
          ]),
        });
      }
      return result;
    });
    for (const card of visible) cards.set(card.value.realmId, card);
  }
  return cards;
}

/** Fetch only the selected avatar after releasing the admitted Realm's source snapshot. */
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

import { systemCommunityClock } from './ambient.ts';
import { readViewerActions, readRealmPresentationImages } from './domain-ports.ts';
import type { ViewerActionBindings, ViewerActionResources } from '../access/viewer-actions.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { prepareRealmPreviews } from './realm-preview.ts';
import { realmDiscoveryRound } from './realm-discovery-read.ts';
import type { RealmDiscoveryDependencies, RealmDiscoveryKey } from './realm-discovery.ts';
import type { RealmEntryCard, RealmEntryPresentation } from './realm-discovery-entry-contract.ts';

export type RealmEntryActionRuntime = Readonly<{
  resources: ViewerActionResources;
  bindings: ViewerActionBindings;
}>;

/** Fixed full-key owner batches; all Community snapshots end before Access/media preparation. */
export async function readRealmDiscoveryEntryBatch(
  deps: RealmDiscoveryDependencies,
  actor: Actor,
  ids: readonly string[],
  deadline: number,
  runtime?: RealmEntryActionRuntime,
): Promise<ReadonlyMap<string, RealmEntryCard>> {
  if (ids.length > 100 || new Set(ids).size !== ids.length)
    throw new RangeError('Realm entry accepts at most 100 unique native keys');
  if (!ids.length) return new Map();
  const groups = new Map<number, RealmDiscoveryKey[]>();
  for (const id of ids) {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Invalid Realm entry identity');
    const partition = partitionOf(route);
    groups.set(partition, [...(groups.get(partition) ?? []), { route, id }]);
  }
  const decisions = await prepareRealmPreviews(deps, deadline);
  const cards = new Map<
    string,
    Awaited<ReturnType<typeof realmDiscoveryRound>>['cards'] extends Map<string, infer C> ? C : never
  >();
  for (const [partition, keys] of groups) {
    const round = await realmDiscoveryRound(deps, decisions, partition, keys, deadline);
    for (const [id, card] of round.cards) cards.set(id, card);
  }
  const actionResults = new Map<string, Awaited<ReturnType<typeof readViewerActions>>['resources'][number]>();
  if (runtime) {
    const refs = [...cards].flatMap(([id, card]) =>
      card.visibility === 'public' ? [{ type: 'community.realm', id }] : [],
    );
    for (let offset = 0; offset < refs.length; offset += 100) {
      try {
        const batch = await readViewerActions(
          { ...deps, ...runtime, clock: deps.clock ?? systemCommunityClock },
          actor,
          refs.slice(offset, offset + 100),
          deadline,
        );
        for (const result of batch.resources) actionResults.set(`${result.type}/${result.id}`, result);
      } catch {
        /* Optional advice failure leaves current public presentation intact. */
      }
    }
  }
  const result = new Map<string, RealmEntryCard>();
  for (const [id, card] of cards) {
    const realm = card.indexed;
    let mediaBinding: unknown = null;
    let avatar: RealmEntryPresentation['avatar'] = { state: 'none' };
    if (card.avatarMediaId) {
      const images = await readRealmPresentationImages(
        deps,
        {
          realmId: id,
          avatarMediaId: card.avatarMediaId,
          bannerMediaId: null,
        },
        { actor: { kind: 'anonymous' }, deadline },
      );
      mediaBinding = images.avatar;
      if (images.avatar.state === 'available') {
        const image = images.avatar.value;
        const variant =
          image.variants.find((v) => v.format === 'webp' && v.width <= 2560) ??
          image.variants.find((v) => v.width <= 2560);
        avatar =
          image.id === card.avatarMediaId && image.containerId === id && variant
            ? {
                state: 'available',
                mediaId: image.id,
                realmId: id,
                format: variant.format,
                width: variant.width,
              }
            : { state: 'unavailable' };
      } else avatar = { state: images.avatar.state === 'none' ? 'withheld' : 'unavailable' };
    }
    const type = 'community.realm';
    const actions = actionResults.get(`${type}/${id}`);
    const admitted = actions && 'viewerActions' in actions;
    const destination =
      card.visibility === 'protected' || admitted
        ? { kind: 'realm' as const, realmId: id, address: realm.address }
        : { kind: 'unavailable' as const };
    result.set(id, {
      id,
      address: realm.address,
      title: realm.title,
      description: realm.description,
      binding: JSON.stringify([card.binding, mediaBinding]),
      presentation: {
        identity: { kind: 'realm', id, name: realm.name },
        visibility: card.visibility,
        joinPolicy: card.joinPolicy,
        avatar,
      },
      destination,
      actions: admitted
        ? { status: 'available', resourceType: type, resourceId: id, viewerActions: actions.viewerActions }
        : { status: 'unavailable' },
    });
  }
  // Drop the row if its admitted Realm changed while actions or media were read.
  for (const [partition, keys] of groups) {
    const final = await realmDiscoveryRound(deps, decisions, partition, keys, deadline);
    for (const key of keys) if (cards.get(key.id)?.binding !== final.cards.get(key.id)?.binding) result.delete(key.id);
  }
  return result;
}

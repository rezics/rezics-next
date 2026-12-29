import { memoizedValue } from '../memoized.ts';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import type { FollowDiscovery, FollowDiscoveryTarget } from '../library/contract/presentation.ts';
import { Compile } from 'typebox/compile';
import { snapshotReadActor, type Actor } from '../request/access.ts';
import { ProblemError } from '../http/problem-error.ts';
import {
  RealmEntryFollowSchema,
  RealmEntryPresentationSchema,
  type RealmEntryCard,
  type RealmEntryFollow,
  type RealmEntryRow,
} from '../community/realm-discovery-entry-contract.ts';
import type { DiscoveryPage, DiscoveryUnionHit } from './discovery.ts';

/** Realm-specific composition of Library’s shared follow-discovery producer.
 * It observes only the current reader's exact Realm edges, never writes or reads one edge per hit.
 */
export type RealmEntryFollowProducer = (
  input: Readonly<{ actor: Actor; ids: readonly string[]; sources: ReadonlyMap<string, string>; deadline: number }>,
) => Promise<Readonly<{ rows: ReadonlyMap<string, RealmEntryFollow>; current(): Promise<boolean> }>>;
/** Source hashes bind Library observations to the exact native presentation without sending media bindings. */
export function realmEntryFollowing(
  read: (actor: Actor, targets: readonly FollowDiscoveryTarget[], deadline: number) => Promise<FollowDiscovery>,
): RealmEntryFollowProducer {
  return async ({ actor, ids, sources, deadline }) => {
    const targets = ids.map((targetId) => ({
      targetId,
      targetType: 'realm' as const,
      source: createHash('sha256').update(sources.get(targetId)!).digest('hex'),
    }));
    const before = await read(actor, targets, deadline);
    const rows = new Map<string, RealmEntryFollow>();
    if (before.state === 'current' && actor.kind === 'account' && before.accountId === actor.accountId) {
      // Preserve request order and take only the first exact match for each disclosed target.
      const pending = new Map<string, string>();
      for (const target of targets) {
        pending.set(target.targetId, target.source);
        rows.set(target.targetId, { state: 'unavailable' });
      }
      for (const row of before.rows) {
        if (!pending.size) break;
        const source = pending.get(row.targetId);
        if (source === undefined || row.targetType !== 'realm' || row.source !== source) continue;
        pending.delete(row.targetId);
        rows.set(row.targetId, {
          state: 'current',
          following: row.following,
          action: (row.following ? row.actions.unfollow : row.actions.follow) ? 'allowed' : 'disabled',
        });
      }
    }
    return { rows, current: async () => isDeepStrictEqual(before, await read(actor, targets, deadline)) };
  };
}
function followValidator() {
  return memoizedValue(followValidator, () => Compile(RealmEntryFollowSchema));
}
function presentationValidator() {
  return memoizedValue(presentationValidator, () => Compile(RealmEntryPresentationSchema()));
}

export async function observeSearchRealmEntries(input: {
  page: DiscoveryPage;
  actor: Actor;
  deadline: number;
  read: (ids: readonly string[]) => Promise<ReadonlyMap<string, RealmEntryCard>>;
  follow?: RealmEntryFollowProducer;
}) {
  const hits = input.page.hits.filter((hit) => hit.summary.kind === 'realm');
  const ids = hits.map((hit) => hit.key.id);
  if (!ids.length) return { page: input.page, finish: async () => true };
  if (ids.length > 100 || new Set(ids).size !== ids.length) throw new RangeError('Invalid Realm entry page');
  const actor = snapshotReadActor(input.actor);
  const initial = structuredClone(await input.read([...ids]));
  const checkPublic = () => {
    for (const hit of hits) {
      if (hit.summary.kind !== 'realm') continue;
      const value = hit.summary.value;
      const card = initial.get(hit.key.id);
      if (
        !card ||
        card.id !== hit.key.id ||
        card.address !== value.address ||
        card.title !== value.title ||
        card.description !== (value.summary ?? '') ||
        !presentationValidator().Check(card.presentation) ||
        card.presentation.identity.id !== card.id ||
        card.presentation.identity.kind !== 'realm'
      )
        throw new ProblemError('search_restart_required');
    }
  };
  checkPublic();
  const followIds = new Set(ids.filter((id) => initial.get(id)!.presentation.visibility === 'public'));
  let following: Awaited<ReturnType<RealmEntryFollowProducer>> | undefined;
  if (actor.kind === 'account' && input.follow && followIds.size) {
    try {
      const observation = await input.follow({
        actor,
        ids: [...followIds],
        sources: new Map([...followIds].map((id) => [id, initial.get(id)!.binding])),
        deadline: input.deadline,
      });
      following = { rows: structuredClone(observation.rows), current: () => observation.current() };
      for (const [id, row] of following.rows)
        if (
          !followIds.has(id) ||
          !followValidator().Check(row) ||
          row.state === 'sign-in' ||
          (row.state === 'current' && row.action === 'sign-in')
        )
          throw new TypeError('Invalid Realm follow observation');
    } catch {
      following = undefined;
    }
  }
  const rows: RealmEntryRow[] = ids.map((id) => {
    const card = initial.get(id)!;
    if (card.presentation.visibility === 'protected') {
      return {
        id,
        destination: card.destination,
        entry: 'preview',
        admission: 'unavailable',
        follow: { state: 'unavailable' },
      };
    }
    const available = card.actions.status === 'available';
    const canEnter =
      available &&
      card.actions.status === 'available' &&
      card.actions.viewerActions.some((action) => action.operations.includes('realm.home'));
    const canJoin =
      available &&
      card.actions.status === 'available' &&
      card.actions.viewerActions.some(
        (action) => action.action === 'realm:join' && action.operations.includes('realm.join'),
      );
    return {
      id,
      destination: card.destination,
      entry:
        card.destination.kind === 'unavailable'
          ? 'unavailable'
          : available
            ? canEnter
              ? 'allowed'
              : 'disabled'
            : 'unavailable',
      admission: !available
        ? 'unavailable'
        : card.presentation.joinPolicy !== 'open'
          ? 'disabled'
          : actor.kind === 'anonymous'
            ? 'sign-in'
            : canJoin
              ? 'allowed'
              : 'disabled',
      follow:
        actor.kind === 'anonymous'
          ? { state: 'sign-in' }
          : structuredClone(following?.rows.get(id) ?? { state: 'unavailable' }),
    };
  });
  const page: DiscoveryPage = {
    ...input.page,
    hits: input.page.hits.map((hit): DiscoveryUnionHit =>
      hit.summary.kind === 'realm'
        ? {
            ...hit,
            key: { owner: 'community', kind: 'realm', route: hit.key.route, id: hit.key.id },
            summary: {
              kind: 'realm',
              value: { ...hit.summary.value, presentation: structuredClone(initial.get(hit.key.id)!.presentation) },
            },
          }
        : hit,
    ),
    realmEntries: { reader: actor.kind === 'account' ? actor.accountId : null, rows },
  };
  if (
    Buffer.byteLength(JSON.stringify({ rows, presentation: [...initial.values()].map((c) => c.presentation) })) > 524288
  )
    throw new ProblemError('index_not_ready');
  return {
    page,
    async finish() {
      const final = await input.read([...ids]);
      return isDeepStrictEqual(initial, final) && (!following || (await following.current()));
    },
  };
}

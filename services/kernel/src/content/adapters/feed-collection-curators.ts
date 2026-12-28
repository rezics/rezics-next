import type { CollectionCurator } from '../../library/contract/index.ts';
import { routeOf } from '../../route/route.ts';
import type { AccountDiscoverySummary } from '../../search/index.ts';
import { FEED_PAGE_LIMIT, type FeedFollowingCuratorPort, type FeedItem } from '../contract/index.ts';

type FollowingCollection = Extract<FeedItem, { source: 'following'; destination: { kind: 'collection' } }>;
type Accounts = ReadonlyMap<string, AccountDiscoverySummary | null>;

function isExactFollowingCollection(item: FeedItem): item is FollowingCollection {
  return (
    item.source === 'following' &&
    item.key.owner === 'library' &&
    item.key.kind === 'collection' &&
    item.destination.kind === 'collection' &&
    item.key.id === item.destination.id &&
    item.key.route === routeOf(item.key.id) &&
    'id' in item.summary &&
    'title' in item.summary &&
    item.summary.id === item.key.id &&
    item.summary.title === item.destination.title
  );
}

function curatorFor(owner: string | null | undefined, accounts: Accounts | undefined): CollectionCurator {
  if (owner === null) return { state: 'unavailable', reason: 'deidentified' };
  if (owner === undefined || routeOf(owner) === null || !accounts)
    return { state: 'unavailable', reason: 'native_projection' };
  const account = accounts.get(owner);
  if (!account || account.id !== owner) return { state: 'unavailable', reason: 'withheld' };
  const handle = account.handle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(account.handle) ? account.handle : null;
  return {
    state: 'available',
    id: account.id,
    label: (account.displayName || (handle ? `@${handle}` : null))?.slice(0, 160) ?? null,
    destination: handle ? `/@${handle}` : null,
  };
}

/** Attach the private Library operand to the selected occurrence until its final admission. */
export function createFollowingCollectionCurators(
  readAccounts: (ids: readonly string[], languages: readonly string[], deadline: number) => Promise<Accounts>,
): FeedFollowingCuratorPort & {
  retain(item: FollowingCollection, owner: string | null | undefined): FollowingCollection;
} {
  const owners = new WeakMap<FeedItem, string | null>();
  return {
    retain(item, owner) {
      if (owner !== undefined) owners.set(item, owner);
      return item;
    },
    witness(item) {
      return owners.get(item);
    },
    async prepare(items, languages, deadline) {
      if (items.length > FEED_PAGE_LIMIT) throw new RangeError('Following curator lookup exceeds the selected page');
      const selected = items.filter(isExactFollowingCollection);
      if (!selected.length) return undefined;
      const ids = [
        ...new Set(
          selected.flatMap((item) => {
            const owner = owners.get(item);
            return owner && routeOf(owner) !== null ? [owner] : [];
          }),
        ),
      ];
      let accounts: Accounts | undefined;
      if (ids.length) {
        try {
          accounts = await readAccounts(ids, languages, deadline);
        } catch {
          // The Collection remains admitted when its optional public account projection fails.
          accounts = undefined;
        }
      }
      const curators = new Map(selected.map((item) => [item, curatorFor(owners.get(item), accounts)]));
      return (admitted) =>
        admitted.map((item) => {
          if (!isExactFollowingCollection(item)) return item;
          const curator = curators.get(item);
          return curator ? { ...item, summary: { ...item.summary, curator } } : item;
        });
    },
  };
}

import type { FollowDiscovery, FollowDiscoveryTarget } from '../library/follow-discovery.ts';
import { type Actor } from '../request/access.ts';
import { type RealmEntryCard, type RealmEntryFollow } from '../community/realm-discovery-entry-contract.ts';
import type { DiscoveryPage } from './discovery.ts';
/** Realm-specific composition of Library’s shared follow-discovery producer.
 * It observes only the current reader's exact Realm edges, never writes or reads one edge per hit.
 */
export type RealmEntryFollowProducer = (input: Readonly<{
    actor: Actor;
    ids: readonly string[];
    sources: ReadonlyMap<string, string>;
    deadline: number;
}>) => Promise<Readonly<{
    rows: ReadonlyMap<string, RealmEntryFollow>;
    current(): Promise<boolean>;
}>>;
/** Source hashes bind Library observations to the exact native presentation without sending media bindings. */
export declare function realmEntryFollowing(read: (actor: Actor, targets: readonly FollowDiscoveryTarget[], deadline: number) => Promise<FollowDiscovery>): RealmEntryFollowProducer;
export declare function observeSearchRealmEntries(input: {
    page: DiscoveryPage;
    actor: Actor;
    deadline: number;
    read: (ids: readonly string[]) => Promise<ReadonlyMap<string, RealmEntryCard>>;
    follow?: RealmEntryFollowProducer;
}): Promise<{
    page: DiscoveryPage;
    finish: () => Promise<boolean>;
}>;

import type { LibraryActor } from './actors.ts';
import type { CurrentObservation, FollowingRealmDestination, LibraryTargetSummary } from './presentation.ts';
/** Original identities stay native; destinations are disclosed only by their current owner. */
export declare const FOLLOW_TARGET_FAMILIES: readonly ['collection', 'subject', 'realm', 'zone', 'realm_category'];
export type FollowTargetType = (typeof FOLLOW_TARGET_FAMILIES)[number];
export declare function isFollowTargetType(value: unknown): value is FollowTargetType;
/** An exact Realm page is one viewer-home primary-key read. A mixed group
 * retains the smaller bound for Subject identity and terminal support work. */
export declare function followSupportTargetLimit(targets: readonly {
    type: FollowTargetType;
}[]): 3 | 20;
export type FollowDestination = FollowingRealmDestination | Readonly<{
    kind: 'zone';
    zoneId: string;
}> | Readonly<{
    kind: 'realm_category';
    realmId: string;
    category: 'characters' | 'works' | 'concepts';
}>;
export type NativeFollowProjection = Readonly<{
    target: LibraryTargetSummary;
    destination: FollowDestination;
}>;
/** Composition installs foreign native owners without making Library depend on their storage. */
export interface NativeFollowTargetAdapter {
    readonly targetType: 'zone' | 'realm_category';
    observe(actor: LibraryActor, id: string, deadline: number): Promise<CurrentObservation<NativeFollowProjection | null>>;
}

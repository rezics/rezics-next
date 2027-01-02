import type { LibraryActor } from './actors.ts';
import type { CurrentObservation, FollowingRealmDestination, LibraryTargetSummary } from './presentation.ts';

/** Original identities stay native; destinations are disclosed only by their current owner. */
export const FOLLOW_TARGET_FAMILIES = ['collection', 'subject', 'realm', 'zone', 'realm_category', 'page'] as const;
export type FollowTargetType = (typeof FOLLOW_TARGET_FAMILIES)[number];
export function isFollowTargetType(value: unknown): value is FollowTargetType {
  return FOLLOW_TARGET_FAMILIES.some((family) => family === value);
}
/** An exact Realm page is one viewer-home primary-key read. A mixed group
 * retains the smaller bound for Subject identity and terminal support work. */
export function followSupportTargetLimit(targets: readonly { type: FollowTargetType }[]): 3 | 20 {
  return targets.every(({ type }) => type === 'realm') ? 20 : 3;
}

export type FollowDestination =
  | FollowingRealmDestination
  | Readonly<{ kind: 'page'; pageId: string }>
  | Readonly<{ kind: 'zone'; zoneId: string }>
  | Readonly<{ kind: 'realm_category'; realmId: string; category: 'characters' | 'works' | 'concepts' }>;
export type NativeFollowProjection = Readonly<{
  target: LibraryTargetSummary;
  destination: FollowDestination;
}>;

/** Composition installs foreign native owners without making Library depend on their storage. */
export interface NativeFollowTargetAdapter {
  readonly targetType: 'zone' | 'realm_category' | 'page';
  observe(
    actor: LibraryActor,
    id: string,
    deadline: number,
    presentation?: 'public-records',
  ): Promise<CurrentObservation<NativeFollowProjection | null>>;
}

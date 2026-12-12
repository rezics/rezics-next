import type { ResourceEligibility } from '../access/index.ts';
import type { AccessCheck, AccessClient, Actor, Resource } from '../request/access.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { type CommunityAmbient } from './ambient.ts';
import type { RealmDependencies, RealmView } from './realm.ts';
import read from './realm-read.sql.d.ts';
type RealmRow = NonNullable<Awaited<ReturnType<typeof read.run>>>;
/** Exact current source for a composed management read. The caller owns disclosure,
 * management, partition and lifecycle checks on this same snapshot. */
export declare function readRealmSettingsHead(client: Parameters<typeof read.run>[0], realmId: string, at: string): Promise<RealmView | null>;
/** One head seek at Access's authoritative T, with the native grant branch
 * and no current ban required for protected Realms. Missing and denied resources both return null.
 */
export declare function readRealm(deps: Pick<RealmDependencies, 'pool' | 'access'> & Partial<CommunityAmbient>, actor: Actor, realmId: string, context: {
    deadline: number;
}): Promise<RealmView | null>;
/** The selected reader needs only the authorized identity and its lifecycle.
 * The publication owner supplies the final authorized title after its own fence. */
export declare function readRealmAnchor(deps: Pick<RealmDependencies, 'pool' | 'access'> & Partial<CommunityAmbient>, actor: Actor, realmId: string, context: {
    deadline: number;
}): Promise<Readonly<{
    realmId: string;
    contextId: string | null;
    headRevisionId: string;
    realmVersion: string;
}> | null>;
/** Boolean Realm-read checks conceal eligibility not_found as a closed miss. */
export declare function allowRealmRead(check: AccessCheck, client: AccessClient, time?: AuthoritativeTime): Promise<boolean>;
export declare function realmReadEligibility(identity: Resource): ResourceEligibility;
/** One prepared handle for sequential checks of one exact Realm. Never release the
 * eligibility row before Access has also checked the viewer and any required grant.
 */
export declare function prepareRealmHeadRead(deps: Pick<RealmDependencies, 'pool' | 'access'>, actor: Actor, resource: {
    route: number;
    id: string;
}, deadline: number): Promise<(client: AccessClient, at?: AuthoritativeTime) => Promise<RealmRow | null>>;
type RealmViewerResource = import('../access/viewer-actions.ts').ViewerActionResource;
export declare const realmViewerActionResource: RealmViewerResource;
export {};

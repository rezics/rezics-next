import { Type } from 'typebox';
import { type AuthoritativeTime } from '../command/command.ts';
import type { Access, AccessClient, AccessContext, Actor } from '../request/access.ts';
import type { RealmDependencies, RealmContext } from './realm.ts';
import type { CommunityAmbient } from './ambient.ts';
export type ContainerKind = 'realm';
export type ContainerLifecycleInput = Readonly<{
    kind: ContainerKind;
    id: string;
    expectedHead: string;
    expectedVersion: string;
}>;
export type ContainerRemovalInput = ContainerLifecycleInput & Readonly<{
    reason: string;
}>;
export type ContainerLifecycle = Readonly<{
    kind: ContainerKind;
    id: string;
    state: 'active' | 'removed';
    headRevisionId: string;
    version: string;
    removedAt: string | null;
    removerRole: 'owner' | 'moderator' | null;
    reason: string | null;
    mayRemove: boolean;
    mayRestore: boolean;
}>;
export declare class ContainerLifecycleConflictError extends Error {
    constructor();
}
/** Private moderation read; denied and missing are identical. No removed metadata or Context content escapes. */
export declare function readContainerLifecycle(deps: Pick<RealmDependencies, 'pool' | 'access' | 'clock'> & CommunityAmbient, actor: Actor, kind: ContainerKind, id: string, context: {
    deadline: number;
}): Promise<ContainerLifecycle | null>;
/** Both catalogue selection and restoration require a live anchor even when
 * an explicit grant could independently satisfy the Access formula. */
export declare function readableRealmContext(deps: {
    pool: RealmDependencies['pool'];
    access: Access;
    deadlineNow: () => number;
}, actor: Actor, id: string, time: AuthoritativeTime, context: AccessContext, authorityDeadline?: number): Promise<{
    allowed: boolean;
    deadline: number;
}>;
export declare function removeContainer(deps: RealmDependencies & CommunityAmbient, actor: Actor, input: ContainerRemovalInput, context: RealmContext): Promise<import("../command/command.ts").CommandOutcome<{
    kind: "realm";
    id: string;
    state: "active" | "removed";
    headRevisionId: string;
    version: string;
}>>;
export declare function restoreContainer(deps: RealmDependencies & CommunityAmbient, actor: Actor, input: ContainerLifecycleInput, context: RealmContext): Promise<import("../command/command.ts").CommandOutcome<{
    kind: "realm";
    id: string;
    state: "active" | "removed";
    headRevisionId: string;
    version: string;
}>>;
/** Closed data port. These facts convey no permission, Context ownership or erasure ACK. */
export declare const ContainerBindingSchema: Type.TObject<{
    schemaVersion: Type.TLiteral<1>;
    realmId: Type.TString;
    contextId: Type.TUnion<[Type.TString, Type.TNull]>;
    realmHead: Type.TString;
    realmVersion: Type.TString;
    subjectId: Type.TUnion<[Type.TString, Type.TNull]>;
    publicationId: Type.TUnion<[Type.TString, Type.TNull]>;
}>;
export type ContainerBinding = Readonly<{
    schemaVersion: 1;
    realmId: string;
    contextId: string | null;
    realmHead: string;
    realmVersion: string;
    subjectId: string | null;
    publicationId: string | null;
}>;
/** One Realm anchor and optional exact publication key. Callers independently authorize
 * the container and any required live Context on released source anchors, then reread before disclosure.
 */
export declare function readContainerBinding(client: AccessClient, input: {
    realmId: string;
    subjectId?: string | null;
    at: AuthoritativeTime;
}): Promise<ContainerBinding | null>;
export declare function revalidateContainerBinding(client: AccessClient, expected: ContainerBinding, at: AuthoritativeTime): Promise<boolean>;

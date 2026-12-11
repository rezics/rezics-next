import type { LibraryAccountActor, LibraryActor } from './actors.ts';
import type { FollowTargetType } from './follow-targets.ts';
export type { FollowTargetType } from './follow-targets.ts';
export type FollowCountTarget = Readonly<{
    targetType: Exclude<FollowTargetType, 'zone' | 'realm_category'>;
    targetId: string;
}>;
export type CountKey = Readonly<{
    targetType: FollowTargetType;
    targetId: string;
    accountId: string;
}>;
export type CountReplacement = CountKey & {
    revision: string;
    eligible: boolean;
};
export type CountDestination = Readonly<{
    targetId: string;
    route: number;
    epoch: bigint | null;
}>;
export type FollowCountPage = Readonly<{
    examined: number;
    complete: boolean;
}>;
export type FollowCountHealthObservation = Readonly<{
    sampledAt: string;
    oldestPendingAt: string | null;
    consumerObservedAt: string;
    consumerOldestPendingAt: string | null;
}>;
export declare class FollowCountUnavailableError extends Error {
    constructor(message?: string);
}
export declare class FollowCountTargetAbsentError extends Error {
}
export declare class FollowCountReadRefusedError extends Error {
    readonly reason: 'authentication_required' | 'forbidden';
    constructor(reason: 'authentication_required' | 'forbidden');
}
/** Consumer-owned read operations. Native caller/home witnesses and native times
 * stay opaque to the application. Each admission releases its checkout before
 * target or health work; the final admission must retain the initial home. */
export interface FollowCountReadPorts<Time, Admission> {
    route(id: string): number | null;
    admit(owner: LibraryAccountActor, deadline: number, expected?: Admission): Promise<Admission>;
    time(deadline: number): Promise<Time>;
    health(deadline: number): Promise<FollowCountHealthObservation>;
    within<T>(deadline: number, work: () => Promise<T>): Promise<T>;
    destination(target: FollowCountTarget): Promise<CountDestination>;
    subjectReadable(owner: LibraryAccountActor, id: string, time: Time): Promise<boolean>;
    accountForAgent(id: string): Promise<string | null>;
    collection(destination: CountDestination, deadline: number): Promise<Readonly<{
        state: string;
        visibility: string;
        curatorAccountId: string | null;
    }> | null>;
    accountState(id: string, deadline: number): Promise<string | null>;
    realmExists(id: string, time: Time, deadline: number): Promise<boolean>;
    management(owner: LibraryAccountActor, action: string, id: string, time: Time, deadline: number): Promise<boolean>;
    total(destination: CountDestination, type: FollowTargetType, deadline: number): Promise<string | undefined>;
    outgoing(owner: LibraryAccountActor, deadline: number): Promise<string | undefined>;
}
export type FollowCountReads = Readonly<{
    target(actor: LibraryActor, target: FollowCountTarget, deadline: number): Promise<FollowCountTarget & {
        followerCount: number;
    }>;
    outgoing(actor: LibraryActor, deadline: number): Promise<{
        followingCount: number;
    }>;
}>;
/** Source custody and native identity admission are retained by the adapters. */
export interface FollowCountDeliveryPorts {
    destination(key: CountKey): Promise<CountDestination>;
    reconcile(key: CountKey): Promise<CountReplacement | null>;
    stage(key: CountKey, replacement: CountReplacement, destination: CountDestination): Promise<boolean>;
    apply(replacement: CountReplacement, destination: CountDestination): Promise<unknown>;
    acknowledge(replacement: CountReplacement): Promise<unknown>;
}
export interface FollowCountPartitionPorts {
    targets(partition: number): Promise<FollowCountPage>;
    discover(partition: number): Promise<FollowCountPage>;
    owner(partition: number): Promise<FollowCountPage>;
    accountKey(partition: number): Promise<string | null>;
    accountPage(accountId: string): Promise<FollowCountPage>;
    pending(partition: number): Promise<readonly CountKey[]>;
    deliver(key: CountKey): Promise<void>;
    sample(partition: number): Promise<void>;
}
/** Native handles are borrowed intact at this adapter boundary. Composition chooses
 * the producers; neither application nor compatibility entries import their implementations. */
export interface FollowCountRuntime {
    reads(pool: object, access: object): FollowCountReads;
    destination(pool: object, target: Pick<CountKey, 'targetType' | 'targetId'>): Promise<CountDestination>;
    admitIdentity(tx: object, input: Readonly<{
        original: string;
        terminal: string;
        epoch: bigint;
    }>): Promise<void>;
    validAccountEvent(type: (typeof FOLLOW_COUNT_ACCOUNT_EVENTS)[number], data: unknown): boolean;
}
export declare const FOLLOW_COUNT_ACCOUNT_EVENTS: readonly ['com.rezics.access.account.suspended.v1', 'com.rezics.access.account.reinstated.v1', 'com.rezics.access.operator.subject-fenced.v1', 'com.rezics.access.operator.subject-unfenced.v1'];

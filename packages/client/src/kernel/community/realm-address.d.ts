import type { Actor, AccessClient } from '../request/access.ts';
import { type RealmView, type RealmDependencies, type RealmContext } from './realm.ts';
export declare class RealmAddressConflictError extends Error {
    constructor();
}
type AddressRow = Readonly<{
    realmId: string;
    state: string;
}>;
/** Point-resolve an active address. Permission for the Realm remains the caller's responsibility. */
export declare function readRealmAddress(client: AccessClient, address: string): Promise<AddressRow | null>;
/** Release the claim checkout before the final authorized Realm read. A rename can leave a stale claim. */
export declare function resolveRealmAddress(dependencies: RealmDependencies, actor: Actor, address: string, deadline: number): Promise<RealmView | null>;
/** Batch-check active address anchors before the final Realm home read. */
export declare function readActiveRealmAddressClaims(client: AccessClient, targets: readonly Readonly<{
    realmId: string;
    address: string;
}>[]): Promise<ReadonlySet<string>>;
/** Change the active address through separately receipted address and Realm partitions. */
export declare function claimRealmAddress(dependencies: RealmDependencies, actor: Actor, input: Readonly<{
    realmId: string;
    expectedHead: string;
    address: string;
}>, context: RealmContext): Promise<import("../command/command.ts").CommandOutcome<{
    realmId: string;
    revisionId: string;
    previousAddress: string | null;
}>>;
export {};

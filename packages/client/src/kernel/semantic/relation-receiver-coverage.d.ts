import type { PoolClient } from 'pg';
import { type CommandTransaction } from '../command/command.ts';
export type RelationRange = {
    route: number;
    subject: string;
    inbound: boolean;
    property: string | null;
};
export type ReceiverRange = RelationRange & {
    property: string;
};
export type RelationPublication = {
    id: string;
    generation: number;
};
export type ReceiverMemberKey = Omit<ReceiverRange, 'inbound'> & {
    context: string;
    statement: string;
    filter: string;
    opposite: string;
} & ({
    inbound: true;
} | {
    inbound: false;
    slot: string;
});
export declare class RelationReceiverStaleError extends Error {
    constructor();
}
export declare function relationRangeInputs(ranges: readonly RelationRange[]): {
    route: number;
    subject_id: string;
    inbound: boolean;
    property: string | null;
}[];
/** Arm all addressed ranges, or reject the page if identity or a terminal generation prevents it. */
export declare function armRelationReceiver(tx: CommandTransaction, publication: RelationPublication, ranges: readonly ReceiverRange[]): Promise<boolean>;
/** Release a completed generation, or retire a provisional request before it can arrive on replay. */
export declare function settleRelationReceiver(tx: CommandTransaction, publication: RelationPublication, ranges: readonly ReceiverRange[]): Promise<boolean>;
/**
 * Verify and lock the exact armed generation on the transaction that writes its projection page.
 * A superseded or already settled generation must not write through the range.
 */
export declare function relationReceiverCurrent(tx: CommandTransaction, publication: RelationPublication, ranges: readonly ReceiverRange[]): Promise<boolean>;
export declare function requireCurrentRelationReceiver(tx: CommandTransaction, publication: RelationPublication, ranges: readonly ReceiverRange[]): Promise<void>;
/** Read the exact memberships on both receiving homes within the caller's native snapshot. */
export declare function relationReceiverMemberships(client: PoolClient, keys: readonly ReceiverMemberKey[]): Promise<({
    suppressed: boolean;
    revision: number;
    securityRevision: bigint;
} | undefined)[]>;
/** Use the same snapshot for coverage and the ordered seek. Null property means every property on this anchor. */
export declare function pendingRelationRanges(client: Pick<PoolClient, 'query'>, ranges: readonly RelationRange[]): Promise<{
    subject: string | null;
    property: string | null;
}[]>;
export declare function requireRelationRanges(client: Pick<PoolClient, 'query'>, ranges: readonly RelationRange[], identity?: 'subject' | 'merged-member'): Promise<void>;

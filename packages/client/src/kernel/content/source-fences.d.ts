import type { PoolClient } from 'pg';
import type { ImportedFieldGroup } from './imported-contract.ts';
export type SourceFenceTuple = Readonly<{
    route: number;
    source: string;
    external_id: string;
    field_group: ImportedFieldGroup;
}>;
export type SourceFence = SourceFenceTuple & Readonly<{
    takenDown: boolean;
    securityRevision: string | null;
    takenDownAt?: string;
    takedownId?: string;
}>;
export declare class SourceFenceHomeUnavailableError extends Error {
    constructor();
}
/**
 * Internal fact read, never a permission check. The caller computes routes with
 * tupleRoute using its stable route key and owns the independently anchored
 * client. Each statement reads one partition. No pool checkout, anchor or Access query occurs here.
 */
export declare function readFences(client: Pick<PoolClient, 'query'>, tuples: readonly SourceFenceTuple[]): Promise<readonly SourceFence[]>;
/** The caller already owns the physical snapshot and any required home observations. */
export declare function readFencesInSnapshot(client: Pick<PoolClient, 'query'>, tuples: readonly SourceFenceTuple[]): Promise<readonly SourceFence[]>;
/** Prove each exact tuple's active home in the caller's already-held snapshot. */
export declare function readActiveFencesInSnapshot(client: Pick<PoolClient, 'query'>, tuples: readonly SourceFenceTuple[]): Promise<readonly SourceFence[]>;

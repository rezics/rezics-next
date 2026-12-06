import type { Partition } from '../partition/partition.ts';
import type { AccessClient } from '../request/access.ts';
import type { IdentityMappingEvidence } from './identity-core/mapping.ts';
export type ListHome = Partition & {
    revision?: string | null;
};
export type HomeReader = (client: AccessClient, homes: number[]) => Promise<readonly ListHome[]>;
export type MappingGuard = {
    homes: {
        home: number;
        epoch: number;
        revision: string;
    }[];
    directories: {
        home: number;
        generation: string;
        original: string;
        state: string | null;
        registration: string | null;
    }[];
};
export declare const readListHomesWithRevision: HomeReader;
/** All source, control and redirect homes must belong to the same original observation. */
export declare function makeMappingGuard(evidence: IdentityMappingEvidence, partitions: ReadonlyMap<number, ListHome>): MappingGuard | undefined;
export declare function readGuardedListHomes(client: AccessClient, homes: number[], guard: MappingGuard): Promise<{
    same: boolean;
    lineage: string | null;
    rows: {
        partitionNo: number;
        node: string;
        writeState: import("../partition/partition.ts").WriteState;
        movedTo: string | null;
        epoch: number;
        revision?: string | null;
        same: boolean;
        lineage: string | null;
        position: bigint;
    }[];
}>;

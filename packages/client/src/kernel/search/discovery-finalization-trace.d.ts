import type { Pool } from 'pg';
import type { DiscoveryMetadataKind } from './discovery-api.ts';
import type { DiscoveryCut } from './generations.ts';
type ObservationField = DiscoveryMetadataKind | 'collectionEpoch' | 'witnessEpoch' | 'revision' | 'claimRevision';
export declare function discoveryFailureObservation(error: unknown): {
    name: string;
    source?: never;
    state?: never;
    missing?: never;
    observation?: never;
} | {
    name: string;
    source: string;
    state: string | undefined;
    missing: string | undefined;
    observation: string | undefined;
};
export declare function discoveryFinalizationTrace(prefix: string, deadline: number): {
    observe: (cut: DiscoveryCut, field: ObservationField, value: bigint | number | undefined) => void;
    rejectedCuts: (pool: Pool, cuts: readonly DiscoveryCut[]) => ((stage: 'before-reopen' | 'after-reopen') => Promise<void>) | undefined;
    start(target: number, operation: string): void;
    step(operation: string, checkedHomes?: number): void;
    read<T>(owner: string, partition: number, homes: number, read: () => Promise<T>): Promise<T>;
    report: (details?: Record<string, unknown>) => {
        prefix: string;
        generation: number;
        phase: string;
        startedAt: number;
        deadline: number;
        elapsedMs: number;
        phaseMs: {
            [x: string]: number;
        };
        completedHomes: number;
        native: Record<string, {
            calls: number;
            homes: number;
            settled: number;
            totalMs: number;
        }>;
        firstFailure: {
            owner: string;
            partition: number;
        } | undefined;
    } | undefined;
};
export type DiscoveryFinalizationTrace = ReturnType<typeof discoveryFinalizationTrace>;
export {};

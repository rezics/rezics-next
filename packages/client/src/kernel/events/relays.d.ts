import type { Pool, PoolClient } from 'pg';
import { type ProjectionPage } from './change-page.ts';
import type { BatchResult, ProjectionTrace } from './log.ts';
import { type RelayTransportPhase } from './relay-transport.ts';
type RelayHome = {
    partition_no: number;
    position: string | bigint;
};
export type Relay = {
    consumer: string;
    /** A sealed owner proof may retire unchanged slices at discovery. */
    projectionPage?: ProjectionPage;
    run(partition: number, trace?: (progress: ProjectionTrace) => void): Promise<BatchResult>;
    scanPriority?(client: PoolClient): Promise<readonly RelayHome[]>;
    /** Defer dispatch while the consumer can prove a durable dependency at the checkpoint. */
    blockedHomes?(client: PoolClient, homes: number[]): Promise<ReadonlySet<number>>;
};
type RelayRelease = BatchResult['status'] | 'failed' | 'interrupted' | 'parked';
type RelayResume = {
    resumed: true;
    parkedGrantSequence: number;
    transportSettledAtMs: number;
    transportPhase?: RelayTransportPhase;
};
type RelayScheduleEdge = {
    consumer: string;
} & ({
    kind: 'scan';
    homes: {
        partition: number;
        through: string;
    }[];
} | ({
    kind: 'claim';
    partition: number;
    through: string;
} & Partial<RelayResume>) | {
    kind: 'release';
    partition: number;
    outcome: RelayRelease;
} | {
    kind: 'reset';
});
export type RelayScheduleObservation = RelayScheduleEdge & {
    session: string;
    sequence: number;
    atMs: number;
};
export type RelayProjectionObservation = {
    session: string;
    sequence: number;
    grantSequence: number;
    batch: number;
    consumer: string;
    partition: number;
    atMs: number;
    progress: ProjectionTrace;
};
/** Default in-flight relay homes. A max-one pool shares its only connection; larger pools keep one slot free. */
export declare function relayConcurrencyForPool(pool: Pool, ceiling?: number): number;
export declare function startRelays(pool: Pool, relays: Relay[], options?: {
    intervalMs?: number;
    concurrency?: number;
    paused?: boolean;
    /** Count active homes and ordinary transport waits against this admission limit. */
    maxTransportHomes?: number;
    /** Bound extra homes waiting only for visibility of a dispatched effect. */
    maxParkedVisibilityHomes?: number;
    /** Observe an ordinary scan and the lifetime of its scheduler grant. */
    observeSchedule?: (observation: RelayScheduleObservation) => void;
    /** Observe native batch phases within recorded scheduler grants. */
    observeProjection?: (observation: RelayProjectionObservation) => void;
}): {
    pause(): Promise<void>;
    resume(): void;
    stop(): Promise<void>;
};
export {};

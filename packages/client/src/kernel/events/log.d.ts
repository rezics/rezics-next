import type { Pool, PoolClient } from 'pg';
export { EVENT_TYPES } from './catalogue.ts';
export declare const BATCH_ENVELOPES = 64;
export type CloudEvent = {
    specversion: '1.0';
    id: string;
    source: string;
    type: string;
    subject?: string;
    time: string;
    datacontenttype: 'application/json';
    sequence: string;
    data: unknown;
};
export type Envelope = {
    partition: number;
    epoch: number;
    position: bigint;
    events: CloudEvent[];
};
export type StopReason = 'gap' | 'epoch' | 'unknown_type' | 'invalid_data';
export type BatchResult = {
    status: 'busy';
} | {
    status: 'read';
    envelopes: number;
    position: bigint;
} | {
    status: 'stopped';
    reason: StopReason;
    envelopes: number;
    position: bigint;
};
type LogRow = {
    head_epoch: number | null;
    position: bigint | null;
    event_seq: number | null;
    event_count: number | null;
    epoch: number | null;
    id: string | null;
    type: string | null;
    subject: string | null;
    data: unknown;
    time: string | null;
    payload_state: string | null;
};
declare function logPoint(row: LogRow): {
    epoch: number | null;
    position: string;
    eventSeq: number | null;
    eventId: string | null;
    type: string | null;
};
export type ProjectionProgress = {
    stage: 'read' | 'read_busy' | 'checkpoint' | 'checkpoint_busy' | 'checkpoint_advanced';
} | {
    stage: 'released';
    checkpoint: string;
    readThrough: string;
    validatedThrough: string;
    first?: ReturnType<typeof logPoint>;
    blocked?: ReturnType<typeof logPoint>;
    reason?: StopReason;
};
/** Observe the normal projection path without selecting the diagnostic read path. */
export type ProjectionTrace = {
    phase: 'read' | 'read_busy' | 'apply' | 'apply_complete' | 'checkpoint' | 'checkpoint_busy';
} | {
    phase: 'checkpoint_advanced';
    committedThrough?: string;
} | {
    phase: 'read_complete';
    checkpointBefore: string;
    checkpointEpoch: number | null;
    firstValidated: string | null;
    validatedThrough: string;
    validatedEpoch: number | null;
    envelopes: number;
    fastCheckpointCommitted: boolean;
    reason?: StopReason;
};
export type ProjectionSuffix = {
    partition: number;
    epoch: number;
    after: bigint;
    through: bigint;
};
/** Read one complete envelope from its active owner without establishing consumer coverage.
 * Projectors can load compressed payloads in this exact envelope.
 */
export declare function readCommittedProjectionEnvelope(client: Pick<PoolClient, 'query'>, { partition, epoch, position }: {
    partition: number;
    epoch: number;
    position: bigint;
}, maximum: number, payload?: 'inline' | 'projector'): Promise<Envelope | undefined>;
/** Read a bounded, contiguous page without certifying consumer coverage. */
export declare function readProjectorEnvelopePage(client: Pick<PoolClient, 'query'>, suffix: ProjectionSuffix): Promise<Envelope[]>;
/** Certify complete per-home suffixes on one snapshot within a single shared event budget. */
export declare function readUnaffectingProjectionSuffixes(client: Pick<PoolClient, 'query'>, suffixes: readonly ProjectionSuffix[], noEffects: (envelopes: readonly Envelope[]) => boolean): Promise<boolean>;
type CheckpointLogRow = LogRow & {
    checkpoint_epoch: number | null;
    checkpoint_position: bigint;
};
declare function captureCheckpointLog(rows: CheckpointLogRow[], partition: number): {
    envelopes: Envelope[];
    reason?: StopReason;
    checkpoint: {
        epoch: number | null;
        position: bigint;
    };
    rows: CheckpointLogRow[];
} | undefined;
type LogSnapshot = NonNullable<ReturnType<typeof captureCheckpointLog>>;
type RelayIntake = (partition: number, limit: number) => Promise<LogSnapshot | undefined> | undefined;
/** Coalesce ready work already holding its own scheduler grant. Never wait for
 * another home to become ready, and return uncaptured homes to ordinary intake. */
export declare function createProjectionIntake(pool: Pool, consumer: string): RelayIntake;
/**
 * Reads and applies one short transactional batch. `apply` runs inside the open transaction, whose
 * session becomes idle in a transaction after five seconds, so effects should only record or enqueue work.
 */
export declare function readBatch(pool: Pool, options: {
    consumer: string;
    partition: number;
    apply: (envelopes: readonly Envelope[]) => Promise<void>;
    envelopes?: number;
}): Promise<BatchResult>;
/** Reads a batch, releases the connection before applying it, then compare-and-sets its checkpoint. */
export declare function projectBatch(pool: Pool, options: {
    consumer: string;
    partition: number;
    /** Return a prefix length when a durable operation must resume before the rest can be applied. */
    apply: (envelopes: readonly Envelope[]) => Promise<void | {
        appliedEnvelopes: number;
    }>;
    envelopes?: number;
    observe?: (progress: ProjectionProgress) => void;
    trace?: (progress: ProjectionTrace) => void;
    /** Recognize a validated batch with no apply effects for this consumer. */
    noEffects?: (envelopes: readonly Envelope[]) => boolean;
    /** An empty singleton event owned by this consumer that can extend a successful checkpoint. */
    checkpointMaintenanceEvent?: string;
    intake?: RelayIntake;
}): Promise<BatchResult>;

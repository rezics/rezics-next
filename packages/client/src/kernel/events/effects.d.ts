import { type Pool, type PoolClient } from 'pg';
import { MEDIA_QUEUE } from '../work/queues.ts';
import type { Relay } from './relays.ts';
import { type CloudEvent, type Envelope, type ProjectionProgress } from './log.ts';
export { DBOS_SCHEMA } from '../work/client.ts';
export declare const EFFECTS_QUEUE = "effects";
export declare const EFFECTS_CONSUMER = "effects";
export type EffectCoordinates = Pick<CloudEvent, 'source' | 'sequence' | 'type'>;
export type Effect = {
    name: string;
    types: string[];
    delivery?: undefined;
    queue?: typeof MEDIA_QUEUE | 'governance';
    run(event: CloudEvent): Promise<void>;
    /** A pure, replay-stable proof that this delivery has no work. A true result
     * retains a completed consumer receipt and creates no workflow. */
    isNoop?: (event: Readonly<CloudEvent>) => boolean;
    coordinateInput?: {
        types: readonly string[];
        run(event: EffectCoordinates): Promise<void>;
    };
    admit?: (client: PoolClient, event: CloudEvent) => Promise<void>;
};
export type NativeEffect = {
    name: string;
    types: string[];
    delivery: 'native';
    admit(client: PoolClient, event: CloudEvent): Promise<void>;
    /** Handles durable generic deliveries queued before this consumer moved to native admission. */
    run?: Effect['run'];
};
type RegisteredEffect = Effect | NativeEffect;
type RegisteredEffects = {
    enqueue(envelopes: readonly Envelope[]): Promise<void>;
    admit?: (client: PoolClient, envelopes: readonly Envelope[]) => Promise<void>;
    scanPriority?: NonNullable<Relay['scanPriority']>;
};
type WorkOptions = {
    databaseUrl: string;
    executorId?: string;
    systemDatabasePool?: Pool;
};
export declare function effectWorkflowId(envelope: Envelope, eventSeq: number, name: string): string;
export declare function registerEffects(effects: RegisteredEffect[], pool?: Pool): RegisteredEffects;
/** Compatibility for tests that register effects before launching the shared executor. */
export declare function launchWork(options: WorkOptions): Promise<void>;
export declare function shutdownWork(): Promise<void>;
export type EffectsRelayProgress = ProjectionProgress | {
    stage: 'prepare' | 'admit' | 'enqueue';
} | {
    stage: 'failed';
    name?: string;
    sqlState?: string;
};
export type EffectsRelayProbe = {
    partition: number;
    report(progress: EffectsRelayProgress): void;
};
/** A batch failing after enqueuing is read again and finds the workflows it started. */
export declare function relayEffects(pool: Pool, effects: ReturnType<typeof registerEffects>, partition: number, observe?: EffectsRelayProbe['report']): Promise<import("./log.ts").BatchResult>;
export declare function effectsRelay(pool: Pool, effects: ReturnType<typeof registerEffects>, probe?: EffectsRelayProbe): Relay;

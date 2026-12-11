import type { Pool } from 'pg';
import { type SourceFenceTuple } from '../content/source-fences.ts';
import type { RealmDiscoveryInvalidation } from './realm-discovery-events.ts';
export type RealmDiscoveryTupleWitnessInput = Readonly<{
    realmId: string;
    realmRevision: string;
    producerGeneration: string;
    producerEpoch: string;
    sourcePosition: string;
    /** Native publishers bind their released source snapshot again at installation. */
    native?: Readonly<{
        epoch: number;
        position: string;
    }>;
    tuples: readonly SourceFenceTuple[];
    origin: RealmDiscoveryInvalidation['origin'];
}>;
export type RealmDiscoveryTupleWitness = Readonly<{
    state: 'preparing' | 'unavailable' | 'ready';
    /** Only a current owner read, with complete expected/reference coverage, can certify this. */
    complete?: true;
    native?: Readonly<{
        partition: number;
        generation: string;
        cut: string;
        epoch: number;
        position: string;
    }>;
    realmId: string;
    realmRevision?: string;
    producerGeneration?: string;
    producerEpoch?: string;
    sourcePosition?: string;
    witnessGeneration?: string;
    generation: string | null;
    cut: string | null;
    tuples: readonly SourceFenceTuple[];
}>;
/** A competing tuple owner makes an opportunistic authored registration unnecessary. */
export declare class RealmTupleProducerConflictError extends TypeError {
}
export declare function readRealmDiscoveryTupleProducer(pool: Pool): Promise<{
    generation: string;
    cut: string;
    complete: boolean;
} | null>;
/** Search registers one explicit, complete source census before its per-Realm witnesses can be accepted. */
export declare function registerRealmDiscoveryTupleProducer(pool: Pool, input: Readonly<{
    generation: string;
    cut: string;
    complete: true;
}>): Promise<void>;
/** Publish an exact current source-owner witness. Tuple inverse edges are installed at tuple home later. */
export declare function publishRealmDiscoveryTupleWitness(pool: Pool, rawInput: RealmDiscoveryTupleWitnessInput): Promise<RealmDiscoveryTupleWitness>;
export type RealmDiscoveryTupleWorkLocator = Readonly<{
    route: number;
    realmId: string;
}>;
/** Indexed maintenance locator for tuple-home work; history never supplies a cursor. */
export declare function nextRealmDiscoveryTupleWitnessWork(pool: Pool): Promise<RealmDiscoveryTupleWorkLocator | null>;
/** Apply at most fifty inverse edges, each in tuple home, then acknowledge from the Realm home. */
export declare function repairRealmDiscoveryTupleWitness(pool: Pool, partition: number, realmId: string, limit?: number): Promise<boolean>;
/** Exact current tuple witnesses with a pre/final fence read and capability cut recheck. */
export declare function readRealmDiscoveryTupleWitnesses(pool: Pool, ids: readonly string[]): Promise<ReadonlyMap<string, RealmDiscoveryTupleWitness>>;

import type { RealmPresentationImage } from '../content/realm-media.ts';
import type { Access } from '../request/access.ts';
import type { Pool } from 'pg';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import { type RealmDiscoveryInvalidation } from './realm-discovery-events.ts';
import type { CommunityAmbient } from './ambient.ts';
import { type RealmDiscoveryDependencyReadiness } from './realm-discovery-dependencies.ts';
import { type RealmDiscoveryTupleWitness, type RealmDiscoveryTupleWitnessInput } from './realm-discovery-source-fences.ts';
export type { RealmDiscoveryTupleWitness, RealmDiscoveryTupleWitnessInput } from './realm-discovery-source-fences.ts';
export declare const REALM_DISCOVERY_NATIVE_EVENTS: string[];
/** Consumes committed native events only. The reader/bootstrap task owns population and hydration.
 * Removed identities must still resolve: an active-only Realm read would lose the removal delta.
 */
export declare function realmDiscoveryInvalidation(event: CloudEvent): Promise<RealmDiscoveryInvalidation | null>;
/** Generic effects retain the original event and retry after a crash. A command receipt coalesces
 * repeat delivery; after receipt retention, another invalidation is safe because consumers reread truth.
 * Dependency targets represent one durable scope obligation, never a census in a mutation/effect.
 */
export declare function createRealmDiscoveryEffect(pool: Pool): Effect;
export declare const REALM_DISCOVERY_BATCH_SIZE = 100;
export type RealmDiscoveryKey = Readonly<{
    route: number;
    id: string;
}>;
export type RealmDiscoverySummary = Readonly<{
    id: string;
    address: string | null;
    title: string;
    name: string;
    description: string;
    avatar: RealmPresentationImage | null;
}>;
export type IndexedRealm = Omit<RealmDiscoverySummary, 'avatar'> & Readonly<{
    revision: string;
}>;
export type RealmDiscoverySnapshot = Readonly<{
    partition: number;
    position: bigint;
    realms: readonly IndexedRealm[];
}>;
export type RealmDiscoveryDependencies = Readonly<{
    pool: Pool;
    access: Access;
    clock: () => Date;
} & CommunityAmbient>;
export interface RealmDiscoverySource {
    /** Dependency capability is separate from census and current hydration. */
    dependencies(): Promise<RealmDiscoveryDependencyReadiness>;
    /** Exact Content source-fence provenance for selected current Realm keys. */
    tupleWitnesses?(partition: number, ids: readonly string[]): Promise<ReadonlyMap<string, RealmDiscoveryTupleWitness>>;
    /** Explicit source-owner census cut; an empty page is never registration evidence. */
    registerTupleProducer?(input: Readonly<{
        generation: string;
        cut: string;
        complete: true;
    }>): Promise<void>;
    /** Producer seam for an authoritative owner's exact current tuple witness. */
    publishTupleWitness?(input: RealmDiscoveryTupleWitnessInput): Promise<RealmDiscoveryTupleWitness>;
    read(partition: number, ids: readonly string[]): Promise<RealmDiscoverySnapshot>;
    readEmptyPositions?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
    readEmptyFirstPages?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
    /** Internal generation census of retained native candidates, including ineligible identities. */
    count(partition: number): Promise<Readonly<{
        partition: number;
        position: bigint;
        count: number;
    }>>;
    /** At most limit candidates, without refill. next is the last examined native key. */
    page(partition: number, after: RealmDiscoveryKey | null, limit: number): Promise<RealmDiscoverySnapshot & Readonly<{
        next: RealmDiscoveryKey | null;
    }>>;
}
/** Concrete native factory result with the complete source-tuple capability. */
export interface RealmDiscoveryTupleSource extends RealmDiscoverySource {
    tupleWitnesses: NonNullable<RealmDiscoverySource['tupleWitnesses']>;
    registerTupleProducer: NonNullable<RealmDiscoverySource['registerTupleProducer']>;
    publishTupleWitness: NonNullable<RealmDiscoverySource['publishTupleWitness']>;
}
/** Producer-owned bootstrap interface. Search owns registration and generations;
 * neither this census nor an index hit supplies current disclosure authority.
 */
export declare function realmDiscoverySource(deps: RealmDiscoveryDependencies, context?: Readonly<{
    deadline: number;
}>): RealmDiscoveryTupleSource;
/** Fixed current candidate hydration, always anonymous even for privileged Search callers. */
export declare function readRealmDiscoverySummaries(deps: RealmDiscoveryDependencies, ids: readonly string[], context: Readonly<{
    deadline: number;
}>): Promise<ReadonlyMap<string, RealmDiscoverySummary>>;

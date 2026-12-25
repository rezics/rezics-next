import type { Pool } from 'pg';
import type { DiscoveryGeneration } from './generations.ts';
import type { BookRankGrant } from './book-rank-receiver.ts';
import { type DiscoveryReadinessSchedule, type DiscoveryCapabilityWitnesses } from './discovery-readiness.ts';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers, DiscoveryOmittedKind, DiscoveryOwnerAdapterSlots, DiscoveryProducerEntry } from './index.ts';
export type ResolvedDiscoveryOwnerAdapters = Readonly<{
    ownerAdapters: DiscoveryOwnerAdapterSlots;
    metadataProducers: DiscoveryMetadataProducers;
    omittedKinds: readonly DiscoveryOmittedKind[];
    capabilityWitnesses: DiscoveryCapabilityWitnesses;
}>;
type DiscoveryScope = Omit<DiscoveryGeneration, 'kinds'> & {
    metadataKinds: DiscoveryMetadataKind[];
};
type ScopeSelection = number | 'preparation' | undefined;
export type BookRankGrantHint = Pick<BookRankGrant, 'id' | 'boot' | 'reader' | 'epoch' | 'expires'>;
/** Allocation creates the same owner slots in every home. Home zero owns the bounded scope lookup. */
export declare function readDiscoveryScope(pool: Pool, prefix: string, deadline: number, generation?: ScopeSelection): Promise<DiscoveryScope | undefined>;
/** The exact same two-candidate read as the ordinary Book opening. */
export declare const publicBookScopeSql: string;
export declare function readBookDiscoveryScope(pool: Pool, prefix: string, deadline: number, includeRankHint?: boolean): Promise<{
    scope: {
        state: string;
        capability: import("./generations.ts").DiscoveryCapabilityBinding | null;
        bookRetained?: boolean;
        metadataKinds: DiscoveryMetadataKind[];
        prefix: string;
        generation: number;
        uuid: string;
        incarnation: string;
    } | undefined;
    release: import("@rezics/definitions").Release;
    digest: string;
    head: number;
    rankGrantHint?: BookRankGrantHint | null;
} | undefined>;
export declare function readDiscoveryPreparationScope(pool: Pool, prefix: string, deadline: number): Promise<{
    scope: {
        state: string;
        capability: import("./generations.ts").DiscoveryCapabilityBinding | null;
        bookRetained?: boolean;
        metadataKinds: DiscoveryMetadataKind[];
        prefix: string;
        generation: number;
        uuid: string;
        incarnation: string;
    } | undefined;
    release: import("@rezics/definitions").Release;
    digest: string;
    head: number;
    rankGrantHint?: BookRankGrantHint | null;
} | undefined>;
export declare function readActiveDiscoveryDirectoryScope(pool: Pool, prefix: string, deadline: number): Promise<{
    release: import("@rezics/definitions").Release;
    digest: string;
    head: number;
    rankGrantHint?: BookRankGrantHint | null;
    scope: {
        state: string;
        capability: import("./generations.ts").DiscoveryCapabilityBinding | null;
        bookRetained?: boolean;
        metadataKinds: DiscoveryMetadataKind[];
        prefix: string;
        generation: number;
        uuid: string;
        incarnation: string;
    };
} | undefined>;
type DiscoveryOwners = Pick<DiscoveryProducerEntry, 'ownerAdapters' | 'metadataProducers'>;
/** Resolve readiness for the current registry and bind candidates to the published kind set. */
export declare function resolveDiscoveryOwnerAdapters(producers: DiscoveryOwners, publishedKinds?: readonly string[], purpose?: 'population', schedule?: DiscoveryReadinessSchedule): Promise<ResolvedDiscoveryOwnerAdapters>;
/** Only owners admitted to the published corpus can delay first-page ranking. */
export declare function resolveFirstBookDiscoveryOwners(producers: DiscoveryOwners, publishedKinds: readonly string[]): Promise<{
    ownerAdapters: Readonly<{
        collection: import("./discovery-api.ts").DiscoveryAdapterSlot<import("./discovery-api.ts").DiscoveryOwnerAdapter<'collection', 'commerce'>>;
        review: import("./discovery-api.ts").DiscoveryAdapterSlot<import("./discovery-api.ts").DiscoveryOwnerAdapter<'review', 'content'>>;
        realm: import("./discovery-api.ts").DiscoveryAdapterSlot<import("./discovery-api.ts").DiscoveryOwnerAdapter<'realm', 'content'>>;
        template: import("./discovery-api.ts").DiscoveryAdapterSlot<import("./discovery-api.ts").DiscoveryOwnerAdapter<'template', 'content'>>;
    }>;
    metadataProducers: Readonly<Partial<Record<"collection" | "realm" | "review" | "template", Readonly<{
        kind: DiscoveryMetadataKind;
        owner: 'commerce' | 'content';
        pageCapabilityWitness?: 'none';
        populationInvalidationPending?(): Promise<boolean>;
        readiness(purpose?: 'population'): Promise<'ready' | 'preparing' | 'unavailable' | import("../community/realm-discovery-dependencies.ts").RealmDiscoveryDependencyReadiness>;
        page(partition: number, after: Readonly<{
            route: number;
            id: string;
        }> | null, continuation: string | null, limit: number): Promise<Readonly<{
            position: bigint;
            epoch?: number;
            next: Readonly<{
                route: number;
                id: string;
            }> | null;
            continuation: string | null;
            keys: readonly import("./discovery-api.ts").DiscoveryOwnerKey[];
            records: readonly import("./discovery-api.ts").DiscoveryMetadataRecord[];
        }>>;
        read(partition: number, ids: readonly string[]): Promise<Readonly<{
            position: bigint;
            epoch?: number;
            keys: readonly import("./discovery-api.ts").DiscoveryOwnerKey[];
            records: readonly import("./discovery-api.ts").DiscoveryMetadataRecord[];
        }>>;
        position(partition: number): Promise<bigint>;
        readEmptyPositions?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
        readEmptyStamps?(partitions: readonly number[]): Promise<ReadonlyMap<number, {
            epoch: number;
            position: bigint;
        }>>;
        readEmptyFirstPages?(partitions: readonly number[]): Promise<ReadonlyMap<number, {
            epoch?: number;
            position: bigint;
        }>>;
    }>>>>;
    capabilityWitnesses: Readonly<Record<string, Readonly<{
        state: 'ready';
        generation: string;
        cut: string;
        capabilities: Readonly<{
            context: 'connected';
            media: 'connected';
            exposure: 'connected';
            'source-fence': "connected";
        }>;
    }>>>;
    observeOmittedKinds(): Promise<readonly Readonly<{
        id: string;
        labels: Record<string, string>;
        state: 'preparing' | 'unavailable';
    }>[]>;
}>;
export {};

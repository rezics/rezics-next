import { type BookBirthAdmission, type BookBirthDisposition, type BookBirthWrite } from './discovery-book-dispatch.ts';
import type { Pool, PoolClient } from 'pg';
import type { Release } from '@rezics/definitions';
import type { DiscoveryIndexAction, DiscoveryKey, DiscoveryOwnerAdapterSlots, DiscoveryRegistry } from './discovery.ts';
import type { SubjectListingSource } from './source.ts';
import { type OpenSearch } from './opensearch.ts';
import { type AnyDiscoveryIndexAction, type DiscoveryDocumentKey, type SecondScopeDiscoveryIndexAction } from './discovery-documents.ts';
import { type AccountDiscoverySource, type AccountFrontier, type AccountPage, type AccountSnapshot } from './discovery.ts';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers, DiscoveryOmittedKind } from './index.ts';
import type { ReviewDiscoveryRefresh } from '../content/index.ts';
import { type CreditDependents } from './credit-dependent-run.ts';
import type { SubjectSource } from './source.ts';
/** A creator change selects works citing it; a release activation selects works with any stale release stamp. */
export type CreditDependentQuery = {
    creators: readonly string[];
} | {
    staleRelease: string;
};
/** Admit the whole native chunk before sort preparation or engine I/O; omission means keyed deletion. */
export declare function validateAccountSnapshot(value: unknown, partition: number, ids: readonly string[], atLeast: bigint): AccountSnapshot;
/** Native keyset order/exhaustion is retained even when the exact claim produces a null handle. */
export declare function validateAccountPage(value: unknown, partition: number, after: AccountFrontier | null, limit: number): AccountPage;
export type DiscoveryCensus = {
    partition: number;
    position: bigint;
    subjects: number;
    accounts: number;
};
/** Both owners must observe the same native cut. These values never supply KindCountEvidence. */
export declare function readDiscoveryCensus(subjects: SubjectSource, accounts: AccountDiscoverySource, partition: number): Promise<DiscoveryCensus>;
/** The production registry uses each owner's real current-summary reader. No summary is indexed. */
export declare function nativeDiscoveryRegistry(pool: Pool, routeKey: Uint8Array, subjects: SubjectSource, options?: {
    release?: Release;
    languages?: readonly string[];
    accountContext?: true | 'verified-agent';
    ownerAdapters?: DiscoveryOwnerAdapterSlots;
    accounts?: AccountDiscoverySource;
    omittedKinds?: readonly DiscoveryOmittedKind[];
}): Promise<DiscoveryRegistry & import("./discovery.ts").DiscoveryOwnerRegistry>;
export type DiscoveryTarget = {
    prefix: string;
    generation: number;
    uuid: string;
    incarnation: string;
};
export type DiscoveryProjection = ReturnType<typeof createDiscoveryProjection>;
export type DiscoveryProjectionContext = Readonly<{
    deadline: number;
    signal?: AbortSignal;
}>;
type HeldDiscoveryTarget = {
    client: PoolClient;
    index: string;
    acknowledge(): Promise<void>;
    context?: DiscoveryProjectionContext;
};
export declare class DiscoveryPhysicalTargetChangedError extends Error {
    constructor();
}
/** Native mixed identity is its allocation incarnation AND engine UUID, never a Subject writer alias. */
export declare function readDiscoveryWriterPhysicalTarget(pool: Pick<Pool, 'query'>, search: OpenSearch, index: string): Promise<{
    incarnation: string;
    allocation: string;
    writeAlias: string;
}>;
type DiscoveryWriteEffect<Action extends AnyDiscoveryIndexAction, Key extends DiscoveryDocumentKey> = Readonly<{
    key: Key;
    action: Action;
    winner: unknown;
    evidence: Readonly<{
        kind: 'bulk';
        bulk: unknown;
    }> | Readonly<{
        kind: 'recovered';
        refresh: unknown;
    }>;
}>;
export type DiscoveryRepairEffect = DiscoveryWriteEffect<DiscoveryIndexAction, DiscoveryKey>;
/** Search visibility belongs to the exact keyed winner; copy settlement is insufficient. */
export declare function readDiscoveryRepairWinner(search: OpenSearch, index: string, action: AnyDiscoveryIndexAction): Promise<unknown>;
/** The original search-visible winner remains part of the retained native repair provenance. */
export declare function validateDiscoveryRepairWinner(index: string, action: AnyDiscoveryIndexAction, body: unknown): void;
/** Session custody spans the external effect, but no database transaction/row lock does. */
export declare function withDiscoveryTarget<T>(pool: Pool, search: OpenSearch, target: DiscoveryTarget, work: (client: PoolClient, index: string) => Promise<T>, purge?: boolean, context?: DiscoveryProjectionContext): Promise<T>;
export declare const copyLocator: (target: DiscoveryTarget) => string;
/** One writer for population, replay and repair, with durable native deletion high water. */
export declare function createDiscoveryProjection(options: {
    pool: Pool;
    search: OpenSearch;
    registry: DiscoveryRegistry;
    listing: SubjectListingSource;
    target: DiscoveryTarget;
    metadataProducers?: DiscoveryMetadataProducers;
}): {
    project: (partition: number, input: readonly DiscoveryKey[], atLeast?: bigint, repair?: boolean, births?: ReadonlySet<string>, admission?: BookBirthAdmission) => Promise<void>;
    createBookBirthAdmission: () => (home: number) => {
        eligible: (writer: import("./discovery-book-dispatch.ts").BookBirthDispatcher, partition: number) => boolean;
        skip(): void;
        dispatch(write: Omit<BookBirthWrite, 'home'>): Promise<BookBirthDisposition>;
    };
    creditDependents: (query: CreditDependentQuery) => Promise<CreditDependents>;
    prepareRepair: (id: string, obligation: bigint, owner?: DiscoveryKey['owner']) => Promise<DiscoveryIndexAction[]>;
    applyRepair: (actions: readonly DiscoveryIndexAction[]) => Promise<Readonly<{
        key: DiscoveryKey;
        action: DiscoveryIndexAction;
        winner: unknown;
        evidence: Readonly<{
            kind: 'bulk';
            bulk: unknown;
        }> | Readonly<{
            kind: 'recovered';
            refresh: unknown;
        }>;
    }>[]>;
    prepareReviews: (refresh: ReviewDiscoveryRefresh, ids: readonly string[], context?: DiscoveryProjectionContext) => Promise<SecondScopeDiscoveryIndexAction[]>;
    applyReviews: (actions: readonly SecondScopeDiscoveryIndexAction[], held: HeldDiscoveryTarget) => Promise<void>;
    applyNativeActions: (actions: readonly AnyDiscoveryIndexAction[]) => Promise<Readonly<{
        key: DiscoveryDocumentKey;
        action: AnyDiscoveryIndexAction;
        winner: unknown;
        evidence: Readonly<{
            kind: 'bulk';
            bulk: unknown;
        }> | Readonly<{
            kind: 'recovered';
            refresh: unknown;
        }>;
    }>[]>;
    hasMetadataPopulation: (kind: DiscoveryMetadataKind) => Promise<boolean>;
    prepareOwnerPageActions: (kind: DiscoveryMetadataKind, partition: number, snapshot: {
        position: bigint;
        keys: readonly import('./discovery-documents.ts').SecondScopeDiscoveryKey[];
        records: readonly import('./discovery-documents.ts').SecondScopeDiscoveryRecord[];
    }) => SecondScopeDiscoveryIndexAction[];
    prepareOwnerActions: (kind: DiscoveryMetadataKind, partition: number, ids: readonly string[]) => Promise<{
        position: bigint;
        keys: any[];
        records: readonly Readonly<{
            key: import("./discovery-api.ts").DiscoveryOwnerKey;
            revision: bigint;
            sourceVersion: string | null;
            names: readonly string[];
            descriptions: readonly string[];
            nameSort: string | null;
        }>[];
        actions: SecondScopeDiscoveryIndexAction[];
    }>;
    projectOwner: (kind: DiscoveryMetadataKind, partition: number, ids: readonly string[]) => Promise<Readonly<{
        key: DiscoveryDocumentKey;
        action: AnyDiscoveryIndexAction;
        winner: unknown;
        evidence: Readonly<{
            kind: 'bulk';
            bulk: unknown;
        }> | Readonly<{
            kind: 'recovered';
            refresh: unknown;
        }>;
    }>[] | undefined>;
    ownerPosition: (kind: DiscoveryMetadataKind, partition: number) => Promise<bigint>;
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
    registry: DiscoveryRegistry;
    target: DiscoveryTarget;
    listing: SubjectListingSource;
};
/** Terminal work is located from Search's own copy inventory, never inferred from a missing source. */
export declare function eraseDiscoveryAccount(pool: Pool, search: OpenSearch, registry: DiscoveryRegistry, accountId: string, inputLimit?: number): Promise<void>;
/** A physically deleted generation may still own an open erasure locator. */
export declare function registerRetiredErasure(pool: Pool, target: DiscoveryTarget, accountId: string): Promise<import("../command/command.ts").CommandOutcome<boolean>>;
export {};

import type { RetainedSearchContinuation } from './cursor.ts';
import type { SearchHit, SubjectHit } from './query.ts';
import { type RetainedUsefulPage } from './useful-page.ts';
import type { Pool } from 'pg';
import type { DiscoveryRegistry, DiscoveryConsumerCaptureInput, DiscoveryEngineHit } from './discovery.ts';
import type { DiscoveryProducerEntry } from './discovery-api.ts';
import { readBookDiscoveryScope } from './discovery-owner-registry.ts';
import { type DiscoveryTarget } from './account-discovery.ts';
import type { GenerationPublicationJob, SearchGenerationPublication } from './generation-publication.ts';
import type { Access } from '../request/access.ts';
import type { KernelClock } from '../clock.ts';
import { type PublicSuggestionOperations } from './public-suggestion.ts';
import type { BookViewSettlement, PublicFilterConsumerCapture, PublicFilterConsumerCaptureInput, PublicFilterConsumerContext, PublicFilterConsumerJob, PublicFilterConsumerOperations, PublicDiscoveryConsumerOperations, PublicFilterConsumerUnavailable, PublicFilterQueriedObservation, PublicSuggestionCaptureInput } from './public-filter-consumer-contract.ts';
import { type OpenSearch } from './opensearch.ts';
import type { CreditSearchSource } from './credit-search.ts';
import type { FacetDiscoveryProvider } from './facet-discovery-native.ts';
import type { FacetAccessObservationPort } from './facet-access-port.ts';
import { type QueryPrivacyConsumer } from './query-privacy-consumer.ts';
import { type BookCandidateCoverage, type DiscoveryCandidateRegistration } from './discovery-candidate-coverage.ts';
import type { BookRankPublisher } from './book-rank-publication.ts';
export type DefaultPublicFilterRuntimeConfig = Readonly<{
    pool: Pool;
    routeKey: Uint8Array;
    access: Access;
    search: OpenSearch;
    prefix: string;
    clock: KernelClock;
    creditSearch?: CreditSearchSource;
    subjectAckProtocol?: 1;
    subjectSubscriptionProtocol?: 1;
    catalogueProperties?: readonly string[];
    discoveryProducers?: DiscoveryProducerEntry;
    /** Composition-bound Access observation; omitted fixtures keep throwing through. */
    facetAccess?: FacetAccessObservationPort;
    /** An injected worker services the exact published Book pointer outside ordinary publication. */
    bookRankPublisher?: BookRankPublisher;
}>;
export type BoundPublicRequest = Readonly<{
    operations: PublicFilterConsumerOperations;
    capture: PublicFilterConsumerCapture;
}>;
type DiscoveryPopulation = 'home' | 'book-filters';
type DiscoveryOpenMode = 'shared' | 'enrollment' | 'book-view';
type BookDiscoverySelection = NonNullable<Awaited<ReturnType<typeof readBookDiscoveryScope>>>;
type BookViewPublication = {
    status: 'published' | 'waiting' | 'superseded';
} | {
    status: 'repair';
    job: PublicFilterConsumerJob;
};
export type DefaultPublicFilterRuntime = Readonly<{
    /** Pins the active mixed physical allocation; retained roots must still address that allocation. */
    openDiscovery(registry: DiscoveryRegistry, scope: DiscoveryTarget, digest: string, context: PublicFilterConsumerContext, queried?: PublicFilterQueriedObservation, mode?: DiscoveryOpenMode, bookSelection?: BookDiscoverySelection): Promise<PublicDiscoveryConsumerOperations>;
    prepareDefaultHome(target: DiscoveryTarget, context: PublicFilterConsumerContext, population?: DiscoveryPopulation): Promise<PublicFilterConsumerJob | undefined>;
    publishDefaultHomeView(target: DiscoveryTarget, context: PublicFilterConsumerContext): Promise<void>;
    resolveDefaultHomeCandidateRegistration(target: DiscoveryTarget, registry: DiscoveryRegistry, context: PublicFilterConsumerContext): Promise<DiscoveryCandidateRegistration | undefined>;
    /** Observe the named Book receipt and physical checkpoint. Publication must revalidate under its own custody. */
    readBookCandidateCoverage(target: DiscoveryTarget, context: PublicFilterConsumerContext): Promise<BookCandidateCoverage>;
    publishBookView(target: DiscoveryTarget, context: PublicFilterConsumerContext, settlement?: BookViewSettlement): Promise<BookViewPublication>;
    publication: SearchGenerationPublication;
    enrollPublication(job: GenerationPublicationJob, context: PublicFilterConsumerContext, active: () => boolean): Promise<{
        status: 'progress' | 'reconciled';
        sourceAdvanced?: boolean;
    } | Pick<PublicFilterConsumerUnavailable, 'status' | 'reason'>>;
    preparePublication(generation: number, context: PublicFilterConsumerContext): ReturnType<SearchGenerationPublication['prepare']>;
    readScopedSuggestion?(plan: PublicSuggestionCaptureInput, context: PublicFilterConsumerContext, receive: (hits: readonly SearchHit[], exhausted: boolean) => Promise<number>): Promise<Readonly<{
        hits: readonly SearchHit[];
        finish(): Promise<boolean>;
    }> | undefined>;
    readTerminalSuggestion?(plan: PublicSuggestionCaptureInput, context: PublicFilterConsumerContext): Promise<Readonly<{
        hits: readonly SubjectHit[];
        finish(): Promise<boolean>;
    }> | undefined>;
    readTerminalSubject?(plan: PublicFilterConsumerCaptureInput, context: PublicFilterConsumerContext): Promise<Readonly<{
        hits: readonly SearchHit[];
        incarnation: string;
        finish(): Promise<boolean>;
    }> | undefined>;
    bindRequest(request: Readonly<{
        plan: PublicFilterConsumerCaptureInput;
        snapshot: 'pit' | 'prepared' | 'bounded-relevance';
    }>, context: PublicFilterConsumerContext, acceptedRelease?: string, bookPage?: object): Promise<BoundPublicRequest>;
    /** Reopen a factory for retained producer state without recapturing or resetting its allowance. */
    resumeRequest(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext, acceptedRelease?: string, bookPage?: object): Promise<PublicFilterConsumerOperations>;
    bindSuggestion(request: PublicSuggestionCaptureInput, context: PublicFilterConsumerContext): Promise<Readonly<{
        operations: PublicSuggestionOperations;
        capture: PublicFilterConsumerCapture;
    }>>;
    repair(job: PublicFilterConsumerJob, context: PublicFilterConsumerContext): Promise<Awaited<ReturnType<PublicFilterConsumerOperations['repairStep']>> | {
        status: 'retired';
    }>;
    readTerminalDiscovery?(plan: DiscoveryConsumerCaptureInput, registry: DiscoveryRegistry, scope: DiscoveryTarget, meaning: import('../semantic/public-filter-source-contract.ts').PublicFilterProjectionMeaning, context: PublicFilterConsumerContext, pinnedBootstrap?: string): Promise<{
        hits: readonly DiscoveryEngineHit[];
        directory: string;
        physicalTarget: string;
        incarnation: string;
        generation: number;
        finish(): Promise<boolean>;
    } | undefined>;
    releaseExhausted(operations: PublicFilterConsumerOperations, queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext, dispose: () => Promise<void>): Promise<void>;
    closeRetainedObservation(queried: PublicFilterQueriedObservation, context: PublicFilterConsumerContext, book?: true): Promise<void>;
    /** Typed currentness and aggregate proofs over retained capture/query/repair. */
    privacy(operations: PublicFilterConsumerOperations): QueryPrivacyConsumer;
    /** Trusted native facet composition; omitted generation or meaning stays closed. */
    facetProvider(context?: PublicFilterConsumerContext): Promise<FacetDiscoveryProvider | undefined>;
    close(context?: PublicFilterConsumerContext): Promise<void>;
}>;
export declare function searchBeforeDeadline(search: OpenSearch, context: PublicFilterConsumerContext): OpenSearch;
/** Trusted default composition. Neither Source nor Actor nor physical identity is injectable. */
export declare function createDefaultPublicFilterRuntime(config: DefaultPublicFilterRuntimeConfig): DefaultPublicFilterRuntime;
export type PublicSearchRead<T> = Readonly<{
    page: RetainedUsefulPage<T>;
    continuation: RetainedSearchContinuation;
    /** Must follow ALL response/source/summary work, even on an exhausted empty page. */
    finalize: () => Promise<void>;
    /** Releases exhausted observations only, after final disclosure has completed. */
    release: () => Promise<void>;
    /** Always called by the response owner, including hydration/cursor/final failures. */
    dispose: () => Promise<void>;
}>;
/** Execute against ONE native captured observation, never against a live alias.
 * Native methods enforce SQL/point/byte/search ceilings across this root, including
 * final authority. This layer additionally limits rounds and actual raw window work.
 */
export declare function readPublicSearchPage<T>(options: {
    operations: PublicFilterConsumerOperations;
    plan: PublicFilterConsumerCaptureInput;
    context: PublicFilterConsumerContext;
    continuation?: RetainedSearchContinuation;
    /** The default runtime already performed the actual bound capture. */
    capture?: PublicFilterConsumerCapture;
    /** Existing durable preparation delivery, when installed by the host. */
    prepare?: (job: PublicFilterConsumerJob) => Promise<void>;
    releaseExhausted?: DefaultPublicFilterRuntime['releaseExhausted'];
    /** A trusted planner choice. Prepared is the conservative default, not a claim of readiness. */
    snapshot?: 'pit' | 'prepared';
    check: (hits: readonly SearchHit[]) => Promise<ReadonlyMap<SearchHit, T>>;
    canonicalId: (value: T) => string;
}): Promise<PublicSearchRead<T>>;
export {};

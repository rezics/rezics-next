import { type RealmEntryActionRuntime } from '../community/realm-discovery-entry.ts';
import { type RealmEntryFollowProducer } from './realm-entry.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ProblemError } from '../http/problem-error.ts';
import { nativeDiscoveryRegistry } from './account-discovery.ts';
import { readBookDiscoveryScope, type BookRankGrantHint } from './discovery-owner-registry.ts';
import type { DiscoveryFeedSearch, DiscoveryPage, DiscoveryProducerEntry } from './index.ts';
import type { DiscoveryConsumerCaptureInput } from './discovery-api.ts';
import { type DiscoverySearch, type BookRankWindowCursor, type RankedBookWindow, type RetainedDiscoveryRead, type RetainedDiscoverySearch } from './discovery-service.ts';
import type { DiscoverySubjectRefusal, SubjectHomePositionObservation } from './discovery-current.ts';
import type { BookRankDisclosureRefusal } from './book-rank-window-reader.ts';
import { type BookCardPublicationReader } from './book-card-opening.ts';
import { createHomeOrderBudget } from './home-order-budget.ts';
import { type DefaultPublicFilterRuntimeConfig } from './public-runtime.ts';
import { type DiscoveryKindDirectoryRead } from './discovery-kind-directory.ts';
import type { SearchDisclosureApplication } from './disclosure-application.ts';
import type { AdmissionYield } from '../http/admission.ts';
import type { StockBookRankBorrow } from './stock-book-rank-window.ts';
import type { PublicFilterConsumerUnavailable } from './public-filter-consumer-contract.ts';
import { type BookRankEvent, type ObserveBookRank, type PublicFilterCaptureWitness } from './public-filter-coverage-page.ts';
import type { PublicFilterProjectionMeaning, PublicFilterSource } from '../semantic/public-filter-source-contract.ts';
export type DiscoveryServingObservation = Readonly<{
    generation: number | null;
    generationState?: string;
    captureRole?: 'enrollment' | 'serving';
    witness?: PublicFilterCaptureWitness | undefined;
    homeCost?: ReturnType<ReturnType<typeof createHomeOrderBudget>['observedCost']>;
    remainingAtStartMs?: number;
    subjectHome?: SubjectHomePositionObservation;
    rankRole?: 'first' | 'borrow' | 'next';
    rankGroupSize?: number;
    stage: 'allocation' | 'capture' | 'query' | 'current' | 'presentation' | 'repair' | 'capability' | 'final' | 'book_rank';
    result: 'no_active_generation' | 'active' | 'book-view' | 'captured' | 'progress' | 'settled' | 'queried' | 'preparing' | 'capability_changed' | 'published_realm_reader_missing' | 'book_cards_opened' | 'book_cards_recovering' | 'session_reused' | 'session_changed' | 'session_stock' | 'session_parent' | 'session_inputs' | 'session_identity' | 'session_scope' | 'session_owner' | 'session_lifetime' | 'session_access' | 'session_sealed' | 'list_facts_changed' | 'public_figures_changed' | 'finished' | ProblemError['code'] | DiscoverySubjectRefusal | BookRankEvent | BookRankDisclosureRefusal | PublicFilterConsumerUnavailable['reason'];
}>;
export type DefaultDiscoverySearchConfig = DefaultPublicFilterRuntimeConfig & {
    keys: KeyRing;
    disclosure?: SearchDisclosureApplication;
    /** Real wall time for the realm-entry deadlines of discovery pages, supplied by composition. */
    deadlineNow: () => number;
    realmEntryActions?: RealmEntryActionRuntime;
    realmEntryFollow?: RealmEntryFollowProducer;
    bookCardPublications?: BookCardPublicationReader;
    homeOrderedView?: true;
    signedBookRank?: true;
    readBookRankWindow?(input: Readonly<{
        plan: DiscoveryConsumerCaptureInput;
        registry: Awaited<ReturnType<typeof nativeDiscoveryRegistry>>;
        target: NonNullable<NonNullable<Awaited<ReturnType<typeof readBookDiscoveryScope>>>['scope']>;
        meaning: PublicFilterProjectionMeaning & {
            head: number;
        };
        source: PublicFilterSource;
        subjects: DiscoveryProducerEntry['subjects'];
        deadline: number;
        rankGrantHint?: BookRankGrantHint | null;
        waitForRank?: AdmissionYield;
        signal?: AbortSignal;
        resume?: BookRankWindowCursor;
        stockUntil?: number;
        stockFirst?: StockBookRankBorrow;
        publicSession?: import('./public-book-session.ts').BookSessionCapture;
        observeRefusal?(reason: BookRankDisclosureRefusal): void;
        observeRank?: ObserveBookRank;
    }>): Promise<RankedBookWindow | undefined>;
    observeServing?(observation: DiscoveryServingObservation): void;
};
export type DefaultDiscoverySearch = Readonly<{
    search: DiscoverySearch;
    kinds: DiscoveryKindDirectoryRead;
    feed: DiscoveryFeedSearch;
    open: RetainedDiscoverySearch;
    close(): Promise<void>;
}>;
/** Publication owns the retained read until both private and public final authority have completed. */
export declare function readAdmittedDiscoveryPage(read: Pick<RetainedDiscoveryRead, 'search' | 'finish' | 'close'>, assemble: (page: DiscoveryPage) => Promise<Readonly<{
    page: DiscoveryPage;
    viewerCurrent: boolean;
    afterFinish?(page: DiscoveryPage): DiscoveryPage;
}>>): Promise<DiscoveryPage>;
/** Default public catalogue/Account candidates, also consumed by the home feed with its current Actor.
 * Source owns whole-population readiness. Neither a local census nor returned summaries replace it.
 */
export declare function createDefaultDiscoverySearch(config: DefaultDiscoverySearchConfig, producers: DiscoveryProducerEntry): DefaultDiscoverySearch;

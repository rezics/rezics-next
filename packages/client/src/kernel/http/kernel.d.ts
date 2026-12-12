import { checkInRoutes } from '../incentive/check-in-routes.ts';
import { contributionProgressRoutes } from '../incentive/routes.ts';
import type { FirstPostViewPorts } from '../incentive/receipt-view.ts';
import { type ContentHttpRoutes } from '../content/http.ts';
import { type CommerceMoneyPolicy } from '../commerce/money.ts';
import type { CurrentConsentReader } from '../access/auth-consent.ts';
import { type CommunityHttpDeclaration } from '../community/http-declaration.ts';
import { zoneRoutes } from '../zones/index.ts';
import type { Elysia } from 'elysia';
import { viewerActionsRoutes, type ViewerActionResources, type ViewerActionBindings } from '../access/viewer-actions.ts';
import { accessRoutes } from '../access/routes.ts';
import { erasureStatusRoutes } from '../access/erasure-status-route.ts';
import { exposureRoutes } from '../access/gates/routes.ts';
import { achievementRoutes } from '../achievement/routes.ts';
import { messagingRoutes } from './messaging.ts';
import { messagingDeliveryRoutes } from './messaging-delivery.ts';
import { payoutRoutes } from '../commerce/payout-routes.ts';
import { commerceRoutes, type CommerceDependencies } from '../commerce/routes.ts';
import { buyerPaymentMethodRoutes, type BuyerPaymentMethodsRail } from '../commerce/buyer-payment-method-routes.ts';
import { economyRoutes } from '../economy/routes.ts';
import { geoRoutes } from '../geo/routes.ts';
import { type KernelGeoDependencies } from '../composition/geo.ts';
import { placeRoutes } from '../geo/gazetteer/http.ts';
import type { GeoSpatialProjection } from '../geo/reader.ts';
import { spatialAnnotationRoutes } from '../geo/spatial-routes.ts';
import { geoSubscriptionRoutes } from '../library/geo-subscription-routes.ts';
import { economySpotRoutes, type SpotAccessPort } from '../economy/spot-routes.ts';
import { economyAuctionRoutes, type EconomyAuctionPort } from '../economy/auction-routes.ts';
import { economyMarketRoutes, type EconomyMarketPort } from '../economy/market-routes.ts';
import { economyMarketRepairRoutes, type EconomyMarketRepairPort } from '../economy/market-repair-routes.ts';
import { economyTestFundingRoutes, type EconomyTestFundingPort } from '../economy/test-funding-routes.ts';
import { economyPredictionRoutes } from '../economy/prediction-routes.ts';
import type { PredictionParticipantPort } from '../economy/prediction/contract.ts';
import type { EconomyWalletPort } from '../economy/contract.ts';
import { collectionRoutes } from '../library/collection-routes.ts';
import { continueRoutes } from '../library/continue-routes.ts';
import { feedRoutes } from '../content/feed-routes.ts';
import { personalLabelRoutes } from '../library/label-routes.ts';
import { pinRoutes } from '../library/pin-routes.ts';
import { progressRoutes } from '../library/progress-routes.ts';
import { readingInsightsRoutes } from '../library/reading-insights-routes.ts';
import { yearlyCompletionGoalRoutes } from '../library/yearly-goal-routes.ts';
import { diaryRoutes } from '../library/diary-routes.ts';
import { hostedReadingRoutes } from '../library/hosted-reading-routes.ts';
import { type RatingCapabilities, type RatingHttpApp } from '../rating/module.ts';
import type { ContentBoardDependencies } from '../content/boards.ts';
import { type DisclosureBarrier, type PageDisclosureBarrier } from '../content/reads.ts';
import type { TurnstileVerifier } from '../content/turnstile.ts';
import type { ContentRuntime } from '../content/runtime.ts';
import { bangumiImportRoutes } from '../library/list-import-bangumi-routes.ts';
import { malImportRoutes } from '../library/list-import-mal-routes.ts';
import { libraryExportRoutes } from '../library/library-export-routes.ts';
import { libraryArchiveMergeRoutes } from '../library/library-archive-merge-routes.ts';
import { passageNotebookRoutes } from '../library/passage-notebook-routes.ts';
import { copyArchiveRoutes } from '../library/copy-archive-routes.ts';
import { libraryArchiveCollectionRecoveryRoutes } from '../library/library-archive-collection-recovery-routes.ts';
import { personalLibraryRoutes } from '../library/personal-routes.ts';
import { aniListImportRoutes } from '../library/list-import-anilist-routes.ts';
import { vndbImportRoutes } from '../library/list-import-vndb-routes.ts';
import { goodreadsImportRoutes } from '../library/list-import-goodreads-routes.ts';
import { type ShelfNativeReadBindings } from '../library/shelf-reader-defaults.ts';
import { type ContentShelfTitleInputs } from '../library/shelf-title-content-source.ts';
import type { ShelfTypeDigest } from '../library/shelf-type-keys.ts';
import { profileRoutes } from '../presentation/http/profiles.ts';
import type { Access, AccessConfig, AccessFactory, AccessRealmRoleReader } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';
import { type WorkClient } from '../work/client.ts';
import { profileContributionSearchRoutes } from '../search/profile-activity-http.ts';
import { recentSearchRoutes } from '../search/recent-searches.ts';
import { searchRoutes } from '../search/http/routes.ts';
import type { SearchService as SearchRuntime } from '../search/service-scope.ts';
import { definitionRoutes } from '../semantic/http/definitions.ts';
import type { DefinitionImportRoutes, SubjectReadingApplication } from '../semantic/index.ts';
import { contextRoutes } from '../semantic/http/contexts.ts';
import { bulkRoutes } from '../semantic/http/bulk.ts';
import { sourceRecordRoutes } from '../semantic/http/source-records.ts';
import { providerReviewQueueRoutes } from '../semantic/http/provider-review-queue.ts';
import { withdrawnProposalRoutes } from '../semantic/http/withdrawn-proposals.ts';
import { subjectPageRoutes } from '../semantic/http/subject-pages.ts';
import { createApp } from './app.ts';
import { launcherDistributionRoutes } from '../launcher/routes.ts';
import { atlasRoutes } from '../atlas/routes.ts';
import { templateRoutes } from '../templates/routes.ts';
import { applicationDataRoutes } from '../application-data/routes.ts';
import { atlasExplorationRoutes } from '../application-data/atlas.ts';
import { footprintRoutes } from '../footprint/routes.ts';
import { privateFileRoutes } from '../private-files/routes.ts';
import type { SteamPlaytimeLookup } from '../footprint/steam.ts';
export type KernelDependencies = Parameters<typeof createApp>[0] & {
    routeKey: Uint8Array;
    rating?: RatingCapabilities;
    /** Trusted post-catalogue binding; runs before the host admits any request. */
    onAccessReady?: (access: Access, viewerActions: {
        resources: ViewerActionResources;
        bindings: ViewerActionBindings;
    }) => void;
    /** Dedicated durable HMAC configuration, independent of ephemeral token defaults. */
    receiptKeys?: KeyRing;
    /** Trusted modules mount declarations before composition validation. */
    modules?: readonly ((app: ReturnType<typeof createApp>) => void)[];
    /** Composed Semantic native reads; Semantic's route facade serves older direct hosts. */
    subjectReading?: SubjectReadingApplication;
    viewerActionResources?: ViewerActionResources;
    resourceRoles?: import('../access/resource-roles.ts').ResourceRoleCatalogue;
    /** Trusted domain time only; authentication and request budgets retain real time. */
    clock?: () => Date;
    footprintSteamPlaytime?: SteamPlaytimeLookup;
    /** Real wall time for request deadlines; defaults to the system clock at composition. */
    deadlineNow?: () => number;
    commerce?: CommerceDependencies;
    buyerPaymentMethods?: BuyerPaymentMethodsRail;
    achievementNode?: string;
    economy?: EconomyWalletPort;
    geo?: KernelGeoDependencies;
    geoSpatial?: GeoSpatialProjection;
    economySpot?: SpotAccessPort;
    economyMarket?: EconomyMarketPort;
    economyAuction?: EconomyAuctionPort;
    /** Includes the development auction declaration in the generated contract. */
    describeEconomyAuction?: true;
    economyMarketRepair?: EconomyMarketRepairPort;
    economyTestFunding?: EconomyTestFundingPort;
    economyPrediction?: PredictionParticipantPort;
    contributionTrialView?: (deadline: number) => FirstPostViewPorts | null;
    moneyPolicy?: CommerceMoneyPolicy;
    content?: ContentRuntime & Partial<Pick<ContentBoardDependencies, 'cursorNow'>> & {
        readConsent?: CurrentConsentReader;
        /** Explicit host override; ordinary Kernel composition installs the native producer when absent. */
        shelfTitleInputs?: ContentShelfTitleInputs;
        now?: () => number;
        id?: () => string;
        /** Composed-test timing seam between a read's initial and final disclosure; absent in production. */
        disclosureBarrier?: DisclosureBarrier;
        pageDisclosureBarrier?: PageDisclosureBarrier;
    };
    search?: SearchRuntime;
    /** Native shelf maintenance bindings; absence is a typed preparing response, never ready empty data. */
    shelves?: ShelfNativeReadBindings;
    /** Per-kernel private Type dictionary digest; defaults to SHA-256. */
    shelfTypeDigest?: ShelfTypeDigest;
    /** Optional entry preparation observation, after release of the source snapshots. */
    typeSourceObserved?: import('../library/type-preparation-contract.ts').TypePreparationSourceObserved;
    /** Trusted owner for the original funded frame around each complete private loan HTTP operation. */
    loanHttpWork?: import('../library/loan-operation-bounds.ts').LoanHttpWorkOwner;
    discovery?: import('../search/discovery-service.ts').DiscoverySearch;
    discoveryKinds?: import('../search/discovery-kind-directory.ts').DiscoveryKindDirectoryRead;
    feedDiscovery?: import('../search/index.ts').DiscoveryFeedSearch;
    /** Trusted verifier binding; runtime secret/env composition belongs to the service. */
    reports?: {
        anonymousVerifier?: TurnstileVerifier;
    };
    /** Enqueue-only client. Tests close the instance they pass. */
    workClient?: WorkClient;
    /** Test and deployment override for the kernel-registered current Realm role reader. */
    realmRoleReader?: AccessRealmRoleReader;
};
/** A Realm's read grant gates every content item on its boards. Bind the
 * relationship before checkout, then recheck it with both read formulas at T.
 * Wrapping is identity-preserving: parent Content and worker authorization share
 * one wrap of the mounted Access.
 */
export declare function realmAwareContentAccess(access: Access): Access;
export declare class KernelAccessCompositionError extends Error {
    constructor();
}
/** One Access per kernel, built on first use after composition from the complete
 * mounted catalogue; composition code receives Access lazily. Standalone test
 * compositions may supply their already-complete catalogue in resolveAccess.
 */
export declare function createKernelAccessResolver(options: {
    pool: Pool;
    tokens: KeyRing;
    clock: () => Date;
    /** Real wall time for the Realm membership role reader's request deadlines. */
    deadlineNow: () => number;
    access?: Access | AccessFactory;
    realmRoleReader?: AccessRealmRoleReader;
    /** Undefined until the kernel has mounted its last route. */
    composedActions?: () => AccessConfig['actions'] | undefined;
}): {
    resolveAccess: (config: AccessConfig) => Access;
    realmRoleReader: AccessRealmRoleReader;
};
/** Complete native declarations and composition checks, without compiling an HTTP request host. */
export declare function createKernelActionCatalogue(dependencies: KernelDependencies): AccessConfig['actions'];
/** The route key must stay the same across restarts, or retries lose their receipts. */
export declare function createKernel(dependencies: KernelDependencies): Kernel;
type ZoneComposition = Omit<ReturnType<typeof zoneRoutes>, '~Routes'> & {
    '~Routes': {
        v1: Pick<ReturnType<typeof zoneRoutes>['~Routes']['v1'], 'zones' | 'platform'>;
    };
};
type KernelComposition = ZoneComposition & ReturnType<typeof launcherDistributionRoutes> & ReturnType<typeof atlasRoutes> & ReturnType<typeof templateRoutes> & ReturnType<typeof applicationDataRoutes> & ReturnType<typeof atlasExplorationRoutes> & ReturnType<typeof footprintRoutes> & ReturnType<typeof privateFileRoutes> & ReturnType<typeof profileContributionSearchRoutes> & ReturnType<typeof recentSearchRoutes> & ReturnType<typeof viewerActionsRoutes> & RatingHttpApp & ReturnType<typeof collectionRoutes> & ReturnType<typeof continueRoutes> & ReturnType<typeof feedRoutes> & ReturnType<typeof pinRoutes> & ReturnType<typeof personalLabelRoutes> & ReturnType<typeof personalLibraryRoutes> & ReturnType<typeof bangumiImportRoutes> & ReturnType<typeof malImportRoutes> & ReturnType<typeof aniListImportRoutes> & ReturnType<typeof vndbImportRoutes> & ReturnType<typeof goodreadsImportRoutes> & ReturnType<typeof libraryExportRoutes> & ReturnType<typeof libraryArchiveMergeRoutes> & ReturnType<typeof passageNotebookRoutes> & ReturnType<typeof copyArchiveRoutes> & ReturnType<typeof libraryArchiveCollectionRecoveryRoutes> & ReturnType<CommunityHttpDeclaration['routes']> & ReturnType<typeof exposureRoutes> & ReturnType<typeof subjectPageRoutes> & ReturnType<typeof bulkRoutes> & ReturnType<typeof sourceRecordRoutes> & ReturnType<typeof profileRoutes> & ReturnType<typeof accessRoutes> & ReturnType<typeof erasureStatusRoutes> & ContentHttpRoutes & ReturnType<typeof searchRoutes> & ReturnType<typeof payoutRoutes> & ReturnType<typeof commerceRoutes> & ReturnType<typeof buyerPaymentMethodRoutes> & ReturnType<typeof economyRoutes> & ReturnType<typeof geoRoutes> & ReturnType<typeof placeRoutes> & ReturnType<typeof geoSubscriptionRoutes> & ReturnType<typeof spatialAnnotationRoutes> & ReturnType<typeof economySpotRoutes> & ReturnType<typeof economyMarketRoutes> & ReturnType<typeof economyAuctionRoutes> & ReturnType<typeof economyMarketRepairRoutes> & ReturnType<typeof economyTestFundingRoutes> & ReturnType<typeof achievementRoutes> & ReturnType<typeof messagingRoutes> & ReturnType<typeof messagingDeliveryRoutes> & ReturnType<typeof contributionProgressRoutes> & ReturnType<typeof checkInRoutes> & ReturnType<typeof economyPredictionRoutes> & ReturnType<typeof progressRoutes> & ReturnType<typeof readingInsightsRoutes> & ReturnType<typeof yearlyCompletionGoalRoutes> & ReturnType<typeof hostedReadingRoutes> & ReturnType<typeof diaryRoutes> & ReturnType<typeof contextRoutes> & ReturnType<typeof providerReviewQueueRoutes> & ReturnType<typeof withdrawnProposalRoutes>;
export type Kernel = KernelComposition;
type ClientRoutes<Routes, Base> = {
    [Key in keyof Routes]: Key extends keyof Base ? Base[Key] extends {
        body: unknown;
        response: unknown;
    } ? Base[Key] : ClientRoutes<Routes[Key], Base[Key]> : Routes[Key];
};
/** createKernel guarantees one parameter name for each route position. */
export type ClientKernel = Elysia<KernelComposition['~Prefix'], 'local', KernelComposition['~Singleton'], KernelComposition['~Definitions'], KernelComposition['~Metadata'], ClientRoutes<KernelComposition['~Routes'], ReturnType<typeof definitionRoutes>['~Routes']> & DefinitionImportRoutes, KernelComposition['~Ephemeral'], KernelComposition['~Volatile']>;
export {};

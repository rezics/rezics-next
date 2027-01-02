import { inferenceRoutes } from '../ai/routes.ts';
import type { InferenceProvider } from '../ai/provider.ts';
import { checkInRoutes } from '../incentive/check-in-routes.ts';
import { contributionProgressRoutes } from '../incentive/routes.ts';
import type { FirstPostViewPorts } from '../incentive/receipt-view.ts';
import { zoneImageAccess } from '../zones/adapters/presentation-media.ts';
import {
  contentHttpDeclaration,
  prepareContentHttpValidators,
  readFollowablePage,
  type ContentHttpRoutes,
} from '../content/http.ts';
import { createModerationDirectoryReaders } from './moderation-directory-composition.ts';
import { createOperationCatalogue, LIBRARY_OPERATION_DECLARATIONS } from '@rezics/operations';
import { mountedOperations } from './operation-adapter.ts';
import { declaredActions } from './request.ts';
import { readCommerceMoneyPolicy, type CommerceMoneyPolicy } from '../commerce/money.ts';
import type { CurrentConsentReader } from '../access/auth-consent.ts';
import { type CommunityHttpDeclaration } from '../community/http-declaration.ts';
import { zoneRoutes } from '../zones/index.ts';
import { createNativeResourceReader, createResourceZoneTarget } from '../resource/native.ts';
import type { ResourceReader } from '../resource/reader.ts';
import { builtinCollectionId } from '../library/index.ts';
import { readFollowedAccounts } from '../library/followed-accounts.ts';
import { createPageFollowTargetAdapter, createRealmCategoryFollowTargetAdapter } from '../library/domain.ts';
import type { DefaultMetadata, DefaultSingleton, Elysia } from 'elysia';
import { ProblemError } from './problem.ts';
import { parseExposure } from '../access/gates/declaration.ts';
import {
  compileViewerActionBindings,
  viewerActionsRoutes,
  type ViewerActionResources,
  type ViewerActionResource,
  type ViewerActionBindings,
} from '../access/viewer-actions.ts';
import { createCommunityDeclaration, type CommunityDeclaration } from '../community/declaration.ts';
import { readFollowableRealmCategory, readFollowingRealmTargets } from '../community/following-realm-targets.ts';
import { accessRoutes } from '../access/routes.ts';
import { readPublicAccountCanonicalTargets } from '../access/adapters/index.ts';
import { erasureStatusRoutes } from '../access/erasure-status-route.ts';
import { exposureRoutes } from '../access/gates/routes.ts';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { readPublicIdentityObservations } from '../access/account-data.ts';
import { achievementRoutes } from '../achievement/routes.ts';
import { presenceRoutes } from './presence.ts';
import { messagingRoutes } from './messaging.ts';
import { messagingDeliveryRoutes } from './messaging-delivery.ts';
import { createNativeAchievementProfilePublicationReader } from '../achievement/post-observation-native.ts';
import { payoutRoutes } from '../commerce/payout-routes.ts';
import { commerceRoutes, type CommerceDependencies } from '../commerce/routes.ts';
import { buyerPaymentMethodRoutes, type BuyerPaymentMethodsRail } from '../commerce/buyer-payment-method-routes.ts';
import type { InferenceMeter } from '../economy/inference.ts';
import { economyInferenceRoutes } from '../economy/inference-routes.ts';
import { economyInferenceReviewRoutes, type EconomyInferenceReviewPort } from '../economy/inference-review-routes.ts';
import { economyRoutes } from '../economy/routes.ts';
import { inventoryBalanceRoutes, inventoryItemRoutes } from '../economy/inventory-routes.ts';
import { geoRoutes } from '../geo/routes.ts';
import { composeGeoReader, type KernelGeoDependencies } from '../composition/geo.ts';
import { composeGeoGazetteer } from '../composition/geo-gazetteer.ts';
import { geoSubscriptionSources } from '../composition/geo-runtime.ts';
import { composeNativeGeoSubscriptions } from '../composition/geo-subscription-native.ts';
import { placeRoutes } from '../geo/gazetteer/http.ts';
import type { GeoSpatialProjection } from '../geo/reader.ts';
import { createSpatialAnnotations, type SpatialAnnotations } from '../geo/spatial-application.ts';
import { spatialAnnotationRoutes } from '../geo/spatial-routes.ts';
import { createSpatialSourceReader } from '../geo/spatial-sources.ts';
import { geoSubscriptionRoutes } from '../library/geo-subscription-routes.ts';
import { economySpotRoutes, type SpotAccessPort } from '../economy/spot-routes.ts';
import { economyAuctionRoutes, type EconomyAuctionPort } from '../economy/auction-routes.ts';
import { economyMarketRoutes, type EconomyMarketPort } from '../economy/market-routes.ts';
import { economyMarketRepairRoutes, type EconomyMarketRepairPort } from '../economy/market-repair-routes.ts';
import { economyTestFundingRoutes, type EconomyTestFundingPort } from '../economy/test-funding-routes.ts';
import { giveawayRoutes, type GiveawayPort } from '../commerce/giveaways/routes.ts';
import { assetShopRoutes } from '../commerce/asset-shop-routes.ts';
import { workspaceRoutes } from '../library/workspace-routes.ts';
import { libraryResourceRoutes } from '../library/resource-routes.ts';
import type { WorkspacePort } from '../library/workspace.ts';
import type { AssetShopPort } from '../commerce/asset-shop-contract.ts';
import { economyPredictionRoutes } from '../economy/prediction-routes.ts';
import type { PredictionParticipantPort } from '../economy/prediction/contract.ts';
import type { EconomyInventoryPort, EconomyWalletPort } from '../economy/contract.ts';
import { listFavorites } from '../content/index.ts';
import { canCiteCollectionPost } from '../content/about-post.ts';
import { collectionRoutes } from '../library/collection-routes.ts';
import { completionRoutes } from '../library/completion-routes.ts';
import { continueRoutes } from '../library/continue-routes.ts';
import { feedRoutes } from '../content/feed-routes.ts';
import { personalLabelRoutes } from '../library/label-routes.ts';
import { pinRoutes } from '../library/pin-routes.ts';
import { progressRoutes } from '../library/progress-routes.ts';
import { readingDayRoutes } from '../library/reading-day-routes.ts';
import { readingReportRoutes } from '../library/reading-report-routes.ts';
import { readingInsightsRoutes } from '../library/reading-insights-routes.ts';
import { yearlyCompletionGoalRoutes } from '../library/yearly-goal-routes.ts';
import { diaryRoutes } from '../library/diary-routes.ts';
import { readingSignalsRoutes } from '../library/reading-signals-routes.ts';
import { collectionDesignationRoutes } from '../library/collection-designation-routes.ts';
import { ficRoutes } from '../library/fic-routes.ts';
import { hostedReadingRoutes } from '../library/hosted-reading-routes.ts';
import { createSessionCommands } from '../library/sessions.ts';
import {
  createRatingModule,
  createNativeRatingCapabilities,
  type RatingCapabilities,
  type RatingHttpApp,
} from '../rating/module.ts';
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
import { personalLibraryRoutes, type PersonalLibraryHttp } from '../library/personal-routes.ts';
import { aniListImportRoutes } from '../library/list-import-anilist-routes.ts';
import { vndbImportRoutes } from '../library/list-import-vndb-routes.ts';
import { goodreadsImportRoutes } from '../library/list-import-goodreads-routes.ts';
import { createGoodreadsCatalogueReader, goodreadsRowIsbn } from '../composition/library-goodreads.ts';
import { createDefaultShelfReads, type ShelfNativeReadBindings } from '../library/shelf-reader-defaults.ts';
import { createContentShelfTitleSource, type ContentShelfTitleInputs } from '../library/shelf-title-content-source.ts';
import { composeNativeContentShelfTitleInputs } from '../composition/content.ts';
import type { ShelfTypeDigest } from '../library/shelf-type-keys.ts';
import { createShelfMaintenanceOps } from '../library/shelf-maintenance-runtime.ts';
import {
  compilePersonalActionBindings,
  readViewerPersonalActionsPage,
  type ViewerPersonalActionsReader,
} from '../library/viewer-personal-actions.ts';
import { profileRoutes } from '../presentation/http/profiles.ts';
import type { Access, AccessConfig, AccessRealmRoleReader, Actor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { WorkClient } from '../work/client.ts';
import { profileContributionSearchRoutes } from '../search/profile-activity-http.ts';
import { recentSearchRoutes } from '../search/recent-searches.ts';
import type { searchRoutes } from '../search/http/routes.ts';
import type { SearchService as SearchRuntime } from '../search/service-scope.ts';
import { createNativeDefinitionCatalogue } from '../semantic/definition-catalogue.ts';
import { definitionRoutes } from '../semantic/http/definitions.ts';
import type { DefinitionImportRoutes, SubjectReadingApplication } from '../semantic/index.ts';
import { contextRoutes } from '../semantic/http/contexts.ts';
import { bulkRoutes } from '../semantic/http/bulk.ts';
import { chapterDiscoveryRoutes } from '../semantic/http/chapter-discovery.ts';
import { reviewedChoiceRoutes } from '../semantic/http/reviewed-choices.ts';
import { sourceRecordRoutes } from '../semantic/http/source-records.ts';
import type { subjectRoutes } from '../semantic/http/subjects.ts';
import { providerReviewQueueRoutes } from '../semantic/http/provider-review-queue.ts';
import { withdrawnProposalRoutes } from '../semantic/http/withdrawn-proposals.ts';
import {
  createSubjectPagePublication,
  mountSubjectPagePublication,
  type SubjectPagePublication,
} from '../semantic/subject-page-publication.ts';
import { createSubjectPageFeed, type SubjectPageFeed } from '../semantic/subject-page-feed.ts';
import { subjectPageRoutes } from '../semantic/http/subject-pages.ts';
import { createApp } from './app.ts';
import { launcherDistributionRoutes } from '../launcher/routes.ts';
import { canLinkFootprintProgress } from '../library/footprint-progress-link.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { atlasRoutes } from '../atlas/routes.ts';
import { openingRoutes } from '../openings/routes.ts';
import { pathRoutes } from '../paths/routes.ts';
import { templateRoutes } from '../templates/routes.ts';
import { applicationDataRoutes } from '../application-data/routes.ts';
import { accountSyncRoutes } from '../application-data/sync.ts';
import { atlasExplorationRoutes } from '../application-data/atlas.ts';
import { footprintRoutes } from '../footprint/routes.ts';
import { trashRoutes } from '../composition/trash.ts';
import { privateFileRoutes } from '../private-files/routes.ts';
import type { SteamPlaytimeLookup } from '../footprint/steam.ts';
import { actionCatalogue, type MountedRoute } from './request.ts';
import { declareKernelWriteRates } from './write-rate-routes.ts';
import { realmAwareContentAccess } from '../resource/content-access.ts';
import { prepareKernel } from './kernel-context.ts';
export { createKernelAccessResolver, KernelAccessCompositionError } from '../composition/kernel-access.ts';
export { realmAwareContentAccess };

type RealmParticipationCheck = ReturnType<CommunityDeclaration['createParticipation']>;

function compileGuestSecurity(routes: readonly MountedRoute[]) {
  const result = new Map<string, 'anonymous' | 'authenticated' | 'unknown'>();
  for (const route of routes) {
    const detail = route.hooks?.detail as Record<string, unknown> | undefined;
    if (!detail || typeof detail.operationId !== 'string') continue;
    const security = detail.security;
    const classification = !Array.isArray(security)
      ? 'unknown'
      : security.some(
            (requirement) =>
              typeof requirement === 'object' &&
              requirement !== null &&
              !Array.isArray(requirement) &&
              Object.keys(requirement).length === 0,
          )
        ? 'anonymous'
        : security.length > 0
          ? 'authenticated'
          : 'unknown';
    const prior = result.get(detail.operationId);
    result.set(detail.operationId, prior === undefined || prior === classification ? classification : 'unknown');
  }
  return result;
}

export type KernelDependencies = Parameters<typeof createApp>[0] & {
  presence?: import('../presence/store.ts').PresenceStore;
  routeKey: Uint8Array;
  rating?: RatingCapabilities;
  /** Trusted post-catalogue binding; runs before the host admits any request. */
  onAccessReady?: (
    access: Access,
    viewerActions: { resources: ViewerActionResources; bindings: ViewerActionBindings },
  ) => void;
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
  inferenceProvider?: InferenceProvider;
  describeHostedInference?: true;
  commerce?: CommerceDependencies;
  buyerPaymentMethods?: BuyerPaymentMethodsRail;
  achievementNode?: string;
  economy?: EconomyWalletPort;
  inferenceMeter?: InferenceMeter;
  inferenceHistory?: Pick<InferenceMeter, 'history'>;
  economyInferenceReview?: EconomyInferenceReviewPort;
  describeEconomyInference?: true;
  economyInventory?: EconomyInventoryPort;
  describeEconomyInventory?: true;
  geo?: KernelGeoDependencies;
  geoSpatial?: GeoSpatialProjection;
  economySpot?: SpotAccessPort;
  economyMarket?: EconomyMarketPort;
  economyAuction?: EconomyAuctionPort;
  /** Includes the development auction declaration in the generated contract. */
  describeEconomyAuction?: true;
  economyMarketRepair?: EconomyMarketRepairPort;
  economyTestFunding?: EconomyTestFundingPort;
  giveaways?: GiveawayPort;
  describeGiveaways?: true;
  assetShop?: AssetShopPort;
  describeAssetShop?: true;
  assetWorkspace?: WorkspacePort;
  describeAssetWorkspace?: true;
  economyPrediction?: PredictionParticipantPort;
  contributionTrialView?: (deadline: number) => FirstPostViewPorts | null;
  moneyPolicy?: CommerceMoneyPolicy;
  content?: ContentRuntime &
    Partial<Pick<ContentBoardDependencies, 'cursorNow'>> & {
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

  discovery?: import('../search/index.ts').DiscoverySearch;
  discoveryKinds?: import('../search/discovery-kind-directory.ts').DiscoveryKindDirectoryRead;
  feedDiscovery?: import('../search/index.ts').DiscoveryFeedSearch;
  /** Trusted verifier binding; runtime secret/env composition belongs to the service. */
  reports?: { anonymousVerifier?: TurnstileVerifier };
  /** Enqueue-only client. Tests close the instance they pass. */
  workClient?: WorkClient;
  /** Test and deployment override for the kernel-registered current Realm role reader. */
  realmRoleReader?: AccessRealmRoleReader;
};

/** Shared native mount for catalogue inspection and serving hosts. */
function mountKernel(dependencies: KernelDependencies, prepareJsonBodies: readonly string[] = []): Kernel {
  const host = prepareKernel(dependencies);
  const {
    clock,
    sourceClock,
    workClient,
    tokens,
    contentRuntime,
    communityAmbient,
    communityHttp,
    resolveAccess,
    realmRoleReader,
  } = host;
  const declared = contentHttpDeclaration();
  const operationCatalogue = createOperationCatalogue([...LIBRARY_OPERATION_DECLARATIONS, ...declared.operations]);
  const communityDeclaration = createCommunityDeclaration(communityAmbient);
  const app = host.subjects(prepareJsonBodies);
  let publication: SubjectPagePublication | undefined;
  let subjectPageFeed: SubjectPageFeed;
  function resolvePublication(): SubjectPagePublication {
    if (publication) return publication;
    const publicationConfig = {
      pool: dependencies.pool,
      access: resolveAccess({
        actions: actionCatalogue(app),
        realmRoleReader,
      }),
      clock: sourceClock,
      routeKey: dependencies.routeKey,
    };
    publication = createSubjectPagePublication(publicationConfig);
    subjectPageFeed = createSubjectPageFeed({
      ...publicationConfig,
      readPublicAccountCanonicalTargets,
      tokens,
      publication,
    });
    return publication;
  }
  subjectPageRoutes(app, {
    pool: dependencies.pool,
    feed: () => {
      resolvePublication();
      return subjectPageFeed;
    },
  });
  const chapters = {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  };
  chapterDiscoveryRoutes(app, chapters);
  reviewedChoiceRoutes(app, chapters);
  sourceRecordRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  providerReviewQueueRoutes(app, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    workClient,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  withdrawnProposalRoutes(app, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  bulkRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  definitionRoutes(app, {
    tokens,
    catalogue: () =>
      createNativeDefinitionCatalogue({
        pool: dependencies.pool,
        access: resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
      }),
    pool: dependencies.pool,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  profileRoutes(app, {
    ...dependencies,
    ...(dependencies.search
      ? {
          bookSearch: {
            service: dependencies.search,
            includeEligibility:
              !dependencies.access ||
              typeof dependencies.access === 'function' ||
              typeof dependencies.access.prepare === 'function',
          },
        }
      : {}),
    tokens,
    clock,
    access: (config) => resolveAccess({ ...config, realmRoleReader }),
    deadlineNow: communityAmbient.deadlineNow,
  });
  erasureStatusRoutes(app, {
    pool: dependencies.pool,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  payoutRoutes(app, {
    ...dependencies,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  commerceRoutes(app, {
    moneyPolicy: dependencies.moneyPolicy ?? readCommerceMoneyPolicy(process.env),
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    ...(dependencies.content?.readConsent === undefined ? {} : { readConsent: dependencies.content.readConsent }),
    ...(dependencies.commerce === undefined ? {} : { commerce: dependencies.commerce }),
  });
  buyerPaymentMethodRoutes(app, {
    pool: dependencies.pool,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    ...(dependencies.buyerPaymentMethods === undefined ? {} : { rail: dependencies.buyerPaymentMethods }),
  });
  const geoAccess = {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    cursorKeys: tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  };
  const spatial = dependencies.geoSpatial;
  const gazetteer = spatial && composeGeoGazetteer({ ...geoAccess, projection: spatial });
  const geo = dependencies.geo ?? gazetteer?.geo;
  const subscriptions =
    spatial &&
    composeNativeGeoSubscriptions({
      ...geoAccess,
      ...geoSubscriptionSources({ ...geoAccess, spatial }),
    });
  geoRoutes(app, geo && composeGeoReader({ ...geoAccess, ...geo }));
  placeRoutes(app, gazetteer?.places);
  geoSubscriptionRoutes(app, () => {
    if (!subscriptions) throw new ProblemError('dependency_unavailable');
    return subscriptions.commands();
  });
  let spatialAnnotations: SpatialAnnotations | undefined;
  spatialAnnotationRoutes(app, {
    spatialAnnotations: () => {
      const access = geoAccess.access();
      return (spatialAnnotations ??= createSpatialAnnotations({
        pool: dependencies.pool,
        access,
        cursorKeys: tokens,
        readSource: createSpatialSourceReader({
          pool: dependencies.pool,
          access: realmAwareContentAccess(access),
          tokens,
          clock,
          deadlineNow: communityAmbient.deadlineNow,
        }),
        clock,
      }));
    },
  });
  economyRoutes(app, {
    pool: dependencies.pool,
    ...(dependencies.economy === undefined ? {} : { economy: dependencies.economy }),
  });
  const inferenceHistory = dependencies.inferenceMeter ?? dependencies.inferenceHistory;
  if (inferenceHistory || dependencies.describeEconomyInference)
    economyInferenceRoutes(app, dependencies.pool, inferenceHistory);
  if (dependencies.economyInferenceReview || dependencies.describeEconomyInference)
    economyInferenceReviewRoutes(app, dependencies.economyInferenceReview);
  // Auth derives the inventory scope from the default mount, including before a book is configured.
  const inventory = { pool: dependencies.pool, cursorKeys: tokens, clock, inventory: dependencies.economyInventory };
  inventoryBalanceRoutes(app, inventory);
  if (dependencies.economyInventory?.itemHomeId || dependencies.describeEconomyInventory)
    inventoryItemRoutes(app, inventory);
  if ((dependencies.inferenceMeter && dependencies.inferenceProvider) || dependencies.describeHostedInference)
    inferenceRoutes(
      app,
      { pool: dependencies.pool, clock, access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }) },
      dependencies.inferenceMeter,
      dependencies.inferenceProvider,
    );
  economySpotRoutes(app, {
    pool: dependencies.pool,
    cursorKeys: tokens,
    clock,
    ...(dependencies.economySpot === undefined ? {} : { spot: dependencies.economySpot }),
  });
  economyMarketRoutes(app, {
    pool: dependencies.pool,
    cursorKeys: tokens,
    clock,
    ...(dependencies.economyMarket === undefined ? {} : { market: dependencies.economyMarket }),
  });
  if (dependencies.economyAuction !== undefined || dependencies.describeEconomyAuction)
    economyAuctionRoutes(app, {
      pool: dependencies.pool,
      cursorKeys: tokens,
      clock,
      ...(dependencies.economyAuction === undefined ? {} : { auction: dependencies.economyAuction }),
    });
  if (dependencies.economyMarketRepair !== undefined) economyMarketRepairRoutes(app, dependencies.economyMarketRepair);
  if (dependencies.assetWorkspace !== undefined || dependencies.describeAssetWorkspace)
    workspaceRoutes(app, {
      pool: dependencies.pool,
      ...(dependencies.assetWorkspace ? { workspace: dependencies.assetWorkspace } : {}),
    });
  if (dependencies.giveaways !== undefined || dependencies.describeGiveaways)
    giveawayRoutes(app, {
      clock,
      pool: dependencies.pool,
      routeKey: dependencies.routeKey,
      access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
      giveaways: dependencies.giveaways,
    });
  if (dependencies.assetShop !== undefined || dependencies.describeAssetShop)
    assetShopRoutes(app, {
      pool: dependencies.pool,
      ...(dependencies.assetShop ? { shop: dependencies.assetShop } : {}),
    });
  if (dependencies.economyTestFunding !== undefined)
    economyTestFundingRoutes(app, {
      pool: dependencies.pool,
      testFunding: dependencies.economyTestFunding,
    });
  messagingRoutes(app, dependencies.pool, tokens, (ids) => {
    if (dependencies.presence && ids.size)
      void dependencies.presence.publish([...ids].map((id) => 'message:' + id)).catch(() => {});
  });
  messagingDeliveryRoutes(app, {
    pool: dependencies.pool,
    tokens,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  let achievementProfilePublication: ReturnType<typeof createNativeAchievementProfilePublicationReader> | undefined;
  achievementRoutes(app, {
    pool: dependencies.pool,
    ...(dependencies.achievementNode === undefined ? {} : { node: dependencies.achievementNode }),
    readProfilePublication(locator, context) {
      achievementProfilePublication ??= createNativeAchievementProfilePublicationReader({
        pool: dependencies.pool,
        access: realmAwareContentAccess(resolveAccess({ actions: actionCatalogue(app), realmRoleReader })),
        tokens,
        clock,
      });
      return achievementProfilePublication(locator, context);
    },
    async isProfileVisible(client, accountId) {
      const [identity] = await readPublicIdentityObservations(client, [accountId]);
      return (
        identity?.state === 'active' &&
        identity.kind === 'actor' &&
        identity.nativeState === 'active' &&
        !identity.authnFenced &&
        (await readExplicitExposureGrant(client, 'achievements', accountId))
      );
    },
  });
  if (dependencies.economyPrediction !== undefined)
    economyPredictionRoutes(app, {
      pool: dependencies.pool,
      prediction: dependencies.economyPrediction,
    });
  checkInRoutes(app, {
    pool: dependencies.pool,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  contributionProgressRoutes(app, {
    pool: dependencies.pool,
    trialView: dependencies.contributionTrialView ?? (() => null),
  });
  progressRoutes(app, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    operations: operationCatalogue,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  yearlyCompletionGoalRoutes(app, {
    pool: dependencies.pool,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  let journalCommands: ReturnType<typeof createSessionCommands> | undefined;
  const deferredJournalCommands = new Proxy({} as ReturnType<typeof createSessionCommands>, {
    get(_target, property) {
      const commands = (journalCommands ??= createSessionCommands({
        pool: dependencies.pool,
        tokens,
        clock,
        access: resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
      }));
      const value = Reflect.get(commands, property, commands);
      return typeof value === 'function' ? value.bind(commands) : value;
    },
  });
  readingDayRoutes(app, {
    tokens,
    clock,
    pool: dependencies.pool,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  readingReportRoutes(app, {
    tokens,
    clock,
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  readingInsightsRoutes(app, {
    pool: dependencies.pool,
  });
  diaryRoutes(app, {
    tokens,
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  completionRoutes(app, {
    tokens,
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
    operations: operationCatalogue,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  continueRoutes(app, {
    tokens,
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
    operations: operationCatalogue,
    ...(dependencies.search ? { search: dependencies.search } : {}),
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  let viewerResources: Map<string, ViewerActionResource> | undefined;
  let viewerBindings: ViewerActionBindings | undefined;
  let viewerGuestSecurity: ReadonlyMap<string, 'anonymous' | 'authenticated' | 'unknown'> | undefined;
  const viewerActionRuntime = () => {
    if (!viewerResources || !viewerBindings || !viewerGuestSecurity) throw new ProblemError('dependency_unavailable');
    return {
      access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
      resources: viewerResources,
      bindings: viewerBindings,
      guestSecurity: viewerGuestSecurity,
      clock,
    };
  };
  const personalRuntime = () => ({ ...viewerActionRuntime(), bindings: personalBindings });
  const viewerPersonalActions: ViewerPersonalActionsReader = (actor, rows, questionId, deadline, bookCompletion) =>
    readViewerPersonalActionsPage(
      { pool: dependencies.pool, viewerActionRuntime: personalRuntime, coLocatedHomes: true },
      actor,
      rows,
      questionId,
      deadline,
      bookCompletion,
    );
  feedRoutes(app, {
    tokens,
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    operations: operationCatalogue,
    workClient,
    ...(dependencies.search ? { search: dependencies.search } : {}),
    ...(dependencies.feedDiscovery ? { feedDiscovery: dependencies.feedDiscovery } : {}),
    ...(dependencies.discovery ? { discovery: dependencies.discovery } : {}),
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    contentAccess: () => realmAwareContentAccess(resolveAccess({ actions: actionCatalogue(app), realmRoleReader })),
    viewerPersonalActions,
    viewerActionRuntime,
  });
  contextRoutes(app, {
    tokens,
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () =>
      resolveAccess({
        actions: actionCatalogue(app),
        realmRoleReader,
      }),
  });
  host.search(app);
  const anonymousVerifier = dependencies.reports?.anonymousVerifier ?? dependencies.content?.anonymousVerifier;
  const cursorNow = dependencies.content?.cursorNow ?? (() => clock().getTime());
  const contentAmbient = contentRuntime.ambient;
  let contentAccess: Access | undefined;
  let realmParticipation: RealmParticipationCheck | undefined;
  const checkRealmParticipation: RealmParticipationCheck = (client, input, time) => {
    realmParticipation ??= communityDeclaration.createParticipation({
      pool: dependencies.pool,
      clock,
      access: resolveAccess({
        actions: actionCatalogue(app),
        realmRoleReader,
      }),
    });
    return realmParticipation(client, input, time);
  };
  const resourceDependencies = {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    get access() {
      return resolveAccess({ actions: actionCatalogue(zones), realmRoleReader });
    },
  };
  const zoneTarget = createResourceZoneTarget(resourceDependencies);
  const readResources: ResourceReader = createNativeResourceReader(
    resourceDependencies,
    zoneTarget,
    () => contentDependencies,
  );
  const contentDependencies = {
    replyPublished(threadId: string) {
      void dependencies.presence?.publish(['thread:' + threadId]).catch(() => {});
    },
    readFollowedAccounts,
    readResources,
    favoriteCollectionId: (accountId: string) => builtinCollectionId(accountId, { kind: 'favorites' }),
    ...createModerationDirectoryReaders({
      pool: dependencies.pool,
      clock,
      access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    }),
    get editionPublisherAccess() {
      return resolveAccess({ actions: actionCatalogue(app), realmRoleReader });
    },
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    cursorNow,
    // Request budgets use wall time from the composed Content ambient; domain time stays on the kernel clock.
    now: dependencies.content?.now ?? contentAmbient.now,
    id: dependencies.content?.id ?? contentAmbient.id,
    tokens,
    ...(dependencies.content?.readConsent === undefined ? {} : { readConsent: dependencies.content.readConsent }),
    ...(dependencies.content?.fetchConfig === undefined ? {} : { fetchConfig: dependencies.content.fetchConfig }),
    ...(dependencies.content?.reactionSetEnabled === undefined
      ? {}
      : { reactionSetEnabled: dependencies.content.reactionSetEnabled }),
    ...(dependencies.content?.workflows === undefined ? {} : { workflows: dependencies.content.workflows }),
    ...(dependencies.content?.disclosureBarrier === undefined
      ? {}
      : { disclosureBarrier: dependencies.content.disclosureBarrier }),
    ...(dependencies.content?.pageDisclosureBarrier === undefined
      ? {}
      : { pageDisclosureBarrier: dependencies.content.pageDisclosureBarrier }),
    ...(anonymousVerifier === undefined ? {} : { anonymousVerifier }),
    viewerActionRuntime,
    realmParticipation: checkRealmParticipation,
    get access() {
      if (!contentAccess)
        contentAccess = realmAwareContentAccess(resolveAccess({ actions: actionCatalogue(app), realmRoleReader }));
      return contentAccess;
    },
  };
  host.bindReading(() => contentDependencies.access);
  presenceRoutes(app, contentDependencies, dependencies.presence);
  collectionDesignationRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  readingSignalsRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  ficRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  hostedReadingRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  declared.mount(app, {
    interactiveStore: dependencies.content?.interactiveStore,
    video: {
      pool: dependencies.pool,
      clock,
      tokens,
      routeKey: dependencies.routeKey,
      get access() {
        return contentDependencies.access;
      },
      storage: dependencies.content?.videoStorage,
      fileStore: dependencies.content?.fileStore,
    },
    content: contentDependencies,
    notice: {
      inboxChanged(accountId: string) {
        void dependencies.presence?.publish(['inbox:' + accountId]).catch(() => {});
      },
      pool: dependencies.pool,
      tokens,
      routeKey: dependencies.routeKey,
      get access() {
        return contentDependencies.access;
      },
      clock,
      ...(subscriptions ? { geoNoticeDisclosure: subscriptions.disclose } : {}),
    },
    media: {
      pool: dependencies.pool,
      tokens,
      clock,
      deadlineNow: communityAmbient.deadlineNow,
      routeKey: dependencies.routeKey,
      realmParticipation: checkRealmParticipation,
      zoneImages: zoneImageAccess,
      get access() {
        return resolveAccess({
          actions: actionCatalogue(app),
          realmRoleReader,
        });
      },
    },
  });
  accessRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    tokens,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    realmRoleReader,
    grantResources: () => {
      if (!viewerResources) throw new ProblemError('dependency_unavailable');
      return viewerResources;
    },
  });
  exposureRoutes(app, {
    pool: dependencies.pool,
    clock,
    cursorKeys: tokens,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  communityHttp.routes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    tokens,
    workClient,
  });
  profileContributionSearchRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    contentAccess: () => contentDependencies.access,
  });
  recentSearchRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
  });
  const shelfTitleSource = dependencies.content?.shelfTitleInputs
    ? createContentShelfTitleSource(dependencies.content.shelfTitleInputs)
    : (dependencies.shelves?.titleSource ??
      createContentShelfTitleSource(
        composeNativeContentShelfTitleInputs(dependencies.pool, dependencies.routeKey, host.composedAccess),
      ));
  personalLibraryRoutes(app, {
    viewerPersonalActions,
    ...(dependencies.typeSourceObserved ? { typeSourceObserved: dependencies.typeSourceObserved } : {}),
    ...(dependencies.loanHttpWork === undefined ? {} : { loanHttpWork: dependencies.loanHttpWork }),
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    followTargets: [
      createPageFollowTargetAdapter((_actor, id, deadline) => readFollowablePage(dependencies.pool, id, deadline)),
      createRealmCategoryFollowTargetAdapter((actor, id, deadline) =>
        readFollowableRealmCategory(
          dependencies.pool,
          () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
          actor,
          id,
          deadline,
        ),
      ),
      zoneTarget,
    ],
    followingRealmTargets: (actor, ids, deadline) => {
      if (!viewerResources || !viewerBindings) throw new ProblemError('dependency_unavailable');
      return readFollowingRealmTargets(
        {
          pool: dependencies.pool,
          access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
          resources: viewerResources,
          bindings: viewerBindings,
          clock,
        },
        actor,
        ids,
        deadline,
      );
    },
    ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
    ...(shelfTitleSource === undefined ? {} : { titleSource: shelfTitleSource }),
    shelves: () => {
      const access = resolveAccess({ actions: actionCatalogue(app), realmRoleReader });
      return createDefaultShelfReads({
        pool: dependencies.pool,
        tokens,
        clock,
        access,
        maintenance: createShelfMaintenanceOps({
          pool: dependencies.pool,
          access,
          clock,
          ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
        }),
        ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
        ...dependencies.shelves,
        ...(shelfTitleSource === undefined ? {} : { titleSource: shelfTitleSource }),
      });
    },
  });
  libraryExportRoutes(app, {
    readResources,
    pool: dependencies.pool,
    tokens,
    clock,
    workClient,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  libraryArchiveMergeRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    workClient,
    ...(journalCommands === undefined ? {} : { journalCommands }),
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  passageNotebookRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  copyArchiveRoutes(app, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    clock,
    workClient,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  libraryArchiveCollectionRecoveryRoutes(app, {
    readResources,
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  bangumiImportRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  malImportRoutes(app, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    journal: deferredJournalCommands,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  aniListImportRoutes(app, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  vndbImportRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
    ...(dependencies.typeSourceObserved ? { typeSourceObserved: dependencies.typeSourceObserved } : {}),
  });
  goodreadsImportRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    now: () => clock().getTime(),
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    normalizeIsbn: goodreadsRowIsbn,
    match: (access) =>
      createGoodreadsCatalogueReader({
        pool: dependencies.pool,
        access,
        routeKey: dependencies.routeKey,
        ...(dependencies.search ? { search: dependencies.search } : {}),
      }),
    ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
    ...(dependencies.typeSourceObserved ? { typeSourceObserved: dependencies.typeSourceObserved } : {}),
  });
  personalLabelRoutes(app, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  // Collection FULL facts use this server route key and the admitted route job deadline.
  collectionRoutes(app, {
    exposeSubjects: host.exposeCollectionSubjects,
    checkCollectionPost: (actor, target, deadline) =>
      canCiteCollectionPost(contentDependencies, target, { actor, deadline }),
    readFavorites: (actor, options, deadline) => listFavorites(contentDependencies, actor, options, deadline),
    readResources,
    pool: dependencies.pool,
    viewerPersonalActions,
    workClient,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    ...(dependencies.search ? { search: dependencies.search } : {}),
    access: () =>
      resolveAccess({
        actions: actionCatalogue(app),
        realmRoleReader,
      }),
  });
  pinRoutes(app, {
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  const rating = createRatingModule({
    pool: dependencies.pool,
    capabilities: dependencies.rating ?? createNativeRatingCapabilities({ clock }),
  });
  rating.mount(app, {
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  const zones = zoneRoutes(
    app,
    {
      pool: dependencies.pool,
      routeKey: dependencies.routeKey,
      ...(dependencies.search ? { search: dependencies.search } : {}),
      tokens,
      clock,
      access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
    },
    host.zoneContent,
  );
  const mountedViewerResources = host.viewerResources(declared.permissions);
  viewerResources = mountedViewerResources;
  launcherDistributionRoutes(app, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    tokens,
  });
  const subjectSummaries = (actor: Actor, deadline: number, ids: readonly string[]) =>
    readCurrentSubjectSummaries(
      {
        pool: dependencies.pool,
        actor,
        deadline,
        routeKey: dependencies.routeKey,
        access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
      },
      ids,
    );
  const publicationReaders: Parameters<typeof templateRoutes>[1] = {
    pool: dependencies.pool,
    clock,
    tokens,
    roles: realmRoleReader,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
    async requireSubjects(actor, ids, deadline) {
      const read = await subjectSummaries(actor, deadline, ids);
      await read.verify();
      if (ids.some((id) => !read.summaries.get(id))) throw new ProblemError('not_found');
    },
  };
  atlasRoutes(app, publicationReaders);
  openingRoutes(app, {
    pool: dependencies.pool,
    clock,
    tokens,
    async publicSubjects(ids, deadline) {
      const read = await subjectSummaries({ kind: 'anonymous' }, deadline, ids);
      await read.verify();
      return new Set(ids.filter((id) => read.summaries.get(id)));
    },
  });
  pathRoutes(app, {
    pool: dependencies.pool,
    clock,
    tokens,
    routeKey: dependencies.routeKey,
    readResources,
    get access() {
      return resourceDependencies.access;
    },
  });
  templateRoutes(app, publicationReaders);
  privateFileRoutes(app, {
    fileStore: dependencies.content?.fileStore,
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
  });
  const privateAccountOperations = {
    pool: dependencies.pool,
    clock,
    tokens,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
  };
  trashRoutes(app, {
    ...privateAccountOperations,
    routeKey: dependencies.routeKey,
    ...(dependencies.achievementNode === undefined ? {} : { node: dependencies.achievementNode }),
  });
  libraryResourceRoutes(app, privateAccountOperations);
  applicationDataRoutes(app, privateAccountOperations);
  atlasExplorationRoutes(app, privateAccountOperations);
  accountSyncRoutes(app, privateAccountOperations);
  footprintRoutes(app, {
    pool: dependencies.pool,
    clock,
    tokens,
    canLinkProgress: canLinkFootprintProgress,
    ...(dependencies.footprintSteamPlaytime ? { steamPlaytime: dependencies.footprintSteamPlaytime } : {}),
    subjectSummaries,
  });
  for (const module of dependencies.modules ?? []) module(app);
  viewerActionsRoutes(app, {
    pool: dependencies.pool,
    clock,
    resources: mountedViewerResources,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
    bindings: () => {
      if (!viewerBindings) throw new ProblemError('dependency_unavailable');
      return viewerBindings;
    },
  });
  // Elysia composes hooks and schema views on every routes read before compilation.
  // All mounts are complete: share one view across native catalogue validation.
  const routes = zones.routes;
  declareKernelWriteRates(zones, routes);
  const operations = mountedOperations(routes, { app: zones, owners: operationCatalogue });
  const actions = declaredActions(operations, new Map([...communityHttp.actions, ...declared.actions]));
  viewerBindings = compileViewerActionBindings(routes, actions);
  const personalBindings = compilePersonalActionBindings(viewerBindings, operations);
  viewerGuestSecurity = compileGuestSecurity(routes);
  for (const route of routes) {
    if (route.hooks.detail?.hide === true) continue;
    try {
      parseExposure(route.hooks.detail);
      const required = operations.get(route.hooks.detail?.operationId ?? '')?.requiredExposures;
      for (const exposure of required ?? []) parseExposure({ 'x-exposure': exposure });
    } catch (cause) {
      throw new Error(`${route.method.toUpperCase()} ${route.path}: invalid x-exposure declaration`, { cause });
    }
  }
  host.seal(zones, actions, mountedViewerResources, viewerBindings);
  mountSubjectPagePublication(zones, resolvePublication);
  return zones as Kernel;
}

/** Inspect an HTTP deployment, including optional routes and extensions, without compiling handlers. */
export function createKernelActionCatalogue(dependencies: KernelDependencies): AccessConfig['actions'] {
  return actionCatalogue(mountKernel(dependencies));
}

/** The route key must stay the same across restarts, or retries lose their receipts. */
export function createKernel(dependencies: KernelDependencies): Kernel {
  const kernel = mountKernel(dependencies, ['post.create']);
  // Route/schema compilation is startup work, before the first request's fixed deadline.
  kernel.compile();
  prepareContentHttpValidators();
  return kernel;
}

// Every domain mounts on the same request context. Compose its wire routes once.
type KernelComposition = ReturnType<typeof zoneRoutes> &
  ReturnType<typeof subjectRoutes> &
  ReturnType<typeof definitionRoutes> &
  ReturnType<typeof launcherDistributionRoutes> &
  ReturnType<typeof atlasRoutes> &
  ReturnType<typeof openingRoutes> &
  ReturnType<typeof pathRoutes> &
  ReturnType<typeof templateRoutes> &
  ReturnType<typeof libraryResourceRoutes> &
  ReturnType<typeof applicationDataRoutes> &
  ReturnType<typeof atlasExplorationRoutes> &
  ReturnType<typeof accountSyncRoutes> &
  ReturnType<typeof footprintRoutes> &
  ReturnType<typeof privateFileRoutes> &
  ReturnType<typeof trashRoutes> &
  ReturnType<typeof profileContributionSearchRoutes> &
  ReturnType<typeof recentSearchRoutes> &
  ReturnType<typeof viewerActionsRoutes> &
  RatingHttpApp &
  ReturnType<typeof collectionRoutes> &
  ReturnType<typeof completionRoutes> &
  ReturnType<typeof continueRoutes> &
  ReturnType<typeof feedRoutes> &
  ReturnType<typeof pinRoutes> &
  ReturnType<typeof personalLabelRoutes> &
  PersonalLibraryHttp &
  ReturnType<typeof bangumiImportRoutes> &
  ReturnType<typeof malImportRoutes> &
  ReturnType<typeof aniListImportRoutes> &
  ReturnType<typeof vndbImportRoutes> &
  ReturnType<typeof goodreadsImportRoutes> &
  ReturnType<typeof libraryExportRoutes> &
  ReturnType<typeof libraryArchiveMergeRoutes> &
  ReturnType<typeof passageNotebookRoutes> &
  ReturnType<typeof copyArchiveRoutes> &
  ReturnType<typeof libraryArchiveCollectionRecoveryRoutes> &
  ReturnType<CommunityHttpDeclaration['routes']> &
  ReturnType<typeof exposureRoutes> &
  ReturnType<typeof subjectPageRoutes> &
  ReturnType<typeof bulkRoutes> &
  ReturnType<typeof chapterDiscoveryRoutes> &
  ReturnType<typeof reviewedChoiceRoutes> &
  ReturnType<typeof sourceRecordRoutes> &
  ReturnType<typeof profileRoutes> &
  ReturnType<typeof accessRoutes> &
  ReturnType<typeof erasureStatusRoutes> &
  ContentHttpRoutes &
  ReturnType<typeof searchRoutes> &
  ReturnType<typeof inferenceRoutes> &
  ReturnType<typeof payoutRoutes> &
  ReturnType<typeof commerceRoutes> &
  ReturnType<typeof buyerPaymentMethodRoutes> &
  ReturnType<typeof economyRoutes> &
  ReturnType<typeof inventoryBalanceRoutes> &
  ReturnType<typeof inventoryItemRoutes> &
  ReturnType<typeof geoRoutes> &
  ReturnType<typeof placeRoutes> &
  ReturnType<typeof geoSubscriptionRoutes> &
  ReturnType<typeof spatialAnnotationRoutes> &
  ReturnType<typeof economySpotRoutes> &
  ReturnType<typeof economyMarketRoutes> &
  ReturnType<typeof economyAuctionRoutes> &
  ReturnType<typeof economyInferenceRoutes> &
  ReturnType<typeof economyInferenceReviewRoutes> &
  ReturnType<typeof economyMarketRepairRoutes> &
  ReturnType<typeof economyTestFundingRoutes> &
  ReturnType<typeof giveawayRoutes> &
  ReturnType<typeof assetShopRoutes> &
  ReturnType<typeof workspaceRoutes> &
  ReturnType<typeof achievementRoutes> &
  ReturnType<typeof presenceRoutes> &
  ReturnType<typeof messagingRoutes> &
  ReturnType<typeof messagingDeliveryRoutes> &
  ReturnType<typeof contributionProgressRoutes> &
  ReturnType<typeof checkInRoutes> &
  ReturnType<typeof economyPredictionRoutes> &
  ReturnType<typeof progressRoutes> &
  ReturnType<typeof readingDayRoutes> &
  ReturnType<typeof readingReportRoutes> &
  ReturnType<typeof readingInsightsRoutes> &
  ReturnType<typeof yearlyCompletionGoalRoutes> &
  ReturnType<typeof readingSignalsRoutes> &
  ReturnType<typeof collectionDesignationRoutes> &
  ReturnType<typeof ficRoutes> &
  ReturnType<typeof hostedReadingRoutes> &
  ReturnType<typeof diaryRoutes> &
  ReturnType<typeof contextRoutes> &
  ReturnType<typeof providerReviewQueueRoutes> &
  ReturnType<typeof withdrawnProposalRoutes>;
export type Kernel = KernelComposition;

/* Eden consumes only the public route tree. Keep native decorations and request state on Kernel. */
export type ClientKernel = Elysia<
  KernelComposition['~Prefix'],
  'local',
  DefaultSingleton,
  { typebox: {}; error: [] },
  DefaultMetadata,
  KernelComposition['~Routes'] & DefinitionImportRoutes
>;

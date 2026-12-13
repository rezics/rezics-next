import { checkInRoutes } from '../incentive/check-in-routes.ts';
import { contributionProgressRoutes } from '../incentive/routes.ts';
import type { FirstPostViewPorts } from '../incentive/receipt-view.ts';
import { initializeEventTypes } from '../events/catalogue.ts';
import {
  ensureContentApplication,
  createNativeContentRealmApplication,
  readRealmSubjectIdentityMappings,
  nativeRealmEvidenceHost,
  bindContentRealmApplication,
} from '../content/adapters/index.ts';
import { createRealmScopeEvidence } from '../community/adapters/index.ts';
import {
  bindOrdinaryContentLifecycle,
  nativeContentLifecycle,
  nativeContextAccess,
  createSubjectScopeEvidence,
} from '../semantic/adapters/index.ts';
import { bindContextAccess } from '../semantic/context-access-port.ts';
import { createZoneResourceAccess } from '../zones/adapters/index.ts';
import { zoneImageAccess } from '../zones/adapters/presentation-media.ts';
import {
  bindZoneResourceAccess,
  bindZoneResourceApplication,
  createZoneResourceApplication,
} from '../zones/resource-application.ts';
import { withRealmDisclosureWork } from '../search/adapters/index.ts';
import {
  contentHttpDeclaration,
  mountContentHttp,
  prepareContentHttpValidators,
  type ContentHttpRoutes,
} from '../content/http.ts';
import { createModerationDirectoryReaders } from './moderation-directory-composition.ts';
import { createOperationCatalogue } from '@rezics/operations';
import { readCommerceMoneyPolicy, type CommerceMoneyPolicy } from '../commerce/money.ts';
import type { CurrentConsentReader } from '../access/auth-consent.ts';
import { inheritBookGlobalAuthorizer } from '../access/global-read-preparation.ts';
import { createContentEditionBuyerFactReader } from '../commerce/content-edition-buyer-fact.ts';
import { createContentPostBuyerFactReader } from '../commerce/content-post-buyer-fact.ts';
import { MAX_CONSENTED_SCOPES } from '@rezics/auth-contract';
import { ensureCommunityApplication } from '../community/adapters/index.ts';
import { createCommunityHttpDeclaration, type CommunityHttpDeclaration } from '../community/http-declaration.ts';
import {
  assertReceiptKeyRing,
  configuredReceiptKeys,
  configureReceiptKeys,
  readReceiptKeyRing,
} from '../command/receipt-key.ts';
import { randomBytes } from 'node:crypto';
import { pickZoneName, zoneRoutes, requireZoneResourceRuntime } from '../zones/index.ts';
import type { FavoritePageKey } from '../content/favorite-authority.ts';
import { createCollectionReads } from '../library/collection-reads.ts';
import { fullView as currentLibraryView } from '../library/views.ts';
import { createRealmCategoryFollowTargetAdapter, createZoneFollowTargetAdapter } from '../library/domain.ts';
import { zoneViewerActionResource } from '../zones/viewer-actions.ts';
import type { Elysia } from 'elysia';
import { ProblemError } from './problem.ts';
import { parseExposure } from '../access/gates/declaration.ts';
import { deadlineClient, within } from '../access/authenticate.ts';
import { accessActionCatalogue, assertInternalActionDeclarations, createAccess } from '../access/factory.ts';
import { deriveAccess } from '../access/derived-access.ts';
import { assertDeclaredResourceTypes } from '../access/resource-roles.ts';
import { installResourceRoleCatalogue, resourceRoleCatalogue } from '../access/resource-roles.ts';
import {
  compileViewerActionBindings,
  viewerActionBindingActions,
  viewerActionsRoutes,
  type ViewerActionResources,
  type ViewerActionResource,
  type ViewerActionBindings,
} from '../access/viewer-actions.ts';
import { contextViewerActionResource, subjectViewerActionResources } from '../semantic/viewer-actions.ts';
import { accountViewerActionResource } from '../access/account-viewer-actions.ts';
import { collectionViewerActionResource } from '../library/collection-reads.ts';
import {
  createCommunityDeclaration,
  systemCommunityAmbient,
  type CommunityDeclaration,
} from '../community/declaration.ts';
import { readFollowingRealmTargets } from '../community/following-realm-targets.ts';
import { readRealmCategoryById } from '../community/realm-category-identity.ts';
import { allowRealmRead, readRealm } from '../community/realm-read.ts';
import { accessRoutes } from '../access/routes.ts';
import { erasureStatusRoutes } from '../access/erasure-status-route.ts';
import { exposureRoutes } from '../access/gates/routes.ts';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { readPublicIdentityObservations } from '../access/account-data.ts';
import { achievementRoutes } from '../achievement/routes.ts';
import { messagingRoutes } from './messaging.ts';
import { messagingDeliveryRoutes } from './messaging-delivery.ts';
import { createNativeAchievementProfilePublicationReader } from '../achievement/post-observation-native.ts';
import { createRealmMembership } from '../community/membership.ts';
type RealmParticipationCheck = ReturnType<CommunityDeclaration['createParticipation']>;
import { realmReadEligibility } from '../community/access-capabilities.ts';
import { systemClock } from '../clock.ts';
import { payoutRoutes } from '../commerce/payout-routes.ts';
import { commerceRoutes, type CommerceDependencies } from '../commerce/routes.ts';
import { buyerPaymentMethodRoutes, type BuyerPaymentMethodsRail } from '../commerce/buyer-payment-method-routes.ts';
import { economyRoutes } from '../economy/routes.ts';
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
import { economyPredictionRoutes } from '../economy/prediction-routes.ts';
import type { PredictionParticipantPort } from '../economy/prediction/contract.ts';
import type { EconomyWalletPort } from '../economy/contract.ts';
import { collectionRoutes } from '../library/collection-routes.ts';
import { continueRoutes } from '../library/continue-routes.ts';
import { feedRoutes } from '../content/feed-routes.ts';
import { personalLabelRoutes } from '../library/label-routes.ts';
import { pinRoutes } from '../library/pin-routes.ts';
import { progressRoutes } from '../library/progress-routes.ts';
import { LIBRARY_OPERATION_DECLARATIONS } from '../library/operation-declarations.ts';
import { readingInsightsRoutes } from '../library/reading-insights-routes.ts';
import { yearlyCompletionGoalRoutes } from '../library/yearly-goal-routes.ts';
import { diaryRoutes } from '../library/diary-routes.ts';
import { hostedReadingRoutes } from '../library/hosted-reading-routes.ts';
import { bindHostedReadingPort } from '../library/hosted-reading-bind.ts';
import { createNativeHostedReadingPort } from '../content/adapters/hosted-reading.ts';
import { createSessionCommands } from '../library/sessions.ts';
import {
  createRatingModule,
  createNativeRatingCapabilities,
  type RatingCapabilities,
  type RatingHttpApp,
} from '../rating/module.ts';
import type { ContentBoardDependencies } from '../content/boards.ts';
import { currentRealmDisclosureScope, type DisclosureBarrier, type PageDisclosureBarrier } from '../content/reads.ts';
import { realmOfItem } from '../content/realm-of-item.ts';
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
import { createGoodreadsCatalogueReader, goodreadsRowIsbn } from '../composition/library-goodreads.ts';
import { createDefaultShelfReads, type ShelfNativeReadBindings } from '../library/shelf-reader-defaults.ts';
import { createContentShelfTitleSource, type ContentShelfTitleInputs } from '../library/shelf-title-content-source.ts';
import { composeNativeContentShelfTitleInputs } from '../composition/content.ts';
import type { ShelfTypeDigest } from '../library/shelf-type-keys.ts';
import { createShelfMaintenanceOps } from '../library/shelf-maintenance-runtime.ts';
import { readViewerPersonalActionsPage, type ViewerPersonalActionsReader } from '../library/viewer-personal-actions.ts';
import { createNativePagePorts } from '../presentation/adapters/semantic-page.ts';
import { bindPageApplication, createPageApplication } from '../presentation/page-application.ts';
import { profileRoutes } from '../presentation/http/profiles.ts';
import type { Access, AccessConfig, AccessFactory, AccessRealmRoleReader, Actor, Resource } from '../request/access.ts';
import { withConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';
import { createWorkClient, type WorkClient } from '../work/client.ts';
import { bindExecutionContract } from '../command/execution-contract.ts';
import { workExecutionPort } from '../work/selected-runtime.ts';
import { profileContributionSearchRoutes } from '../search/profile-activity-http.ts';
import { recentSearchRoutes } from '../search/recent-searches.ts';
import { searchRoutes } from '../search/http/routes.ts';
import type { SearchService as SearchRuntime } from '../search/service-scope.ts';
import { configureDefinitionCatalogue, createNativeDefinitionCatalogue } from '../semantic/definition-catalogue.ts';
import { definitionRoutes } from '../semantic/http/definitions.ts';
import type { DefinitionImportRoutes, SubjectReadingApplication } from '../semantic/index.ts';
import { contextRoutes } from '../semantic/http/contexts.ts';
import { bulkRoutes } from '../semantic/http/bulk.ts';
import { sourceRecordRoutes } from '../semantic/http/source-records.ts';
import { subjectRoutes } from '../semantic/http/subjects.ts';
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
import { templateRoutes } from '../templates/routes.ts';
import { applicationDataRoutes } from '../application-data/routes.ts';
import { atlasExplorationRoutes } from '../application-data/atlas.ts';
import { footprintRoutes } from '../footprint/routes.ts';
import { privateFileRoutes } from '../private-files/routes.ts';
import type { SteamPlaytimeLookup } from '../footprint/steam.ts';
import { actionCatalogue, bindKernelActionCatalogue, type MountedRoute } from './request.ts';
import { declareKernelWriteRates } from './write-rate-routes.ts';
import { historyExecutionPort } from '../history/application/index.ts';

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

  discovery?: import('../search/discovery-service.ts').DiscoverySearch;
  discoveryKinds?: import('../search/discovery-kind-directory.ts').DiscoveryKindDirectoryRead;
  feedDiscovery?: import('../search/index.ts').DiscoveryFeedSearch;
  /** Trusted verifier binding; runtime secret/env composition belongs to the service. */
  reports?: { anonymousVerifier?: TurnstileVerifier };
  /** Enqueue-only client. Tests close the instance they pass. */
  workClient?: WorkClient;
  /** Test and deployment override for the kernel-registered current Realm role reader. */
  realmRoleReader?: AccessRealmRoleReader;
};

type ContentReadAssociation = Readonly<{ realmId: string | null }>;
type ContentReadProof = Readonly<{
  actor: Actor;
  action: string;
  resource: Resource;
  primary: unknown;
  association: ContentReadAssociation;
  realmResource?: Resource;
  realmEvidence?: unknown;
  valid: boolean;
}>;
const realmAwareAccesses = new WeakMap<Access, Access>();
const realmAwareWraps = new WeakSet<Access>();

/** A Realm's read grant gates every content item on its boards. Bind the
 * relationship before checkout, then recheck it with both read formulas at T.
 * Wrapping is identity-preserving: parent Content and worker authorization share
 * one wrap of the mounted Access.
 */
export function realmAwareContentAccess(access: Access): Access {
  if (realmAwareWraps.has(access)) return access;
  const existing = realmAwareAccesses.get(access);
  if (existing) return existing;
  const proofs = new WeakMap<object, ContentReadProof>();
  const wrapped = deriveAccess(access, {
    async prepare(actor, action, resource, context) {
      const primary = access.prepare ? await access.prepare(actor, action, resource, context) : undefined;
      if (action !== 'thread:read' && action !== 'post:read') return primary;

      const scope = currentRealmDisclosureScope();
      const kind = action === 'thread:read' ? 'thread' : 'post';
      const realmId =
        scope?.realmId !== undefined
          ? scope.realmId
          : await withConnection(context.pool, (connection) =>
              within(context.deadline, () =>
                realmOfItem(deadlineClient(connection, context.deadline), kind, resource.route, resource.id),
              ),
            );
      if (scope && scope.realmId === undefined && realmId !== undefined) scope.realmId = realmId;
      const association: ContentReadAssociation = { realmId: realmId ?? null };
      let realmResource: Resource | undefined;
      let realmEvidence: unknown;
      let valid = realmId !== undefined;
      if (association.realmId !== null) {
        const realmRoute = routeOf(association.realmId);
        valid = realmRoute !== null;
        if (realmRoute !== null) {
          if (
            scope?.realmResource?.route === realmRoute &&
            scope.realmResource.id === association.realmId &&
            scope.realmEvidencePrepared
          ) {
            realmResource = scope.realmResource;
            realmEvidence = scope.realmEvidence;
          } else {
            const preparedResource: Resource = {
              route: realmRoute,
              id: association.realmId,
              eligibility: realmReadEligibility({
                route: realmRoute,
                id: association.realmId,
              }),
            };
            realmResource = preparedResource;
            realmEvidence = access.prepare
              ? await access.prepare(actor, 'realm:read', preparedResource, context)
              : undefined;
            if (scope) {
              scope.realmResource = preparedResource;
              scope.realmEvidence = realmEvidence;
              scope.realmEvidencePrepared = true;
            }
          }
        }
      }
      // Keep native permission evidence recognizable to durable restoration and
      // deadline readers. The side table adds Realm checks without replacing it.
      const proof = typeof primary === 'object' && primary !== null ? primary : Object.freeze({});
      proofs.set(proof, {
        actor,
        action,
        resource,
        primary,
        association,
        ...(realmResource ? { realmResource } : {}),
        ...(realmEvidence === undefined ? {} : { realmEvidence }),
        valid,
      });
      return proof;
    },
    async authorize(client, actor, action, resource, evidence, time) {
      const proof = typeof evidence === 'object' && evidence !== null ? proofs.get(evidence) : undefined;
      if (!proof) return access.authorize(client, actor, action, resource, evidence, time);
      if (
        proof.actor !== actor ||
        proof.action !== action ||
        proof.resource.route !== resource.route ||
        proof.resource.id !== resource.id ||
        !proof.valid
      )
        return false;
      const primaryAllowed = await access.authorize(client, actor, action, resource, proof.primary, time);
      if (!primaryAllowed) return false;

      const kind = action === 'thread:read' ? 'thread' : 'post';
      const scope = currentRealmDisclosureScope();
      if (scope?.realmId !== undefined && scope.realmId !== proof.association.realmId) return false;
      if (scope?.associationCheck) {
        if (!(await scope.associationCheck)) return false;
      } else {
        const associationCheck = realmOfItem(client, kind, resource.route, resource.id).then(
          (realmId) => realmId === proof.association.realmId,
        );
        if (scope) scope.associationCheck = associationCheck;
        if (!(await associationCheck)) return false;
      }
      if (proof.association.realmId === null) return true;
      const { realmResource } = proof;
      if (!realmResource) return false;
      if (scope?.accessCheck) return scope.accessCheck;
      // A withdrawn parent denies the candidate. The caller owns item concealment or list omission.
      const accessCheck = allowRealmRead(
        (db, at) => access.authorize(db, actor, 'realm:read', realmResource, proof.realmEvidence, at),
        client,
        time,
      );
      if (scope) scope.accessCheck = accessCheck;
      return accessCheck;
    },
  });
  // The recognized Book action delegates to the native authorizer. Realm
  // association proofs are minted only for thread and post reads.
  inheritBookGlobalAuthorizer(access.authorize, wrapped.authorize);
  const catalogue = resourceRoleCatalogue(access);
  if (catalogue) installResourceRoleCatalogue(wrapped, catalogue);
  realmAwareAccesses.set(access, wrapped);
  realmAwareWraps.add(wrapped);
  return wrapped;
}

export class KernelAccessCompositionError extends Error {
  constructor() {
    super('Access was resolved before kernel composition finished');
    this.name = 'KernelAccessCompositionError';
  }
}

/** One Access per kernel, built on first use after composition from the complete
 * mounted catalogue; composition code receives Access lazily. Standalone test
 * compositions may supply their already-complete catalogue in resolveAccess.
 */
export function createKernelAccessResolver(options: {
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
} {
  const factory = options.access ?? createAccess;
  const contentEditionBuyerFactReader = createContentEditionBuyerFactReader({
    pool: options.pool,
    clock: options.clock,
  });
  const contentPostBuyerFactReader = createContentPostBuyerFactReader({
    pool: options.pool,
    clock: options.clock,
  });
  let access: Access | undefined;
  let realmMembership: ReturnType<typeof createRealmMembership> | undefined;
  function membershipReader() {
    if (!realmMembership) {
      if (!access) throw new Error('Realm membership role reader is not installed');
      realmMembership = createRealmMembership({
        pool: options.pool,
        access,
        referenceKeys: options.tokens,
        clock: options.clock,
        deadlineNow: options.deadlineNow,
      });
    }
    return realmMembership.roleReader;
  }
  const realmRoleReader: AccessRealmRoleReader =
    options.realmRoleReader ??
    Object.assign(
      (client: Parameters<AccessRealmRoleReader>[0], input: Parameters<AccessRealmRoleReader>[1]) =>
        membershipReader()(client, input),
      {
        batch: ((client, input) => membershipReader().batch!(client, input)) as NonNullable<
          AccessRealmRoleReader['batch']
        >,
      },
    );
  if (options.realmRoleReader === undefined) {
    // Forward the native invocation receipts with the reader. A callable proxy
    // alone loses the owner's work declaration and makes metered authority
    // unavailable even when the current membership itself is readable.
    Object.defineProperties(realmRoleReader, {
      work: { get: () => membershipReader().work },
      batchWork: { get: () => membershipReader().batchWork },
    });
  }
  const resolveAccess = (config: AccessConfig): Access => {
    if (typeof factory !== 'function') return (access = factory);
    if (access) return access;
    const actions = options.composedActions ? options.composedActions() : config.actions;
    if (!actions) throw new KernelAccessCompositionError();
    return (access = factory({
      ...config,
      actions,
      realmRoleReader,
      clock: options.clock,
      contentEditionBuyerFactReader,
      contentPostBuyerFactReader,
    }));
  };
  return { resolveAccess, realmRoleReader };
}

/** Shared native mount for catalogue inspection and serving hosts. */
function mountKernel(dependencies: KernelDependencies, prepareJsonBodies: readonly string[] = []): Kernel {
  bindOrdinaryContentLifecycle(nativeContentLifecycle());
  bindContextAccess(nativeContextAccess());
  bindZoneResourceApplication(createZoneResourceApplication(bindZoneResourceAccess(createZoneResourceAccess())));
  bindPageApplication(createPageApplication(createNativePagePorts()));
  const declared = contentHttpDeclaration();
  const contentRuntime = ensureContentApplication({
    ...(dependencies.clock ? { clock: dependencies.clock } : {}),
    ...(dependencies.content?.now ? { now: dependencies.content.now } : {}),
    ...(dependencies.content?.id ? { id: dependencies.content.id } : {}),
  });
  bindContentRealmApplication(
    createNativeContentRealmApplication(
      {
        parent: createRealmScopeEvidence(nativeRealmEvidenceHost).observe,
        subject: createSubjectScopeEvidence(nativeRealmEvidenceHost).observe,
        readIdentityMappings: readRealmSubjectIdentityMappings,
        withWork: (reader, work, maximum, run) => withRealmDisclosureWork(reader, work, maximum, run),
      },
      contentRuntime.ambient.now,
    ),
  );
  initializeEventTypes();
  const operationCatalogue = createOperationCatalogue([...LIBRARY_OPERATION_DECLARATIONS, ...declared.operations]);
  const sourceClock = dependencies.clock ?? systemClock;
  const clock = () => {
    const instant = sourceClock();
    if (!(instant instanceof Date) || !Number.isFinite(instant.getTime())) throw new TypeError('Invalid command clock');
    return instant;
  };
  const communityAmbient = {
    deadlineNow: dependencies.deadlineNow ?? systemCommunityAmbient.deadlineNow,
  };
  // The owner composition root installs Community domain ports before entering this low-level mount.
  // Bind the per-kernel deadline ambient without replacing those Content-owned schema bindings.
  ensureCommunityApplication(communityAmbient);
  const communityDeclaration = createCommunityDeclaration(communityAmbient);
  const communityHttp = createCommunityHttpDeclaration(communityAmbient);
  const tokens = dependencies.tokens ?? {
    current: 1,
    keys: new Map([[1, new Uint8Array(randomBytes(32))]]),
  };
  configureDefinitionCatalogue(dependencies.pool, tokens);
  const receiptKeys = readReceiptKeyRing(
    process.env,
    dependencies.receiptKeys ?? configuredReceiptKeys(dependencies.pool),
  );
  assertReceiptKeyRing(receiptKeys, tokens);
  configureReceiptKeys(dependencies.pool, receiptKeys);
  let composedActions: AccessConfig['actions'] | undefined;
  const accessFactory = typeof dependencies.access === 'function' ? dependencies.access : createAccess;
  const { resolveAccess, realmRoleReader } = createKernelAccessResolver({
    pool: dependencies.pool,
    tokens,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    composedActions: () => composedActions,
    access:
      typeof dependencies.access === 'object'
        ? dependencies.access
        : (config) =>
            accessFactory({
              ...config,
              ...(dependencies.resourceRoles ? { resourceRoles: dependencies.resourceRoles } : {}),
            }),
    ...(dependencies.realmRoleReader === undefined ? {} : { realmRoleReader: dependencies.realmRoleReader }),
  });
  const bindKernelExecution = (client: WorkClient) =>
    bindExecutionContract(client, workExecutionPort(), historyExecutionPort);
  let opened: Promise<WorkClient> | undefined;
  const workClient = (): Promise<WorkClient> => {
    if (dependencies.workClient) return Promise.resolve(bindKernelExecution(dependencies.workClient));
    const url = dependencies.pool.options.connectionString;
    if (!url) return Promise.reject(new Error('Work client requires the pool connection string'));
    opened ??= createWorkClient(url, dependencies.pool).then(bindKernelExecution);
    return opened;
  };
  const subjects = subjectRoutes(
    createApp({
      ...dependencies,
      prepareJsonBodies,
      access: (config) => realmAwareContentAccess(resolveAccess(config)),
      tokens,
      clock,
    }),
    {
      ...dependencies,
      clock,
      tokens,
      access: () => resolveAccess({ actions: actionCatalogue(subjects), realmRoleReader }),
      viewerActionBindings: () => {
        if (!viewerBindings) throw new ProblemError('dependency_unavailable');
        return viewerBindings;
      },
      ...(dependencies.subjectReading === undefined ? {} : { reading: dependencies.subjectReading }),
    },
  );
  let publication: SubjectPagePublication | undefined;
  let subjectPageFeed: SubjectPageFeed;
  function resolvePublication(): SubjectPagePublication {
    if (publication) return publication;
    const publicationConfig = {
      pool: dependencies.pool,
      access: resolveAccess({
        actions: actionCatalogue(subjects),
        realmRoleReader,
      }),
      clock: sourceClock,
      routeKey: dependencies.routeKey,
    };
    publication = createSubjectPagePublication(publicationConfig);
    subjectPageFeed = createSubjectPageFeed({
      ...publicationConfig,
      tokens,
      publication,
    });
    return publication;
  }
  subjectPageRoutes(subjects, {
    pool: dependencies.pool,
    feed: () => {
      resolvePublication();
      return subjectPageFeed;
    },
  });
  sourceRecordRoutes(subjects, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(subjects), realmRoleReader }),
  });
  providerReviewQueueRoutes(subjects, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    workClient,
    access: () => resolveAccess({ actions: actionCatalogue(subjects), realmRoleReader }),
  });
  withdrawnProposalRoutes(subjects as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(subjects), realmRoleReader }),
  });
  const batched = bulkRoutes(subjects, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(batched), realmRoleReader }),
  });
  const app = definitionRoutes(batched as unknown as ReturnType<typeof subjectRoutes>, {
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
  const commercial = commerceRoutes(app, {
    moneyPolicy: dependencies.moneyPolicy ?? readCommerceMoneyPolicy(process.env),
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
    ...(dependencies.content?.readConsent === undefined ? {} : { readConsent: dependencies.content.readConsent }),
    ...(dependencies.commerce === undefined ? {} : { commerce: dependencies.commerce }),
  });
  buyerPaymentMethodRoutes(app as unknown as ReturnType<typeof createApp>, {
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
  geoRoutes(app as unknown as ReturnType<typeof createApp>, geo && composeGeoReader({ ...geoAccess, ...geo }));
  placeRoutes(app as unknown as ReturnType<typeof createApp>, gazetteer?.places);
  geoSubscriptionRoutes(app as unknown as Parameters<typeof geoSubscriptionRoutes>[0], () => {
    if (!subscriptions) throw new ProblemError('dependency_unavailable');
    return subscriptions.commands();
  });
  let spatialAnnotations: SpatialAnnotations | undefined;
  spatialAnnotationRoutes(app as unknown as ReturnType<typeof createApp>, {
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
  economyRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    ...(dependencies.economy === undefined ? {} : { economy: dependencies.economy }),
  });
  economySpotRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    cursorKeys: tokens,
    clock,
    ...(dependencies.economySpot === undefined ? {} : { spot: dependencies.economySpot }),
  });
  economyMarketRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    cursorKeys: tokens,
    clock,
    ...(dependencies.economyMarket === undefined ? {} : { market: dependencies.economyMarket }),
  });
  if (dependencies.economyAuction !== undefined || dependencies.describeEconomyAuction)
    economyAuctionRoutes(app as unknown as ReturnType<typeof createApp>, {
      pool: dependencies.pool,
      cursorKeys: tokens,
      clock,
      ...(dependencies.economyAuction === undefined ? {} : { auction: dependencies.economyAuction }),
    });
  if (dependencies.economyMarketRepair !== undefined)
    economyMarketRepairRoutes(app as unknown as ReturnType<typeof createApp>, dependencies.economyMarketRepair);
  if (dependencies.economyTestFunding !== undefined)
    economyTestFundingRoutes(app as unknown as ReturnType<typeof createApp>, {
      pool: dependencies.pool,
      testFunding: dependencies.economyTestFunding,
    });
  messagingRoutes(app as unknown as ReturnType<typeof createApp>, dependencies.pool, tokens);
  messagingDeliveryRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    tokens,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  let achievementProfilePublication: ReturnType<typeof createNativeAchievementProfilePublicationReader> | undefined;
  achievementRoutes(app as unknown as ReturnType<typeof createApp>, {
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
    economyPredictionRoutes(app as unknown as ReturnType<typeof createApp>, {
      pool: dependencies.pool,
      prediction: dependencies.economyPrediction,
    });
  checkInRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    access: () => resolveAccess({ actions: actionCatalogue(app), realmRoleReader }),
  });
  contributionProgressRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    trialView: dependencies.contributionTrialView ?? (() => null),
  });
  let progress: ReturnType<typeof progressRoutes>;
  progress = progressRoutes(commercial as unknown as ReturnType<typeof definitionRoutes>, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    operations: operationCatalogue,
    access: () => resolveAccess({ actions: actionCatalogue(progress), realmRoleReader }),
  });
  let yearlyGoals: ReturnType<typeof yearlyCompletionGoalRoutes>;
  yearlyGoals = yearlyCompletionGoalRoutes(commercial as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(yearlyGoals), realmRoleReader }),
  });
  let journalCommands: ReturnType<typeof createSessionCommands> | undefined;
  const deferredJournalCommands = new Proxy({} as ReturnType<typeof createSessionCommands>, {
    get(_target, property) {
      const commands = (journalCommands ??= createSessionCommands({
        pool: dependencies.pool,
        tokens,
        clock,
        access: resolveAccess({ actions: actionCatalogue(progress), realmRoleReader }),
      }));
      const value = Reflect.get(commands, property, commands);
      return typeof value === 'function' ? value.bind(commands) : value;
    },
  });
  const readingInsights = readingInsightsRoutes(progress as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
  });
  const diary = diaryRoutes(readingInsights as unknown as ReturnType<typeof definitionRoutes>, {
    tokens,
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
    access: () => resolveAccess({ actions: actionCatalogue(diary), realmRoleReader }),
  });
  const continued = continueRoutes(diary as unknown as ReturnType<typeof definitionRoutes>, {
    tokens,
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
    operations: operationCatalogue,
    ...(dependencies.search ? { search: dependencies.search } : {}),
    access: () => resolveAccess({ actions: actionCatalogue(continued), realmRoleReader }),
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
  const viewerPersonalActions: ViewerPersonalActionsReader = (actor, rows, questionId, deadline, bookCompletion) =>
    readViewerPersonalActionsPage(
      { pool: dependencies.pool, viewerActionRuntime },
      actor,
      rows,
      questionId,
      deadline,
      bookCompletion,
    );
  const feed = feedRoutes(continued as unknown as ReturnType<typeof definitionRoutes>, {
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
    access: () => resolveAccess({ actions: actionCatalogue(feed), realmRoleReader }),
    contentAccess: () => realmAwareContentAccess(resolveAccess({ actions: actionCatalogue(feed), realmRoleReader })),
    viewerPersonalActions,
    viewerActionRuntime,
  });
  const contextual = contextRoutes(feed as unknown as ReturnType<typeof definitionRoutes>, {
    tokens,
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () =>
      resolveAccess({
        actions: actionCatalogue(contextual),
        realmRoleReader,
      }),
  });
  let searched: ReturnType<typeof searchRoutes>;
  searched = searchRoutes(contextual, {
    ...dependencies,
    tokens,
    clock,
    gateAccess: () => resolveAccess({ actions: actionCatalogue(searched), realmRoleReader }),
  });
  const anonymousVerifier = dependencies.reports?.anonymousVerifier ?? dependencies.content?.anonymousVerifier;
  const cursorNow = dependencies.content?.cursorNow ?? (() => clock().getTime());
  const contentAmbient = contentRuntime.ambient;
  let contentAccess: Access | undefined;
  let realmParticipation: RealmParticipationCheck | undefined;
  let content: ReturnType<typeof mountContentHttp>['content'];
  const checkRealmParticipation: RealmParticipationCheck = (client, input, time) => {
    realmParticipation ??= communityDeclaration.createParticipation({
      pool: dependencies.pool,
      clock,
      access: resolveAccess({
        actions: actionCatalogue(content),
        realmRoleReader,
      }),
    });
    return realmParticipation(client, input, time);
  };
  const zoneTarget = createZoneFollowTargetAdapter(async (actor, id, deadline) => {
    try {
      const runtime = requireZoneResourceRuntime({
        pool: dependencies.pool,
        tokens,
        clock,
        access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
      });
      const { zone } = await runtime.reads.metadata(actor, id, deadline);
      const label = pickZoneName(zone, zone.primaryLanguage ?? '').text;
      return label ? { id: zone.id, revision: zone.revision, visibility: zone.visibility, label } : null;
    } catch (error) {
      if (error instanceof ProblemError && (error.code === 'not_found' || error.code === 'forbidden')) return null;
      throw error;
    }
  });
  const contentDependencies = {
    async favoriteDestination(actor: Actor, id: string, deadline: number) {
      if (actor.kind !== 'account') return false;
      const reads = createCollectionReads({
        pool: dependencies.pool,
        routeKey: dependencies.routeKey,
        tokens,
        clock,
        access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
      });
      const collection = await reads.readCollection(actor, id, deadline, undefined, true);
      return collection.curatorAccountId === actor.accountId && collection.membershipKind === 'curated';
    },
    async favoritePages(actor: Actor, keys: readonly FavoritePageKey[], deadline: number) {
      const entries = keys.map(({ resourceKind, resourceId }) => ({ targetId: resourceId, targetType: resourceKind }));
      const { entries: disclosed } = await currentLibraryView(
        {
          pool: dependencies.pool,
          routeKey: dependencies.routeKey,
          clock,
          tokens,
          access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
        },
        actor,
        'FULL',
        { entries },
        { deadline, withholdChangedSource: true, nativeFollowTargets: [zoneTarget] },
      );
      return disclosed.map(({ target, targetId, targetType }) => {
        if (!target || target.id !== targetId) return null;
        if (targetType === 'subject') return 'types' in target ? { title: target.label?.value ?? null } : null;
        return target.type === targetType && typeof target.label === 'string' ? { title: target.label } : null;
      });
    },
    ...createModerationDirectoryReaders({
      pool: dependencies.pool,
      clock,
      access: () => resolveAccess({ actions: actionCatalogue(content), realmRoleReader }),
    }),
    get editionPublisherAccess() {
      return resolveAccess({ actions: actionCatalogue(content), realmRoleReader });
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
    ...(dependencies.content?.acceptedAnswerPlaceId === undefined
      ? {}
      : { acceptedAnswerPlaceId: dependencies.content.acceptedAnswerPlaceId }),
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
        contentAccess = realmAwareContentAccess(resolveAccess({ actions: actionCatalogue(content), realmRoleReader }));
      return contentAccess;
    },
  };
  bindHostedReadingPort(
    createNativeHostedReadingPort({
      pool: dependencies.pool,
      tokens,
      clock,
      get access() {
        return contentDependencies.access;
      },
      ...(dependencies.content?.disclosureBarrier === undefined
        ? {}
        : { disclosureBarrier: dependencies.content.disclosureBarrier }),
      ...(dependencies.content?.pageDisclosureBarrier === undefined
        ? {}
        : { pageDisclosureBarrier: dependencies.content.pageDisclosureBarrier }),
    }),
  );
  let hostedReading: ReturnType<typeof hostedReadingRoutes>;
  hostedReading = hostedReadingRoutes(commercial as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(hostedReading), realmRoleReader }),
  });
  const mounted = declared.mount(
    searched as unknown as Parameters<typeof mountContentHttp>[0],
    app as unknown as Parameters<typeof mountContentHttp>[1],
    {
      content: contentDependencies,
      notice: {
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
            actions: actionCatalogue(granted),
            realmRoleReader,
          });
        },
      },
    },
  );
  content = mounted.content;
  const media = mounted.media;
  const granted = accessRoutes(media as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    clock,
    tokens,
    access: () => resolveAccess({ actions: actionCatalogue(granted), realmRoleReader }),
    realmRoleReader,
    grantResources: () => {
      if (!viewerResources) throw new ProblemError('dependency_unavailable');
      return viewerResources;
    },
  });
  const exposed = exposureRoutes(granted as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    clock,
    cursorKeys: tokens,
    access: () => resolveAccess({ actions: actionCatalogue(exposed), realmRoleReader }),
  });
  const community = communityHttp.routes(exposed as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(community), realmRoleReader }),
    tokens,
    workClient,
  });
  profileContributionSearchRoutes(app as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    tokens,
    clock,
    contentAccess: () => contentDependencies.access,
  });
  recentSearchRoutes(app as unknown as ReturnType<typeof createApp>, {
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
        composeNativeContentShelfTitleInputs(dependencies.pool, dependencies.routeKey, () => {
          if (!composedActions) throw new KernelAccessCompositionError();
          return resolveAccess({ actions: composedActions, realmRoleReader });
        }),
      ));
  const personal = personalLibraryRoutes(community as unknown as ReturnType<typeof definitionRoutes>, {
    ...(dependencies.typeSourceObserved ? { typeSourceObserved: dependencies.typeSourceObserved } : {}),
    ...(dependencies.loanHttpWork === undefined ? {} : { loanHttpWork: dependencies.loanHttpWork }),
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(personal), realmRoleReader }),
    followTargets: [
      createRealmCategoryFollowTargetAdapter(async (actor, id, deadline) => {
        const category = await readRealmCategoryById(dependencies.pool, id, deadline);
        if (!category) return null;
        const realm = await readRealm(
          { pool: dependencies.pool, access: resolveAccess({ actions: actionCatalogue(community), realmRoleReader }) },
          actor,
          category.realmId,
          { deadline },
        );
        return realm && realm.contextId !== null
          ? {
              id: category.id,
              realmId: realm.realmId,
              category: category.key,
              revision: realm.headRevisionId,
              label: realm.title,
            }
          : null;
      }),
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
      const access = resolveAccess({ actions: actionCatalogue(personal), realmRoleReader });
      return createDefaultShelfReads({
        pool: dependencies.pool,
        tokens,
        clock,
        access,
        maintenance: createShelfMaintenanceOps({
          pool: dependencies.pool,
          access,
          client: workClient,
          clock,
          ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
        }),
        ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
        ...dependencies.shelves,
        ...(shelfTitleSource === undefined ? {} : { titleSource: shelfTitleSource }),
      });
    },
  });
  libraryExportRoutes(personal as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    clock,
    workClient,
    access: () => resolveAccess({ actions: actionCatalogue(personal), realmRoleReader }),
  });
  libraryArchiveMergeRoutes(personal as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    clock,
    workClient,
    ...(journalCommands === undefined ? {} : { journalCommands }),
    access: () => resolveAccess({ actions: actionCatalogue(personal), realmRoleReader }),
  });
  passageNotebookRoutes(personal as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(personal), realmRoleReader }),
  });
  copyArchiveRoutes(personal as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    clock,
    workClient,
    access: () => resolveAccess({ actions: actionCatalogue(personal), realmRoleReader }),
  });
  libraryArchiveCollectionRecoveryRoutes(personal as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    routeKey: dependencies.routeKey,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(personal), realmRoleReader }),
  });
  const bangumi = bangumiImportRoutes(personal as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(bangumi), realmRoleReader }),
  });
  const mal = malImportRoutes(bangumi as unknown as ReturnType<typeof definitionRoutes>, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    journal: deferredJournalCommands,
    access: () => resolveAccess({ actions: actionCatalogue(mal), realmRoleReader }),
  });
  const aniList = aniListImportRoutes(mal as unknown as ReturnType<typeof definitionRoutes>, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(aniList), realmRoleReader }),
  });
  const vndbImports = vndbImportRoutes(aniList as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(vndbImports), realmRoleReader }),
    ...(dependencies.shelfTypeDigest === undefined ? {} : { shelfTypeDigest: dependencies.shelfTypeDigest }),
    ...(dependencies.typeSourceObserved ? { typeSourceObserved: dependencies.typeSourceObserved } : {}),
  });
  const goodreadsImports = goodreadsImportRoutes(vndbImports as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    clock,
    now: () => clock().getTime(),
    access: () => resolveAccess({ actions: actionCatalogue(goodreadsImports), realmRoleReader }),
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
  const labels = personalLabelRoutes(goodreadsImports as unknown as ReturnType<typeof definitionRoutes>, {
    routeKey: dependencies.routeKey,
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(labels), realmRoleReader }),
  });
  // Collection FULL facts use this server route key and the admitted route job deadline.
  const collections = collectionRoutes(labels as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    viewerPersonalActions,
    workClient,
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    ...(dependencies.search ? { search: dependencies.search } : {}),
    access: () =>
      resolveAccess({
        actions: actionCatalogue(collections),
        realmRoleReader,
      }),
  });
  const pins = pinRoutes(collections as unknown as ReturnType<typeof definitionRoutes>, {
    pool: dependencies.pool,
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(pins), realmRoleReader }),
  });
  const rating = createRatingModule({
    pool: dependencies.pool,
    capabilities: dependencies.rating ?? createNativeRatingCapabilities({ clock }),
  });
  let sourceStatistics: RatingHttpApp;
  sourceStatistics = rating.mount(pins as unknown as Parameters<typeof rating.mount>[0], {
    routeKey: dependencies.routeKey,
    tokens,
    clock,
    deadlineNow: communityAmbient.deadlineNow,
    access: () => resolveAccess({ actions: actionCatalogue(sourceStatistics), realmRoleReader }),
  });
  const zones = zoneRoutes(sourceStatistics, {
    pool: dependencies.pool,
    routeKey: dependencies.routeKey,
    ...(dependencies.search ? { search: dependencies.search } : {}),
    tokens,
    clock,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
  });
  const mountedViewerResources = new Map<string, ViewerActionResource>([
    ...subjectViewerActionResources(),
    ...declared.permissions,
    ['semantic.context', contextViewerActionResource],
    ['access.account', accountViewerActionResource],
    ['library.collection', collectionViewerActionResource],
    ...communityHttp.viewerResources,
    ['semantic.zone', zoneViewerActionResource],
  ]);
  for (const [type, resource] of dependencies.viewerActionResources ?? []) {
    if (mountedViewerResources.has(type)) throw new Error(`${type}: duplicate viewer actions registration`);
    mountedViewerResources.set(type, resource);
  }
  viewerResources = mountedViewerResources;
  launcherDistributionRoutes(zones as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    clock,
    tokens,
  });
  const publicationReaders: Parameters<typeof templateRoutes>[1] = {
    pool: dependencies.pool,
    clock,
    tokens,
    roles: realmRoleReader,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
    async requireSubjects(actor, ids, deadline) {
      const read = await readCurrentSubjectSummaries(
        {
          pool: dependencies.pool,
          actor,
          deadline,
          routeKey: dependencies.routeKey,
          access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
        },
        ids,
      );
      await read.verify();
      if (ids.some((id) => !read.summaries.get(id))) throw new ProblemError('not_found');
    },
  };
  atlasRoutes(zones as unknown as ReturnType<typeof createApp>, publicationReaders);
  templateRoutes(zones as unknown as ReturnType<typeof createApp>, publicationReaders);
  privateFileRoutes(zones as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    clock,
    routeKey: dependencies.routeKey,
  });
  const applicationData = {
    pool: dependencies.pool,
    clock,
    tokens,
    access: () => resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
  };
  applicationDataRoutes(zones as unknown as ReturnType<typeof createApp>, applicationData);
  atlasExplorationRoutes(zones as unknown as ReturnType<typeof createApp>, applicationData);
  footprintRoutes(zones as unknown as ReturnType<typeof createApp>, {
    pool: dependencies.pool,
    clock,
    tokens,
    canLinkProgress: canLinkFootprintProgress,
    ...(dependencies.footprintSteamPlaytime ? { steamPlaytime: dependencies.footprintSteamPlaytime } : {}),
    subjectSummaries: (actor, deadline, ids) =>
      readCurrentSubjectSummaries(
        {
          pool: dependencies.pool,
          actor,
          deadline,
          routeKey: dependencies.routeKey,
          access: resolveAccess({ actions: actionCatalogue(zones), realmRoleReader }),
        },
        ids,
      ),
  });
  for (const module of dependencies.modules ?? []) module(zones as unknown as ReturnType<typeof createApp>);
  viewerActionsRoutes(zones as unknown as ReturnType<typeof createApp>, {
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
  const actions = actionCatalogue({ routes }, new Map([...communityHttp.actions, ...declared.actions]));
  viewerBindings = compileViewerActionBindings(routes, actions);
  viewerGuestSecurity = compileGuestSecurity(routes);
  for (const [type, resource] of mountedViewerResources) {
    const actions = new Set([
      resource.readAction,
      ...(viewerBindings.get(type) ?? []).flatMap(viewerActionBindingActions),
    ]);
    if (actions.size > 64)
      throw new Error(`${type}: viewer actions exceed 64 candidate actions or 256 operation bindings`);
  }
  const parameterNames = new Map<string, { name: string; method: string; path: string }>();
  for (const route of routes) {
    const segments = route.path.split('/');
    for (const [position, segment] of segments.entries()) {
      if (segment.startsWith(':')) {
        const name = segment.slice(1);
        const key = JSON.stringify(
          segments.slice(0, position).map((prefixSegment) => (prefixSegment.startsWith(':') ? ':' : prefixSegment)),
        );
        const first = parameterNames.get(key);
        if (first && first.name !== name) {
          throw new Error(
            `${first.method.toUpperCase()} ${first.path} and ${route.method.toUpperCase()} ${route.path}: inconsistent path parameter name at position ${position}`,
          );
        }
        if (!first)
          parameterNames.set(key, {
            name,
            method: route.method,
            path: route.path,
          });
      }
    }
    if (route.hooks.detail?.hide === true) continue;
    try {
      parseExposure(route.hooks.detail);
    } catch (cause) {
      throw new Error(`${route.method.toUpperCase()} ${route.path}: invalid x-exposure declaration`, { cause });
    }
  }
  const consentedScopeCount = accessActionCatalogue(actions).size;
  if (consentedScopeCount > MAX_CONSENTED_SCOPES)
    throw new Error(
      `Kernel action catalogue has ${consentedScopeCount} actions; consented scope bound is ${MAX_CONSENTED_SCOPES}`,
    );
  composedActions = actions;
  bindKernelActionCatalogue(zones, actions);
  assertInternalActionDeclarations(actions);
  assertDeclaredResourceTypes(zones, dependencies.resourceRoles, actions);
  dependencies.onAccessReady?.(resolveAccess({ actions, realmRoleReader }), {
    resources: mountedViewerResources,
    bindings: viewerBindings,
  });
  mountSubjectPagePublication(zones, resolvePublication);
  return zones as Kernel;
}

/** Complete native declarations and composition checks, without compiling an HTTP request host. */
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

// The module inherits definition routes. Keep their existing schemas only once: intersecting
// another copy expands their response unions beyond the compiler's representable type size.
// `platform` is only Zone hold/releaseHold/purge; exposure stays on exposureRoutes.
type ZoneComposition = Omit<ReturnType<typeof zoneRoutes>, '~Routes'> & {
  '~Routes': {
    v1: Pick<ReturnType<typeof zoneRoutes>['~Routes']['v1'], 'zones' | 'platform'>;
  };
};

type KernelComposition = ZoneComposition &
  ReturnType<typeof launcherDistributionRoutes> &
  ReturnType<typeof atlasRoutes> &
  ReturnType<typeof templateRoutes> &
  ReturnType<typeof applicationDataRoutes> &
  ReturnType<typeof atlasExplorationRoutes> &
  ReturnType<typeof footprintRoutes> &
  ReturnType<typeof privateFileRoutes> &
  ReturnType<typeof profileContributionSearchRoutes> &
  ReturnType<typeof recentSearchRoutes> &
  ReturnType<typeof viewerActionsRoutes> &
  RatingHttpApp &
  ReturnType<typeof collectionRoutes> &
  ReturnType<typeof continueRoutes> &
  ReturnType<typeof feedRoutes> &
  ReturnType<typeof pinRoutes> &
  ReturnType<typeof personalLabelRoutes> &
  ReturnType<typeof personalLibraryRoutes> &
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
  ReturnType<typeof sourceRecordRoutes> &
  ReturnType<typeof profileRoutes> &
  ReturnType<typeof accessRoutes> &
  ReturnType<typeof erasureStatusRoutes> &
  ContentHttpRoutes &
  ReturnType<typeof searchRoutes> &
  ReturnType<typeof payoutRoutes> &
  ReturnType<typeof commerceRoutes> &
  ReturnType<typeof buyerPaymentMethodRoutes> &
  ReturnType<typeof economyRoutes> &
  ReturnType<typeof geoRoutes> &
  ReturnType<typeof placeRoutes> &
  ReturnType<typeof geoSubscriptionRoutes> &
  ReturnType<typeof spatialAnnotationRoutes> &
  ReturnType<typeof economySpotRoutes> &
  ReturnType<typeof economyMarketRoutes> &
  ReturnType<typeof economyAuctionRoutes> &
  ReturnType<typeof economyMarketRepairRoutes> &
  ReturnType<typeof economyTestFundingRoutes> &
  ReturnType<typeof achievementRoutes> &
  ReturnType<typeof messagingRoutes> &
  ReturnType<typeof messagingDeliveryRoutes> &
  ReturnType<typeof contributionProgressRoutes> &
  ReturnType<typeof checkInRoutes> &
  ReturnType<typeof economyPredictionRoutes> &
  ReturnType<typeof progressRoutes> &
  ReturnType<typeof readingInsightsRoutes> &
  ReturnType<typeof yearlyCompletionGoalRoutes> &
  ReturnType<typeof hostedReadingRoutes> &
  ReturnType<typeof diaryRoutes> &
  ReturnType<typeof contextRoutes> &
  ReturnType<typeof providerReviewQueueRoutes> &
  ReturnType<typeof withdrawnProposalRoutes>;
export type Kernel = KernelComposition;

// Every route module inherits the same definition routes. Reuse their method types
// once: intersecting all inherited response unions can exceed TypeScript's union limit.
type ClientRoutes<Routes, Base> = {
  [Key in keyof Routes]: Key extends keyof Base
    ? Base[Key] extends { body: unknown; response: unknown }
      ? Base[Key]
      : ClientRoutes<Routes[Key], Base[Key]>
    : Routes[Key];
};

/** createKernel guarantees one parameter name for each route position. */
export type ClientKernel = Elysia<
  KernelComposition['~Prefix'],
  'local',
  KernelComposition['~Singleton'],
  KernelComposition['~Definitions'],
  KernelComposition['~Metadata'],
  ClientRoutes<KernelComposition['~Routes'], ReturnType<typeof definitionRoutes>['~Routes']> & DefinitionImportRoutes,
  KernelComposition['~Ephemeral'],
  KernelComposition['~Volatile']
>;

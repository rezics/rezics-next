import { connectMainAuthority, readMainConfig, type MainConfig } from './composition/main-transport.ts';
import { bindMainAuthority } from './command/main-protocol.ts';
import { verifyMainDatabase } from './command/main-stage.ts';
import { createLivePresenceStore } from './presence/runtime.ts';
import { composeGeoSearch } from './composition/geo-search.ts';
import { createWorkspace } from './library/workspace.ts';
import { createGeoProjection, readGeoServiceConfig, type GeoServiceConfig } from './composition/geo-transport.ts';
import { composeBirthCanonicalCoverage, composeRatingDependencies } from './composition/rating.ts';
import { createNativeRatingCapabilities } from './rating/module.ts';
import { readCommerceMoneyPolicy, type CommerceMoneyPolicy } from './commerce/money.ts';
import { openAIProvider, supportsInferenceModel, validProviderKey, type InferenceProvider } from './ai/provider.ts';
import { isEconomyBookId } from './economy/contract.ts';
import { enqueueMarketRepair } from './economy/storage/market-repair.ts';
import { readEconomyInferenceConfig } from './composition/economy-inference.ts';
import { bindEconomyInference } from './composition/economy-inference-binding.ts';
import { createNativeEconomyInventory, createNativeEconomyWallet } from './composition/economy.ts';
import { createNativeEconomySpot } from './composition/economy-spot.ts';
import { withCommittedSpotWake } from './composition/economy-spot-wake.ts';
import { createNativeEconomyAuction, readEconomyAuctionConfig } from './composition/economy-auction.ts';
import {
  createNativeEconomyMarket,
  readEconomyItemHome,
  readEconomyMarketConfig,
} from './composition/economy-market.ts';
import { createNativeEconomyMarketRepair } from './composition/economy-market-repair.ts';
import { bindEconomyTestFunding, readEconomyTestFundingConfig } from './composition/economy-test-funding.ts';
import { bindGiveaways, readGiveawayConfig } from './composition/giveaways.ts';
import { bindAssetShop, readAssetShopConfig } from './composition/asset-shop.ts';
import { createNativeEconomyPrediction, readEconomyPredictionConfig } from './composition/economy-prediction.ts';
import { readFirstPostTrialConfig, type FirstPostTrialConfig } from './incentive/trial-config.ts';
import { classifyUnavailability } from './access/unavailable.ts';
import type { WriteRateLimiter } from './access/write-rate.ts';
import { createWriteRateStage, type WriteRateStageOptions } from './access/write-rate-stage.ts';
import { createPool, KERNEL_POOL_MAX, readPoolAcquireTimeoutMillis } from './database/pool.ts';
import { fillPool, readHttpPoolPolicy, type HttpPoolPolicy } from './database/http-startup.ts';
import type { Pool } from 'pg';
import type { Kernel, KernelDependencies } from './http/kernel.ts';
import { createSteamPlaytimeLookup } from './footprint/steam.ts';
import type { KeyRing } from './tokens/seal.ts';
import {
  ConfigError,
  readCommerceConfig,
  validateTestPaymentProfilesConfig,
  type CommerceConfig,
  type TestStripePaymentProfilesConfig,
} from './commerce/config.ts';
import { createStripePort, createCommerceWork } from './commerce/payment-host.ts';
import { createWorkClient } from './work/client.ts';
import { readContentConfig } from './content/config.ts';
import type { ContentRuntime } from './content/runtime.ts';
import { configureReceiptKeys, configuredReceiptKeys, readReceiptKeyRing } from './command/receipt-key.ts';
import {
  createKernelCreditSearchSource,
  createKernelRuntimeDefaults,
  decodeKey,
  required,
} from './composition/runtime-defaults.ts';
import { composeSemanticDomain } from './composition/semantic.ts';
import { bindDefaultSemanticDomain } from './semantic/adapters/index.ts';
import { composeNativeContentShelfTitleInputs } from './composition/content.ts';
import type { Access } from './request/access.ts';

import { bundledRelease } from '@rezics/definitions/bundled';
import { setupPresentation } from './presentation/setup.ts';
import { createRatedSubjectSource } from './search/rated-source.ts';
import {
  createInstalledBookRank,
  createInstalledSearchService,
  type InstalledBookRankConfig,
} from './search/installed-service.ts';
import { setupSemantic, shareSubjectWriterHomes } from './semantic/setup.ts';
import { readRelease } from './semantic/definitions.ts';
import { setupContent } from './content/setup.ts';
import { createRealmSubjectSearchSource } from './content/index.ts';
import { createOpenSearch } from './search/opensearch.ts';
import { observeSearchIdentityEpoch } from './search/identity-epoch.ts';
import {
  readSearchConfig,
  type SearchConfig,
  configuredBookRankLifetime,
  readBookRankReceiverKeys,
} from './search/config.ts';
import type { AuthenticationConfig } from './access/authenticate.ts';
import {
  createDefaultPublicFilterRuntime,
  type DefaultPublicFilterRuntime,
  retainPublicFilterRepair,
  createDefaultDiscoverySearch,
  type DefaultDiscoverySearch,
  type DiscoveryServingObservation,
} from './search/discovery-host.ts';
import { createDiscoveryProducerEntry } from './composition/discovery.ts';
import { composeLibraryDomain } from './composition/library.ts';
import { MAX_HTTP_BODY_LIMIT } from './http/body.ts';
import { receiveSubjects, subjectDispatch } from './http/subject-dispatch.ts';
import { ADMISSION_LIMITS, ADMISSION_RETURN_LIMIT } from './http/admission-limits.ts';
import {
  createListenerAdmission,
  listenerPorts,
  readHttpAddress,
  readHttpBudgets,
  readHttpLimit,
  type HttpListener,
} from './http/listeners.ts';
import { installNativeHistory } from './composition/history.ts';
import type { SearchNativePorts } from './search/composition.ts';
import type { BookCardPublicationReader } from './search/native-ports.ts';
import { readPublishedBookCards } from './semantic/search-book-cards.ts';
import type { KernelRuntimeDefaults } from './composition/runtime-defaults.ts';

export { createKernelCreditSearchSource, createKernelRuntimeDefaults };
export type { KernelRuntimeDefaults, KernelRuntimeOverrides } from './composition/runtime-defaults.ts';

export type ServerConfig = {
  mainAuthority?: MainConfig;
  presenceRedisUrl?: string;
  moneyPolicy?: CommerceMoneyPolicy;
  databaseUrl: string;
  httpPermits?: number;
  httpSearchPermits?: number;
  httpPoolSize?: number;
  httpPoolPolicy?: HttpPoolPolicy;
  httpHealthPermits?: number;
  httpBearerPermits?: number;
  poolAcquireTimeoutMillis: number;
  normalQueueLimit?: number;
  /** Test override for verifying that the server pool survives its idle eviction interval. */
  poolIdleTimeoutMillis?: number;
  hostname: string;
  port: number;
  routeKey: Uint8Array;
  tokens: KeyRing;
  footprintSteamKey?: string;
  geo?: GeoServiceConfig;
  searchNativePorts?: SearchNativePorts;
  bookCardPublications?: BookCardPublicationReader;
  observeDiscoveryServing?(observation: DiscoveryServingObservation): void;
  /** In-process diagnostic only. No environment or request setting enables it. */
  observeHttp?: (pool: Pool) => (request: Request, handle: () => Response | Promise<Response>) => Promise<Response>;
  receiptKeys?: KeyRing;
  inferenceProvider?: InferenceProvider;
  commerce: CommerceConfig | null;
  /** Explicit isolated-rail wiring for a test host. Environment config never sets this. */
  buyerPaymentMethods?: Readonly<{
    stripe: TestStripePaymentProfilesConfig;
    publishableKey: string;
  }>;
  economyBookId?: string;
  economyNode?: string;
  economyInference?: NonNullable<ReturnType<typeof readEconomyInferenceConfig>>;
  economyItemHomeId?: string;
  economyMarket?: NonNullable<ReturnType<typeof readEconomyMarketConfig>>;
  economyAuction?: NonNullable<ReturnType<typeof readEconomyAuctionConfig>>;
  economyTestFunding?: NonNullable<ReturnType<typeof readEconomyTestFundingConfig>>;
  giveaways?: NonNullable<ReturnType<typeof readGiveawayConfig>>;
  assetShop?: NonNullable<ReturnType<typeof readAssetShopConfig>>;
  workspaceNode?: string;
  economyPrediction?: NonNullable<ReturnType<typeof readEconomyPredictionConfig>>;
  firstPostTrial?: FirstPostTrialConfig;
  content: ContentRuntime & { shelfTitleInputs?: ReturnType<typeof composeNativeContentShelfTitleInputs> };
  search?: SearchConfig;
  bookRank?: InstalledBookRankConfig;
  writeRate?: WriteRateLimiter;
  rateAttribution?: WriteRateStageOptions;
  auth?: AuthenticationConfig;
};

export function readConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const databaseUrl = required(env, 'DATABASE_URL');
  const mainAuthority = readMainConfig(env);
  const presenceRedisUrl = env.KERNEL_PRESENCE_REDIS_URL;
  if (presenceRedisUrl !== undefined) {
    const parsed = URL.parse(presenceRedisUrl);
    if (!parsed || !['redis:', 'rediss:'].includes(parsed.protocol) || !parsed.hostname)
      throw new ConfigError('KERNEL_PRESENCE_REDIS_URL');
  }
  const poolAcquireTimeoutMillis = readPoolAcquireTimeoutMillis(env);
  const budgets = readHttpBudgets(env);
  const routeKey = decodeKey(required(env, 'KERNEL_ROUTE_KEY'), 'KERNEL_ROUTE_KEY', 32);
  const defaults = createKernelRuntimeDefaults({ env });
  createWriteRateStage(defaults.writeRate, defaults.rateAttribution); // Validate trusted transport configuration at startup.

  const address = readHttpAddress(env);
  const search = readSearchConfig(env);
  const rankLifetime = configuredBookRankLifetime(env, search);
  const rankKeys = rankLifetime && readBookRankReceiverKeys(env);
  const geo = readGeoServiceConfig(env);
  const commerce = readCommerceConfig(env);
  const footprintSteamKey = env.FOOTPRINT_STEAM_API_KEY;
  if (footprintSteamKey !== undefined && !/^[0-9a-fA-F]{32}$/.test(footprintSteamKey))
    throw new ConfigError('FOOTPRINT_STEAM_API_KEY');
  const economyBookId = env.KERNEL_ECONOMY_BOOK_ID;
  if (economyBookId !== undefined && !isEconomyBookId(economyBookId)) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  const economyNode = env.KERNEL_ECONOMY_NODE;
  if (economyNode !== undefined && (!economyNode.trim() || economyNode.length > 255))
    throw new ConfigError('KERNEL_ECONOMY_NODE');
  const economyInference = readEconomyInferenceConfig(env);
  const economyItemHomeId = readEconomyItemHome(env);
  const economyMarket = readEconomyMarketConfig(env);
  const economyAuction = readEconomyAuctionConfig(env, economyMarket);
  const economyTestFunding = readEconomyTestFundingConfig(env);
  const giveaways = readGiveawayConfig(env);
  const assetShop = readAssetShopConfig(env);
  const workspaceNode = env.NODE_ENV === 'development' ? env.KERNEL_TEST_LIBRARY_WORKSPACE_NODE : undefined;
  if (workspaceNode !== undefined && (!workspaceNode.trim() || workspaceNode.length > 255))
    throw new ConfigError('KERNEL_TEST_LIBRARY_WORKSPACE_NODE');
  const economyPrediction = readEconomyPredictionConfig(env);
  const firstPostTrial = readFirstPostTrialConfig(env);
  const requiresEconomyOwner = economyInference || economyItemHomeId || economyTestFunding || economyPrediction;
  const providerKey = env.KERNEL_INFERENCE_OPENAI_API_KEY;
  const pricing = economyInference && economyInference !== 'recovery' ? economyInference : undefined;
  if (pricing && providerKey !== undefined) {
    if (!validProviderKey(providerKey)) throw new ConfigError('KERNEL_INFERENCE_OPENAI_API_KEY');
    if (!supportsInferenceModel(pricing.model, pricing.maxOutputTokens) || pricing.reviewSeconds < 60)
      throw new ConfigError('KERNEL_ECONOMY_INFERENCE');
  }
  if (requiresEconomyOwner && economyBookId === undefined) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  if (requiresEconomyOwner && economyNode === undefined) throw new ConfigError('KERNEL_ECONOMY_NODE');
  if ((economyPrediction || economyAuction) && !economyBookId?.startsWith('test:'))
    throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  return {
    databaseUrl,
    ...(mainAuthority && { mainAuthority }),
    ...(presenceRedisUrl ? { presenceRedisUrl } : {}),
    ...budgets,
    poolAcquireTimeoutMillis,
    ...address,
    routeKey,
    tokens: defaults.tokens,
    ...(footprintSteamKey === undefined ? {} : { footprintSteamKey }),
    receiptKeys: defaults.receiptKeys,
    writeRate: defaults.writeRate,
    rateAttribution: defaults.rateAttribution,
    ...(defaults.auth === undefined ? {} : { auth: defaults.auth }),
    commerce,
    ...(economyBookId === undefined ? {} : { economyBookId }),
    ...(economyNode === undefined ? {} : { economyNode }),
    ...(economyInference === undefined ? {} : { economyInference }),
    ...(economyItemHomeId === undefined ? {} : { economyItemHomeId }),
    ...(pricing && providerKey ? { inferenceProvider: openAIProvider(providerKey) } : {}),
    ...(economyMarket === undefined ? {} : { economyMarket }),
    ...(economyAuction === undefined ? {} : { economyAuction }),
    ...(economyTestFunding === undefined ? {} : { economyTestFunding }),
    ...(giveaways === undefined ? {} : { giveaways }),
    ...(assetShop === undefined ? {} : { assetShop }),
    ...(workspaceNode === undefined ? {} : { workspaceNode }),
    ...(economyPrediction === undefined ? {} : { economyPrediction }),
    ...(firstPostTrial === undefined ? {} : { firstPostTrial }),
    moneyPolicy: readCommerceMoneyPolicy(env),
    content: readContentConfig(env),
    ...(search === undefined ? {} : { search }),
    ...(rankLifetime && rankKeys && { bookRank: { keys: rankKeys, lifetime: rankLifetime } }),
    ...(geo === undefined ? {} : { geo }),
  };
}

type RunningServer = {
  url: URL;
  /** Instantaneous listener counts, read only by the in-process host. */
  load(): {
    requests: number;
    normal: number;
    bearer: number;
    waiting: number;
    waitingNormal: number;
    searchNormal: number;
    searchWaiting: number;
    dataNonIdle: number;
    dataWaiting: number;
  };
  pool: Readonly<{
    totalCount: number;
    idleCount: number;
    max: number;
    idleTimeoutMillis: number;
  }>;
  stop(): Promise<void>;
};

export function startServer(config: ServerConfig, listener?: HttpListener): Promise<RunningServer> & RunningServer {
  const paymentMethods = config.buyerPaymentMethods;
  if (paymentMethods) {
    validateTestPaymentProfilesConfig(paymentMethods.stripe);
    if (!/^pk_test_[A-Za-z0-9_]+$/.test(paymentMethods.publishableKey))
      throw new ConfigError('buyer payment methods test publishable key');
  }
  const httpPermits =
    listener?.limits.permits ?? readHttpLimit(config.httpPermits, 'KERNEL_HTTP_PERMITS', ADMISSION_LIMITS.permits, 128);
  const httpPoolSize =
    listener?.limits.connections ?? readHttpLimit(config.httpPoolSize, 'KERNEL_HTTP_POOL_SIZE', KERNEL_POOL_MAX, 100);
  const healthPermits = listener?.limits.reserved ?? config.httpHealthPermits ?? ADMISSION_LIMITS.reserved;
  const admission = createListenerAdmission(
    listener?.limits ?? {
      permits: httpPermits,
      reserved: healthPermits,
      bearer: config.httpBearerPermits ?? ADMISSION_LIMITS.bearer,
      queue: ADMISSION_LIMITS.queue,
      returning: ADMISSION_RETURN_LIMIT,
      ...(config.normalQueueLimit === undefined ? {} : { normalQueue: config.normalQueueLimit }),
      ...(config.httpSearchPermits === undefined ? {} : { searchPermits: config.httpSearchPermits }),
    },
    listener?.placement === 'search',
  );
  if (listener?.writerHomes) shareSubjectWriterHomes(admission, listener.writerHomes);
  composeRatingDependencies();
  installNativeHistory();
  let defaults: KernelRuntimeDefaults;
  const poolOptions = {
    connectionTimeoutMillis: config.poolAcquireTimeoutMillis,
    ...(config.poolIdleTimeoutMillis === undefined ? {} : { idleTimeoutMillis: config.poolIdleTimeoutMillis }),
  };
  const pool = createPool(config.databaseUrl, {
    ...poolOptions,
    max: httpPoolSize,
    min: httpPoolSize,
    pipeline: true,
    httpPolicy: readHttpPoolPolicy(config.httpPoolPolicy, httpPoolSize),
  });
  composeBirthCanonicalCoverage(pool);
  const observeHttp = config.observeHttp?.(pool);
  const healthPool = createPool(config.databaseUrl, {
    ...poolOptions,
    max: healthPermits,
    min: healthPermits,
  });
  const receiptKeys = readReceiptKeyRing(process.env, config.receiptKeys ?? configuredReceiptKeys(pool));
  configureReceiptKeys(pool, receiptKeys);
  const peers = new WeakMap<Request, string>();
  const searchConfig = config.search;
  const commerce = config.commerce;
  const moneyPolicy = config.moneyPolicy ?? readCommerceMoneyPolicy(process.env);
  // One client for the process. The server enqueues no index work and runs no relay.
  const openSearch =
    searchConfig === undefined
      ? undefined
      : createOpenSearch(searchConfig.url, {
          boundBookPit: true,
          ...((searchConfig.primaryShards ?? 1) === 1 && { discoveryReaderLease: true as const }),
        });
  const bookRank = openSearch && createInstalledBookRank(pool, config, openSearch);
  let app: Pick<Kernel, 'fetch'> | undefined;
  let publicFilters: DefaultPublicFilterRuntime | undefined;
  let discovery: DefaultDiscoverySearch | undefined;
  let presence: ReturnType<typeof createLivePresenceStore> | undefined;
  let workClient: ReturnType<typeof createWorkClient> | undefined;
  type NativeAuthorErasureWorkflows = NonNullable<ContentRuntime['workflows']>;
  let contentWorkflows: Promise<NativeAuthorErasureWorkflows> | undefined;
  let shelfTitleAccess: Access | undefined;
  const workflows = (): Promise<NativeAuthorErasureWorkflows> =>
    (contentWorkflows ??= (async () => {
      // Load the client on first use. A status request never registers worker jobs.
      const [{ createContentOperationClient }, client] = await Promise.all([
        import('./content/operation-client.ts'),
        workClient!,
      ]);
      return createContentOperationClient({ pool, client, clock: defaults.clock });
    })());
  const operationWorkflows: NativeAuthorErasureWorkflows = {
    async enqueue(input, context) {
      await (await workflows()).enqueue(input, context);
    },
    async status(operationId, context) {
      return (await workflows()).status(operationId, context);
    },
  };
  const activeRequests = new Set<Promise<void>>();
  async function initialize() {
    await fillPool(healthPool);
    await fillPool(pool);
    if (config.mainAuthority) {
      await verifyMainDatabase(pool, Date.now() + config.poolAcquireTimeoutMillis);
      bindMainAuthority(pool, connectMainAuthority(config.mainAuthority));
    }
    const searchNativePorts =
      config.searchNativePorts ?? (await import('./composition/search-native.ts')).composeSearchNativePorts();
    defaults = createKernelRuntimeDefaults({
      searchNativePorts,
      tokens: config.tokens,
      receiptKeys,
      ...(config.writeRate === undefined ? {} : { writeRate: config.writeRate }),
      ...(config.rateAttribution === undefined ? {} : { rateAttribution: config.rateAttribution }),
      ...(config.auth === undefined ? {} : { auth: config.auth }),
    });
    const domain = composeSemanticDomain({ env: process.env }, searchNativePorts);
    if (domain) bindDefaultSemanticDomain(domain);
    const digest = await setupSemantic(pool, bundledRelease);
    // Verify the stored body once before this listener can receive a burst.
    // Only the immutable body survives. Each request still reads its own head.
    if (!(await readRelease(pool, digest, { composed: false }))) throw new Error('Missing startup definition release');
    if (searchConfig && (!listener?.placement || listener.placement === 'search')) {
      // Give this pool one chance to build the birth vector during startup.
      // Never wait for it or reuse a readiness verdict. Each request observes both live cuts.
      void observeSearchIdentityEpoch(pool, Date.now() + 500).catch((error: unknown) => {
        if (!classifyUnavailability(error)) console.warn('Search identity startup observation failed');
      });
    }
    await setupContent(pool);
    await setupPresentation(pool);
    workClient = createWorkClient(config.databaseUrl, pool);
    // Observe startup rejection immediately; the webhook and stop still receive it.
    void workClient.catch(() => {});
    const client = workClient;
    const kernelWorkClient = await client;
    const geoSpatial = config.geo === undefined ? undefined : createGeoProjection(config.geo);
    const geographicSearch = geoSpatial && composeGeoSearch({ pool, projection: geoSpatial, clock: defaults.clock });
    const creditSearch = searchConfig === undefined ? undefined : createKernelCreditSearchSource(pool, config.routeKey);
    const rated =
      searchConfig === undefined
        ? undefined
        : createRatedSubjectSource(pool, config.routeKey, creditSearch, searchNativePorts);
    const search =
      openSearch === undefined || searchConfig === undefined || rated === undefined
        ? undefined
        : createInstalledSearchService({
            ...(geographicSearch ? { geo: () => geographicSearch } : {}),
            disclosure: defaults.searchDisclosure(openSearch),
            pool,
            client: openSearch,
            prefix: searchConfig.prefix,
            source: rated.source,
            ratings: rated.ratings,
            realmSubjectsForReader: (reader) => createRealmSubjectSearchSource({ pool, reader }),
            cursors: config.tokens,
            clock: defaults.clock,
            facetAccess: defaults.facetAccess,
            library: defaults.libraryScope,
            publicFilters: () => {
              if (!publicFilters) throw new Error('Public Search Access composition is incomplete');
              return publicFilters;
            },
            async preparePublic(job) {
              return retainPublicFilterRepair(pool, await client, searchConfig.prefix, job);
            },
          });
    composeLibraryDomain({
      pool,
      routeKey: config.routeKey,
      clock: defaults.clock,
      ...(search === undefined ? {} : { search }),
    });
    const economyConfig =
      config.economyBookId === undefined || config.economyNode === undefined
        ? undefined
        : { bookId: config.economyBookId, node: config.economyNode };
    const inference = bindEconomyInference(pool, config);
    const economyMarketBinding =
      economyConfig === undefined || config.economyMarket === undefined
        ? undefined
        : { ...config.economyMarket, ...economyConfig };
    const economyAuction =
      process.env.NODE_ENV !== 'development' || economyConfig === undefined || config.economyAuction === undefined
        ? undefined
        : createNativeEconomyAuction(pool, { ...config.economyAuction, ...economyConfig }).port;
    const economyTestFunding = bindEconomyTestFunding(pool, config, process.env.NODE_ENV);
    const giveaways = bindGiveaways(pool, config, process.env.NODE_ENV);
    const assetShop = bindAssetShop(pool, config, process.env.NODE_ENV);
    const assetWorkspace =
      process.env.NODE_ENV === 'development' && config.workspaceNode
        ? createWorkspace(
            pool,
            config.workspaceNode,
            config.assetShop?.node === config.workspaceNode ? assetShop : undefined,
          )
        : undefined;
    const economyPrediction =
      process.env.NODE_ENV !== 'development' || economyConfig === undefined || config.economyPrediction === undefined
        ? undefined
        : createNativeEconomyPrediction(pool, { ...config.economyPrediction, ...economyConfig });
    const contributionTrialView = config.firstPostTrial
      ? (await import('./composition/incentive-first-post.ts'))
          .createFirstPostTrialComposition(config.firstPostTrial)
          .view(pool)
      : undefined;
    if (config.presenceRedisUrl && (!listener?.placement || listener.placement === 'entry'))
      presence = createLivePresenceStore(config.presenceRedisUrl, config.databaseUrl);
    const dependencies: KernelDependencies = {
      ...(presence ? { presence } : {}),
      workClient: kernelWorkClient,
      ...(geoSpatial ? { geoSpatial } : {}),
      ...(config.firstPostTrial === undefined ? {} : { achievementNode: config.firstPostTrial.credit.node }),
      ...(contributionTrialView === undefined ? {} : { contributionTrialView }),
      ...inference,
      ...(economyConfig === undefined
        ? {}
        : {
            economy: createNativeEconomyWallet(pool, economyConfig),
            economyInventory: createNativeEconomyInventory(pool, {
              ...economyConfig,
              ...(config.economyItemHomeId === undefined ? {} : { itemHomeId: config.economyItemHomeId }),
            }),
            economySpot: withCommittedSpotWake(
              createNativeEconomySpot(pool, economyConfig),
              economyConfig,
              await client,
            ),
          }),
      ...(economyMarketBinding === undefined
        ? {}
        : {
            economyMarket: createNativeEconomyMarket(pool, economyMarketBinding).port,
            economyMarketRepair: createNativeEconomyMarketRepair(pool, economyMarketBinding, enqueueMarketRepair),
          }),
      ...(config.inferenceProvider && { inferenceProvider: config.inferenceProvider }),
      ...(economyAuction === undefined ? {} : { economyAuction }),
      ...(economyTestFunding === undefined ? {} : { economyTestFunding }),
      ...(giveaways === undefined ? {} : { giveaways }),
      ...(assetShop === undefined ? {} : { assetShop }),
      ...(assetWorkspace === undefined ? {} : { assetWorkspace }),
      ...(economyPrediction === undefined ? {} : { economyPrediction }),
      rating: createNativeRatingCapabilities({ clock: defaults.clock }),
      moneyPolicy,
      pool,
      healthPool,
      admission,
      ingressBody: listener?.ingressBody ?? { permits: httpPermits, queue: ADMISSION_LIMITS.queue },
      routeKey: config.routeKey,
      subjectReading: defaults.subjectReading,
      tokens: defaults.tokens,
      ...(config.footprintSteamKey === undefined
        ? {}
        : { footprintSteamPlaytime: createSteamPlaytimeLookup(config.footprintSteamKey) }),
      receiptKeys: defaults.receiptKeys,
      writeRate: defaults.writeRate,
      rateAttribution: defaults.rateAttribution,
      clock: defaults.clock,
      access: defaults.access,
      onAccessReady(access, viewerActions) {
        shelfTitleAccess = access;
        composeLibraryDomain({
          pool,
          access,
          routeKey: config.routeKey,
          clock: defaults.clock,
          ...(search === undefined ? {} : { search }),
        });
        if (openSearch && searchConfig) {
          if (!rated) throw new Error('Discovery Subject source composition is incomplete');
          publicFilters = createDefaultPublicFilterRuntime({
            pool,
            routeKey: config.routeKey,
            access,
            search: openSearch,
            prefix: searchConfig.prefix,
            clock: defaults.clock,
            facetAccess: defaults.facetAccess,
            ...(bookRank?.subjectLiteralStep && { subjectLiteralStep: bookRank.subjectLiteralStep }),
            ...(searchConfig.subjectSubscriptionProtocol === 1 ? { subjectSubscriptionProtocol: 1 } : {}),
            ...(creditSearch === undefined ? {} : { creditSearch }),
          });
          const producers = createDiscoveryProducerEntry({
            pool,
            routeKey: config.routeKey,
            access,
            tokens: config.tokens,
            clock: defaults.clock,
            subjects: rated.source,
          });
          discovery = createDefaultDiscoverySearch(
            {
              disclosure: defaults.searchDisclosure(openSearch),
              realmEntryActions: viewerActions,
              bookCardPublications: config.bookCardPublications ?? readPublishedBookCards,
              ...(searchConfig.homeOrderedView && { homeOrderedView: true }),
              ...(bookRank && { readBookRankWindow: bookRank.readBookRankWindow }),
              ...(config.bookRank && { signedBookRank: true }),
              ...(config.observeDiscoveryServing ? { observeServing: config.observeDiscoveryServing } : {}),
              pool,
              routeKey: config.routeKey,
              access,
              search: openSearch,
              prefix: searchConfig.prefix,
              keys: config.tokens,
              deadlineNow: defaults.deadlineNow,
              clock: defaults.clock,
              facetAccess: defaults.facetAccess,
            },
            producers,
          );
        }
      },
      content: {
        ...config.content,
        shelfTitleInputs:
          config.content.shelfTitleInputs ??
          composeNativeContentShelfTitleInputs(pool, config.routeKey, () => {
            if (!shelfTitleAccess) throw new Error('Server shelf-title Access composition is incomplete');
            return shelfTitleAccess;
          }),
        workflows: operationWorkflows,
      },
      ratePeer: (request) => peers.get(request),
      ...(search === undefined
        ? {}
        : {
            discovery: (principal, request, context) => {
              if (!discovery) throw new Error('Discovery Access composition is incomplete');
              return discovery.search(principal, request, context);
            },
            discoveryKinds: (principal, request, deadline) => {
              if (!discovery) throw new Error('Discovery Access composition is incomplete');
              return discovery.kinds(principal, request, deadline);
            },
            feedDiscovery: (principal, request, context) => {
              if (!discovery) throw new Error('Discovery Access composition is incomplete');
              return discovery.feed(principal, request, context);
            },
            search,
          }),
      ...(paymentMethods === undefined
        ? {}
        : {
            buyerPaymentMethods: {
              provider: createStripePort({
                ...paymentMethods.stripe,
                clock: defaults.clock,
                enableTestPaymentProfiles: true,
              }),
              providerNamespace: paymentMethods.stripe.accountNamespace,
              publishableKey: paymentMethods.publishableKey,
            },
          }),
      ...(commerce === null
        ? {}
        : {
            commerce: {
              stripe: createStripePort({ ...commerce.stripe, clock: defaults.clock }),
              successUrl: commerce.successUrl,
              cancelUrl: commerce.cancelUrl,
              webhookSecrets: commerce.webhookSecrets,
              work: {
                async enqueueStripeEvent(ref) {
                  await createCommerceWork(await client).enqueueStripeEvent(ref);
                },
              },
            },
          }),
    };
    if (listener?.placement) {
      const { createSubjectListener } = await import('./http/subject-kernel.ts');
      app = await createSubjectListener(dependencies, listener.placement, listener.declarations ?? []);
    } else {
      const { createKernel } = await import('./http/kernel.ts');
      app = createKernel(dependencies);
    }
  }
  const forward = listener?.placement === 'entry' ? subjectDispatch(listener) : undefined;
  async function handle(request: Request, address?: string) {
    let finish!: () => void;
    const active = new Promise<void>((resolve) => (finish = resolve));
    activeRequests.add(active);
    try {
      await boot;
      if (!app) throw new Error('Kernel server is not ready');
      const remote = forward?.(request, address);
      if (remote) return await remote;
      if (address) peers.set(request, address);
      const current = app;
      return await (observeHttp ? observeHttp(request, () => current.fetch(request)) : current.fetch(request));
    } finally {
      activeRequests.delete(active);
      finish();
    }
  }
  // Bind first so a rejected listener leaves no database connections or background work.
  const internal = listener?.placement === 'search' || listener?.placement === 'create';
  const server = internal
    ? undefined
    : Bun.serve({
        hostname: config.hostname,
        port: listener?.port ?? config.port,
        reusePort: listener !== undefined,
        maxRequestBodySize: MAX_HTTP_BODY_LIMIT(),
        fetch: (request, transport) => {
          if (
            config.inferenceProvider &&
            request.method === 'POST' &&
            new URL(request.url).pathname === '/v1/inference/run'
          )
            transport.timeout(request, 40);
          if (presence && request.method === 'POST' && new URL(request.url).pathname === '/v1/presence/stream')
            transport.timeout(request, 25);
          return handle(request, transport.requestIP(request)?.address);
        },
      });
  const boot = initialize();
  if (internal) receiveSubjects(listener.ports!, handle);
  let stopping: Promise<void> | undefined;
  const running: RunningServer = {
    url: server?.url ?? new URL('http://127.0.0.1:' + listener!.port),
    load() {
      const ordinary = admission.running;
      const search = admission.search?.running;
      return {
        requests: activeRequests.size,
        normal: ordinary.normal + (search?.normal ?? 0),
        bearer: ordinary.bearer + (search?.bearer ?? 0),
        waiting: admission.waiting + (admission.search?.waiting ?? 0),
        waitingNormal: admission.waitingNormal + (admission.search?.waitingNormal ?? 0),
        searchNormal: search?.normal ?? 0,
        searchWaiting: admission.search?.waiting ?? 0,
        dataNonIdle: pool.totalCount - pool.idleCount,
        dataWaiting: pool.waitingCount,
      };
    },
    pool: Object.freeze({
      get totalCount() {
        return pool.totalCount;
      },
      get idleCount() {
        return pool.idleCount;
      },
      get max() {
        return pool.options.max;
      },
      get idleTimeoutMillis() {
        return pool.options.idleTimeoutMillis ?? 30_000;
      },
    }),
    stop() {
      return (stopping ??= (async () => {
        try {
          // Stop accepting requests but let active handlers finish before their
          // database clients are closed below.
          presence?.close();
          await server?.stop(false);
          await Promise.all([...activeRequests]);
        } finally {
          if (listener) for (const port of listenerPorts(listener)) port.close();
          try {
            await boot.catch(() => {});
            try {
              await discovery?.close();
            } finally {
              try {
                await publicFilters?.close();
              } finally {
                if (workClient) await (await workClient).close();
              }
            }
          } finally {
            await Promise.all([pool.end(), healthPool.end()]);
          }
        }
      })());
    },
  };
  const pending = boot.then(
    () => running,
    async (error: unknown) => {
      await running.stop().catch(() => {});
      throw error;
    },
  );
  return Object.assign(pending, running);
}

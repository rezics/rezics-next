import { composeRatingDependencies } from './composition/rating.ts';
import { createNativeRatingCapabilities } from './rating/module.ts';
import { readCommerceMoneyPolicy, type CommerceMoneyPolicy } from './commerce/money.ts';
import { isEconomyBookId } from './economy/contract.ts';
import { enqueueMarketRepair } from './economy/storage/market-repair.ts';
import { createNativeEconomyWallet } from './composition/economy.ts';
import { createNativeEconomySpot } from './composition/economy-spot.ts';
import { withCommittedSpotWake } from './composition/economy-spot-wake.ts';
import { createNativeEconomyMarket, readEconomyMarketConfig } from './composition/economy-market.ts';
import { createNativeEconomyMarketRepair } from './composition/economy-market-repair.ts';
import { createNativeEconomyTestFunding, readEconomyTestFundingConfig } from './composition/economy-test-funding.ts';
import { createNativeEconomyPrediction, readEconomyPredictionConfig } from './composition/economy-prediction.ts';
import { readFirstPostTrialConfig, type FirstPostTrialConfig } from './incentive/trial-config.ts';
import type { WriteRateLimiter } from './access/write-rate.ts';
import { createWriteRateStage, type WriteRateStageOptions } from './access/write-rate-stage.ts';
import { createPool, KERNEL_POOL_MAX, readPoolAcquireTimeoutMillis } from './database/pool.ts';
import type { Pool } from 'pg';
import { createKernel } from './http/kernel.ts';
import { createSteamPlaytimeLookup } from './footprint/steam.ts';
import { startKernelTelemetry } from './telemetry.ts';
import type { KeyRing } from './tokens/seal.ts';
import { ConfigError, readCommerceConfig, type CommerceConfig } from './commerce/config.ts';
import { createStripePort } from './commerce/stripe.ts';
import { createCommerceWork } from './commerce/enqueue.ts';
import { createWorkClient } from './work/client.ts';
import { readContentConfig } from './content/config.ts';
import type { ContentRuntime } from './content/runtime.ts';
import type { NativeAuthorErasureWorkflows } from './content/operation-contract.ts';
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

export { ConfigError } from './commerce/config.ts';
import { bundledRelease } from '@rezics/definitions/bundled';
import { setupPresentation } from './presentation/setup.ts';
import { createRatedSubjectSource } from './search/rated-source.ts';
import { createRealmRatingNativeSource } from './search/realm-rating-native.ts';
import { setupSemantic } from './semantic/setup.ts';
import { setupContent } from './content/setup.ts';
import { createRealmSubjectSearchSource } from './content/index.ts';
import { createOpenSearch } from './search/opensearch.ts';
import { createSearchService } from './search/service.ts';
import { readSearchConfig, type SearchConfig } from './search/work.ts';
import type { AuthenticationConfig } from './access/authenticate.ts';
import { createDefaultPublicFilterRuntime, type DefaultPublicFilterRuntime } from './search/public-runtime.ts';
import { createPublicPreparationStore } from './search/public-preparation-store.ts';
import {
  createDefaultDiscoverySearch,
  type DefaultDiscoverySearch,
  type DiscoveryServingObservation,
} from './search/default-discovery.ts';
import { createDiscoveryProducerEntry } from './composition/discovery.ts';
import { composeLibraryDomain } from './composition/library.ts';
import { MAX_HTTP_BODY_LIMIT } from './http/body.ts';
import { Admission, ADMISSION_LIMITS } from './http/admission.ts';
import { httpReplicaCapacity, superviseHttpReplicas } from './http/replicas.ts';
import { installNativeHistory } from './composition/history.ts';
import type { SearchNativePorts } from './search/composition.ts';
import type { KernelRuntimeDefaults } from './composition/runtime-defaults.ts';

export { createKernelCreditSearchSource, createKernelRuntimeDefaults };
export type { KernelRuntimeDefaults, KernelRuntimeOverrides } from './composition/runtime-defaults.ts';

export type ServerConfig = {
  moneyPolicy?: CommerceMoneyPolicy;
  databaseUrl: string;
  httpPermits?: number;
  httpPoolSize?: number;
  httpHealthPoolSize?: number;
  httpProcesses?: number;
  poolAcquireTimeoutMillis: number;
  normalQueueLimit?: number;
  /** Test override for verifying that the server pool survives its idle eviction interval. */
  poolIdleTimeoutMillis?: number;
  hostname: string;
  port: number;
  routeKey: Uint8Array;
  tokens: KeyRing;
  footprintSteamKey?: string;
  searchNativePorts?: SearchNativePorts;
  observeDiscoveryServing?(observation: DiscoveryServingObservation): void;
  receiptKeys?: KeyRing;
  commerce: CommerceConfig | null;
  economyBookId?: string;
  economyNode?: string;
  economyMarket?: NonNullable<ReturnType<typeof readEconomyMarketConfig>>;
  economyTestFunding?: NonNullable<ReturnType<typeof readEconomyTestFundingConfig>>;
  economyPrediction?: NonNullable<ReturnType<typeof readEconomyPredictionConfig>>;
  firstPostTrial?: FirstPostTrialConfig;
  content: ContentRuntime & { shelfTitleInputs?: ReturnType<typeof composeNativeContentShelfTitleInputs> };
  search?: SearchConfig;
  writeRate?: WriteRateLimiter;
  rateAttribution?: WriteRateStageOptions;
  auth?: AuthenticationConfig;
};

function readHttpLimit(value: string | number | undefined, name: string, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value === 'string' && !/^\d+$/.test(value)) throw new ConfigError(name);
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 1 || size > max) throw new ConfigError(name);
  return size;
}

export function readConfig(env: NodeJS.ProcessEnv): ServerConfig {
  const databaseUrl = required(env, 'DATABASE_URL');
  const poolAcquireTimeoutMillis = readPoolAcquireTimeoutMillis(env);
  const httpPermits = readHttpLimit(env.KERNEL_HTTP_PERMITS, 'KERNEL_HTTP_PERMITS', ADMISSION_LIMITS.permits, 128);
  const httpPoolSize = readHttpLimit(env.KERNEL_HTTP_POOL_SIZE, 'KERNEL_HTTP_POOL_SIZE', KERNEL_POOL_MAX, 100);
  const httpHealthPoolSize = readHttpLimit(
    env.KERNEL_HTTP_HEALTH_POOL_SIZE,
    'KERNEL_HTTP_HEALTH_POOL_SIZE',
    ADMISSION_LIMITS.reserved,
    ADMISSION_LIMITS.bearer,
  );
  const httpProcesses = readHttpLimit(env.KERNEL_HTTP_PROCESSES, 'KERNEL_HTTP_PROCESSES', 1, ADMISSION_LIMITS.bearer);
  httpReplicaCapacity(httpProcesses, 0, { pool: httpPoolSize, permits: httpPermits, health: httpHealthPoolSize });
  const routeKey = decodeKey(required(env, 'KERNEL_ROUTE_KEY'), 'KERNEL_ROUTE_KEY', 32);
  const defaults = createKernelRuntimeDefaults({ env });
  createWriteRateStage(defaults.writeRate, defaults.rateAttribution); // Validate trusted transport configuration at startup.

  const hostname = env.KERNEL_HOSTNAME ?? '127.0.0.1';
  const portValue = env.KERNEL_PORT ?? '4100';
  if (!/^\d+$/.test(portValue)) throw new ConfigError('KERNEL_PORT');
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('KERNEL_PORT');

  if (httpProcesses > 1 && (port === 0 || process.platform !== 'linux')) throw new ConfigError('KERNEL_HTTP_PROCESSES');

  const queueValue = env.KERNEL_NORMAL_QUEUE_LIMIT;
  let normalQueueLimit: number | undefined;
  if (queueValue !== undefined) {
    normalQueueLimit = Number(queueValue);
    if (!/^\d+$/.test(queueValue) || normalQueueLimit > ADMISSION_LIMITS.queue)
      throw new ConfigError('KERNEL_NORMAL_QUEUE_LIMIT');
  }
  const search = readSearchConfig(env);
  const commerce = readCommerceConfig(env);
  const footprintSteamKey = env.FOOTPRINT_STEAM_API_KEY;
  if (footprintSteamKey !== undefined && !/^[0-9a-fA-F]{32}$/.test(footprintSteamKey))
    throw new ConfigError('FOOTPRINT_STEAM_API_KEY');
  const economyBookId = env.KERNEL_ECONOMY_BOOK_ID;
  if (economyBookId !== undefined && !isEconomyBookId(economyBookId)) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  const economyNode = env.KERNEL_ECONOMY_NODE;
  if (economyNode !== undefined && (!economyNode.trim() || economyNode.length > 255))
    throw new ConfigError('KERNEL_ECONOMY_NODE');
  const economyMarket = readEconomyMarketConfig(env);
  const economyTestFunding = readEconomyTestFundingConfig(env);
  const economyPrediction = readEconomyPredictionConfig(env);
  const firstPostTrial = readFirstPostTrialConfig(env);
  const requiresEconomyOwner = economyMarket || economyTestFunding || economyPrediction;
  if (requiresEconomyOwner && economyBookId === undefined) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  if (requiresEconomyOwner && economyNode === undefined) throw new ConfigError('KERNEL_ECONOMY_NODE');
  if (economyPrediction && !economyBookId?.startsWith('test:')) throw new ConfigError('KERNEL_ECONOMY_BOOK_ID');
  return {
    databaseUrl,
    httpPermits,
    httpPoolSize,
    httpHealthPoolSize,
    httpProcesses,
    poolAcquireTimeoutMillis,
    ...(normalQueueLimit === undefined ? {} : { normalQueueLimit }),
    hostname,
    port,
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
    ...(economyMarket === undefined ? {} : { economyMarket }),
    ...(economyTestFunding === undefined ? {} : { economyTestFunding }),
    ...(economyPrediction === undefined ? {} : { economyPrediction }),
    ...(firstPostTrial === undefined ? {} : { firstPostTrial }),
    moneyPolicy: readCommerceMoneyPolicy(env),
    content: readContentConfig(env),
    ...(search === undefined ? {} : { search }),
  };
}

type RunningServer = {
  url: URL;
  pool: Readonly<{
    totalCount: number;
    idleCount: number;
    max: number;
    idleTimeoutMillis: number;
  }>;
  stop(): Promise<void>;
};

async function fillPool(pool: Pool): Promise<void> {
  const results = await Promise.allSettled(Array.from({ length: pool.options.max }, () => pool.connect()));
  for (const result of results) {
    if (result.status === 'fulfilled') result.value.release();
  }
  const failure = results.find((result) => result.status === 'rejected');
  if (failure?.status === 'rejected') throw failure.reason;
}

export function startServer(config: ServerConfig, replicaIndex = 0): Promise<RunningServer> & RunningServer {
  const httpPermits = readHttpLimit(config.httpPermits, 'KERNEL_HTTP_PERMITS', ADMISSION_LIMITS.permits, 128);
  const httpPoolSize = readHttpLimit(config.httpPoolSize, 'KERNEL_HTTP_POOL_SIZE', KERNEL_POOL_MAX, 100);
  const httpProcesses = config.httpProcesses ?? 1;
  const capacity = httpReplicaCapacity(httpProcesses, replicaIndex, {
    pool: httpPoolSize,
    permits: httpPermits,
    health: readHttpLimit(
      config.httpHealthPoolSize,
      'KERNEL_HTTP_HEALTH_POOL_SIZE',
      ADMISSION_LIMITS.reserved,
      ADMISSION_LIMITS.bearer,
    ),
    ...(config.normalQueueLimit === undefined ? {} : { normalQueue: config.normalQueueLimit }),
  });
  if (httpProcesses > 1 && (config.port === 0 || process.platform !== 'linux'))
    throw new ConfigError('KERNEL_HTTP_PROCESSES');
  composeRatingDependencies();
  installNativeHistory();
  let defaults: KernelRuntimeDefaults;
  const poolOptions = {
    connectionTimeoutMillis: config.poolAcquireTimeoutMillis,
    ...(config.poolIdleTimeoutMillis === undefined ? {} : { idleTimeoutMillis: config.poolIdleTimeoutMillis }),
  };
  const pool = createPool(config.databaseUrl, { ...poolOptions, max: capacity.pool, min: capacity.pool });
  const healthPool = createPool(config.databaseUrl, {
    ...poolOptions,
    max: capacity.admission.reserved,
    min: capacity.admission.reserved,
  });
  const receiptKeys = readReceiptKeyRing(process.env, config.receiptKeys ?? configuredReceiptKeys(pool));
  configureReceiptKeys(pool, receiptKeys);
  const peers = new WeakMap<Request, string>();
  const searchConfig = config.search;
  const commerce = config.commerce;
  const moneyPolicy = config.moneyPolicy ?? readCommerceMoneyPolicy(process.env);
  // One client for the process. The server enqueues no index work and runs no relay.
  const openSearch = searchConfig === undefined ? undefined : createOpenSearch(searchConfig.url);
  let app: ReturnType<typeof createKernel> | undefined;
  let publicFilters: DefaultPublicFilterRuntime | undefined;
  let discovery: DefaultDiscoverySearch | undefined;
  let workClient: ReturnType<typeof createWorkClient> | undefined;
  let contentWorkflows: Promise<NativeAuthorErasureWorkflows> | undefined;
  let shelfTitleAccess: Access | undefined;
  const workflows = (): Promise<NativeAuthorErasureWorkflows> =>
    (contentWorkflows ??= (async () => {
      // Keep Sharp and the worker implementation out of API startup. This
      // status/enqueue adapter is loaded only if an operation route uses it.
      const [{ createContentOperationClient }, client] = await Promise.all([import('./content/work.ts'), workClient!]);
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
    await setupSemantic(pool, bundledRelease);
    await setupContent(pool);
    await setupPresentation(pool);
    workClient = createWorkClient(config.databaseUrl, pool);
    // Observe startup rejection immediately; the webhook and stop still receive it.
    void workClient.catch(() => {});
    const client = workClient;
    await client;
    const creditSearch = searchConfig === undefined ? undefined : createKernelCreditSearchSource(pool, config.routeKey);
    const rated =
      searchConfig === undefined
        ? undefined
        : createRatedSubjectSource(pool, config.routeKey, creditSearch, searchNativePorts);
    const search =
      openSearch === undefined || searchConfig === undefined || rated === undefined
        ? undefined
        : createSearchService({
            disclosure: defaults.searchDisclosure(openSearch),
            pool,
            client: openSearch,
            prefix: searchConfig.prefix,
            source: rated.source,
            ratings: rated.ratings,
            realmRatings: createRealmRatingNativeSource({
              pool,
              search: openSearch,
              prefix: searchConfig.prefix,
              tokens: config.tokens,
              source: rated.source,
            }),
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
              await createPublicPreparationStore(pool, await client, searchConfig.prefix).retain(
                {
                  kind: 'repair',
                  key: JSON.stringify(job),
                  job,
                },
                Date.now() + 24 * 60 * 60 * 1000,
              );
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
    const economyMarketBinding =
      economyConfig === undefined || config.economyMarket === undefined
        ? undefined
        : { ...config.economyMarket, ...economyConfig };
    const economyTestFunding =
      process.env.NODE_ENV !== 'development' || economyConfig === undefined || config.economyTestFunding === undefined
        ? undefined
        : createNativeEconomyTestFunding(pool, { ...config.economyTestFunding, ...economyConfig }).port;
    const economyPrediction =
      process.env.NODE_ENV !== 'development' || economyConfig === undefined || config.economyPrediction === undefined
        ? undefined
        : createNativeEconomyPrediction(pool, { ...config.economyPrediction, ...economyConfig });
    const contributionTrialView = config.firstPostTrial
      ? (await import('./composition/incentive-first-post.ts'))
          .createFirstPostTrialComposition(config.firstPostTrial)
          .view(pool)
      : undefined;
    app = createKernel({
      ...(config.firstPostTrial === undefined ? {} : { achievementNode: config.firstPostTrial.credit.node }),
      ...(contributionTrialView === undefined ? {} : { contributionTrialView }),
      ...(economyConfig === undefined
        ? {}
        : {
            economy: createNativeEconomyWallet(pool, economyConfig),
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
      ...(economyTestFunding === undefined ? {} : { economyTestFunding }),
      ...(economyPrediction === undefined ? {} : { economyPrediction }),
      rating: createNativeRatingCapabilities({ clock: defaults.clock }),
      moneyPolicy,
      pool,
      healthPool,
      admission: new Admission(capacity.admission),
      httpProcesses,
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
              spaceEntryActions: viewerActions,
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
            feedDiscovery: (principal, request, context) => {
              if (!discovery) throw new Error('Discovery Access composition is incomplete');
              return discovery.feed(principal, request, context);
            },
            search,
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
    });
  }
  // Bind first so a rejected listener leaves no database connections or background work.
  const server = Bun.serve({
    hostname: config.hostname,
    port: config.port,
    reusePort: httpProcesses > 1,
    maxRequestBodySize: MAX_HTTP_BODY_LIMIT(),
    async fetch(request, transport) {
      let finish!: () => void;
      const active = new Promise<void>((resolve) => (finish = resolve));
      activeRequests.add(active);
      try {
        await boot;
        if (!app) throw new Error('Kernel server is not ready');
        const address = transport.requestIP(request)?.address;
        if (address) peers.set(request, address);
        return await app.fetch(request);
      } finally {
        activeRequests.delete(active);
        finish();
      }
    },
  });
  const boot = initialize();
  let stopping: Promise<void> | undefined;
  const running: RunningServer = {
    url: server.url,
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
          await server.stop(false);
          await Promise.all([...activeRequests]);
        } finally {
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

async function serveHttpProcess(config: ServerConfig, replica: number | undefined) {
  let stopTelemetry: Awaited<ReturnType<typeof startKernelTelemetry>>;
  let running: ReturnType<typeof startServer> | undefined;
  const stopped = Promise.withResolvers<void>();
  const stop = () => stopped.resolve();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  if (replica !== undefined) process.once('disconnect', stop);
  try {
    stopTelemetry = await startKernelTelemetry();
    running = startServer(config, replica);
    const server = await running;
    if (replica === undefined) console.info(server.url.href);
    else if (process.connected) process.send?.('ready');
    else stop();
    await stopped.promise;
  } finally {
    try {
      await running?.stop();
    } finally {
      await stopTelemetry?.();
      if (replica !== undefined && process.connected) process.disconnect?.();
      process.off('disconnect', stop);
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
    }
  }
}

if (import.meta.main) {
  try {
    const config = readConfig(process.env);
    const count = config.httpProcesses ?? 1;
    if (process.argv[2] === '--http-replica') {
      if (!process.send || count <= 1) throw new ConfigError('KERNEL_HTTP_PROCESSES');
      await serveHttpProcess(config, Number(process.argv[3]));
    } else if (count > 1) {
      await superviseHttpReplicas(count, import.meta.path);
    } else {
      await serveHttpProcess(config, undefined);
    }
  } catch (error) {
    if (error instanceof ConfigError) console.error(error.message);
    else console.error(error);
    process.exitCode = 1;
  }
}

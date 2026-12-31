import { createKnowledgeDiscoveryDelivery } from './knowledge-discovery-native.ts';
import { collectionPublicationScopeRuntimes } from './scope-runtime-registry.ts';
import { startServingPitRetirement } from './public-filter-custody.ts';
import { configuredBookRankLifetime, readBookRankReceiverKeys, readSearchConfig } from './config.ts';
import type { SubjectExecutor } from './subject-placement.ts';
import { createBookRankReceiver } from './book-rank-receiver.ts';
import { retireBookRankGrant } from './book-rank-grant-custody.ts';
import { createBookRankPublisher } from './book-rank-publication.ts';
import './recent-searches.ts';
import { trendingSearchStore } from './trending-searches.ts';
import { createDefaultPublicFilterRuntime } from './public-runtime.ts';
import { createPublicPreparation } from './public-preparation.ts';
import { createScopePreparation } from './scope-preparation.ts';
import { createScopePreparationStore, scopePreparationDeadline } from './scope-preparation-store.ts';
import { drainVisitorOrders } from './collection-visit-store.ts';
import { retireVisitorPit } from './collection-visit-pit.ts';
import { startCollectionTitleMaintenance } from './collection-title-maintenance.ts';
import { retainPublicFilterRepair } from './public-preparation-store.ts';
import { subjectListingSource } from '../library/listing-counts.ts';
import { readMembershipRouteKey } from '../access/membership-work-config.ts';
import { startPageService, retireWorkSchedule, type WorkModule } from '../work/registry.ts';
import { searchHandoff } from './native-handoff.ts';
import { registerPersonalMaintenance } from './personal-maintenance.ts';
import { createOpenSearch } from './opensearch.ts';
import type { Access, AccessFactory } from '../request/access.ts';
import type { KernelClock } from '../clock.ts';
import type { KeyRing } from '../tokens/seal.ts';
import type { Pool } from 'pg';
import type { DiscoveryProducerEntry } from './index.ts';
import { REVIEW_DISCOVERY_CHANGED } from '../content/review-discovery-events.ts';
import { admitReviewDiscoveryReceiving } from './review-discovery-receiving.ts';
import { startSearchIndexing } from './runner.ts';
import { createRatedSubjectSource } from './rated-source.ts';
import { registerSearchErasure } from './erasure.ts';
import type { SubjectSource } from './source.ts';
import type { CreditSearchSource } from './credit-search.ts';
import type { FacetAccessObservationPort } from './facet-access-port.ts';
import type { SearchLibraryScopePort } from './library-scope-port.ts';
import { bindSearchNativeCapabilities } from './composition.ts';
import type { SearchNativePorts } from './native-ports.ts';

type SearchDiscoveryComposer = (input: {
  pool: Pool;
  routeKey: Uint8Array;
  access: Access;
  tokens: KeyRing;
  clock: KernelClock;
  subjects: SubjectSource;
}) => DiscoveryProducerEntry;

export type SearchRuntimeDefaults = {
  tokens: KeyRing;
  receiptKeys: KeyRing;
  clock: KernelClock;
  deadlineNow: () => number;
  access: AccessFactory;
  facetAccess: FacetAccessObservationPort;
  libraryScope: SearchLibraryScopePort;
};
export type SearchRuntimeDefaultsComposer = (input: {
  env: NodeJS.ProcessEnv;
  clock: KernelClock;
  searchNativePorts: SearchNativePorts;
}) => SearchRuntimeDefaults;
export type SearchNativeAccessInput = {
  pool: Pool;
  defaults: Pick<SearchRuntimeDefaults, 'tokens' | 'receiptKeys' | 'clock' | 'deadlineNow' | 'access'>;
};
export type SearchNativeAccessComposer = (input: SearchNativeAccessInput) => Access | Promise<Access>;
type CreditSearchSourceComposer = (pool: Pool, routeKey: Uint8Array) => CreditSearchSource;
type SearchNativePortsComposer = () => SearchNativePorts | Promise<SearchNativePorts>;

export function createSearchWorkModule(
  composeDiscovery: SearchDiscoveryComposer,
  composeRuntimeDefaults: SearchRuntimeDefaultsComposer,
  composeCreditSearch: CreditSearchSourceComposer | undefined,
  composeNativePorts: SearchNativePortsComposer,
  composeNativeAccess: SearchNativeAccessComposer,
  subjectExecutor?: (search: { url: string; prefix: string }) => SubjectExecutor,
): WorkModule {
  return {
    name: 'search',
    async register(context) {
      const config = readSearchConfig(context.env);
      const preparedSearch =
        config === undefined ? undefined : { config, routeKey: readMembershipRouteKey(context.env) };
      const nativePorts = await composeNativePorts();
      bindSearchNativeCapabilities(nativePorts);
      if (!context.addNativeEffects) throw new Error('Search requires native effect admission');
      await retireWorkSchedule(context, {
        scheduleName: 'search.recentRetention.hourly',
        workflowName: 'search.recentRetention',
        schedule: '0 * * * *',
        queueName: 'maintenance',
      });
      const knowledge = createKnowledgeDiscoveryDelivery({
        pool: context.pool,
        source: () =>
          nativePorts.createKnowledgeDiscoverySource({
            pool: context.pool,
            access: context.getAuthorization().access,
          }),
        deadlineNow: () => Date.now(),
      });
      context.addNativeEffects([searchHandoff(knowledge.effect)]);
      context.addService(() =>
        startPageService(
          context.pool,
          { consumer: knowledge.effect.name, activeMs: 10, idleMs: 500 },
          knowledge.advance,
        ),
      );
      registerPersonalMaintenance(context);
      const trends = trendingSearchStore(context.pool, context.clock);
      context.addService(() => {
        let stopped = false;
        let running: Promise<unknown> | undefined;
        const timer = setInterval(() => {
          if (stopped || running) return;
          running = trends
            .expire()
            .catch(() => {
              /* retry next bounded tick */
            })
            .finally(() => {
              running = undefined;
            });
        }, 60_000);
        return {
          async stop() {
            stopped = true;
            clearInterval(timer);
            await running;
          },
        };
      });
      const search = config && createOpenSearch(config.url);
      const rankKeys = config?.provisionBookRank && readBookRankReceiverKeys(context.env);
      const rankReceiver = search && rankKeys && createBookRankReceiver(search, rankKeys);
      const bindErasureAccess = registerSearchErasure(
        context,
        config && rankReceiver
          ? {
              ...config,
              retireBookRankAtAcknowledgement: (turn) =>
                retireBookRankGrant(context.pool, rankReceiver, turn, { erasurePrefix: config.prefix }),
            }
          : config,
        composeCreditSearch,
        nativePorts,
      );
      if (!preparedSearch || !search) return;
      const { config: searchConfig, routeKey } = preparedSearch;
      const rankLifetime = configuredBookRankLifetime(context.env, searchConfig);
      const bookRankPublisher =
        !context.drainOriginals && rankReceiver && rankLifetime
          ? createBookRankPublisher({
              pool: context.pool,
              search,
              receiver: rankReceiver,
              prefix: searchConfig.prefix,
              lifetime: rankLifetime,
              async repair(job, deadline) {
                await retainPublicFilterRepair(context.pool, searchConfig.prefix, job, deadline);
              },
            })
          : undefined;
      const creditSearch = composeCreditSearch?.(context.pool, routeKey);
      if (!context.drainOriginals)
        context.addService(() => startCollectionTitleMaintenance(context.pool, search, searchConfig.prefix));
      context.addService(() =>
        startServingPitRetirement(context.pool, search, searchConfig.prefix, (deadline) =>
          retireVisitorPit(context.pool, search, searchConfig.prefix, deadline),
        ),
      );
      const source = createRatedSubjectSource(context.pool, routeKey, creditSearch, nativePorts).source;
      collectionPublicationScopeRuntimes.set(context.pool, {
        pool: context.pool,
        client: search,
        prefix: searchConfig.prefix,
        source,
        clock: context.clock,
      });
      const listing = subjectListingSource(context.pool);
      context.addNativeEffects([
        searchHandoff({
          name: 'search_review_discovery_receiving',
          types: [REVIEW_DISCOVERY_CHANGED],
          delivery: 'native',
          async admit(client, event) {
            await admitReviewDiscoveryReceiving(client, searchConfig.prefix, event.data);
          },
        }),
      ]);
      const scopeStore = createScopePreparationStore(context.pool, searchConfig.prefix);
      const startPreparation = async () => {
        const defaults = composeRuntimeDefaults({
          env: { ...context.env },
          clock: context.clock,
          searchNativePorts: nativePorts,
        });
        const published = collectionPublicationScopeRuntimes.get(context.pool);
        if (published)
          collectionPublicationScopeRuntimes.set(context.pool, { ...published, library: defaults.libraryScope });
        const access = await composeNativeAccess({ pool: context.pool, defaults });
        bindErasureAccess(access);
        const discoveryProducers = composeDiscovery({
          pool: context.pool,
          routeKey,
          access,
          tokens: defaults.tokens,
          clock: context.clock,
          subjects: source,
        });
        const scope = createScopePreparation({
          search,
          pool: context.pool,
          prefix: searchConfig.prefix,
          routeKey,
          access,
          clock: context.clock,
        });
        const runtime = createDefaultPublicFilterRuntime({
          discoveryProducers,
          pool: context.pool,
          routeKey,
          access,
          search,
          prefix: searchConfig.prefix,
          clock: context.clock,
          facetAccess: defaults.facetAccess,
          ...(bookRankPublisher && { bookRankPublisher }),
          ...(rankReceiver && rankLifetime && { subjectLiteralStep: rankReceiver.subjectLiteralStep }),
          ...(searchConfig.catalogueProperties && { catalogueProperties: searchConfig.catalogueProperties }),
          ...(searchConfig.subjectSubscriptionProtocol === 1 ? { subjectSubscriptionProtocol: 1 } : {}),
          ...(searchConfig.subjectAckProtocol === undefined
            ? {}
            : { subjectAckProtocol: searchConfig.subjectAckProtocol }),
          ...(creditSearch === undefined ? {} : { creditSearch }),
        });
        const preparation = createPublicPreparation({
          ...(searchConfig.catalogueProperties && { maintainCatalogue: true }),
          pool: context.pool,
          search,
          source,
          listing,
          runtime,
          prefix: searchConfig.prefix,
          ...(searchConfig.primaryShards !== undefined && { primaryShards: searchConfig.primaryShards }),
        });
        let publicPages: ReturnType<typeof startPageService> | undefined;
        let scopeTick: Promise<void> | undefined;
        let scopeStopped = false;
        const scopePages = context.drainOriginals
          ? undefined
          : startPageService(
              context.pool,
              { consumer: 'search_scope_preparation', activeMs: 5, idleMs: 1000 },
              async () => {
                const deadline = scopePreparationDeadline();
                const due = await scopeStore.due(deadline);
                if (!due) return false;
                let revision: string | null = due.revision;
                for (let page = 0; page < 16 && revision && !scopeStopped && Date.now() < deadline; page++)
                  revision = await scope.run(due.scope_id, revision, context.env, deadline);
                return true;
              },
            );
        const scopeTimer = context.drainOriginals
          ? undefined
          : setInterval(() => {
              if (scopeStopped || scopeTick) return;
              scopeTick = scopeStore
                .cleanup()
                .finally(() => drainVisitorOrders(context.pool))
                .catch(() => {
                  /* the next bounded discovery retries */
                })
                .finally(() => {
                  scopeTick = undefined;
                });
            }, 1000);
        const halt = async () => {
          scopeStopped = true;
          if (scopeTimer) clearInterval(scopeTimer);
          await Promise.all([scopeTick, scopePages?.stop(), publicPages?.stop(), bookRankPublisher?.pause()]);
        };
        let runner: Awaited<ReturnType<typeof startSearchIndexing>> | undefined;
        try {
          bookRankPublisher?.resume();
          if (!context.drainOriginals) {
            publicPages = startPageService(
              context.pool,
              { consumer: 'search_public_preparation', activeMs: 5, idleMs: 250 },
              () => preparation.run(),
            );
            runner = await startSearchIndexing({
              pool: context.pool,
              search,
              source,
              listing,
              prefix: searchConfig.prefix,
              ...(searchConfig.primaryShards !== undefined && { primaryShards: searchConfig.primaryShards }),
              discovery: {
                routeKey,
                producers: discoveryProducers,
                ...(searchConfig.homeOrderedView && {
                  publishHomeView: (target, turn) => runtime.publishDefaultHomeView(target, turn),
                }),
                ...(searchConfig.provisionBookRank && { provisionBookRank: true }),
              },
              publicPreparation: preparation,
              maxSubjectTransportHomes: 'concurrency',
              ...(subjectExecutor && { subjectExecutor: subjectExecutor(searchConfig) }),
              ...(searchConfig.discoveryShardCheckpoint && { discoveryShardCheckpoint: true }),
            });
          }
        } catch (error) {
          await halt();
          try {
            await preparation.stop();
          } finally {
            await runtime.close();
          }
          throw error;
        }
        return {
          ...(runner && {
            async pause() {
              await Promise.all([bookRankPublisher?.pause(), runner.pause()]);
            },
            resume() {
              if (scopeStopped) return;
              runner.resume();
              bookRankPublisher?.resume();
            },
            refresh: runner.refresh,
          }),
          async stopAdmission() {
            await Promise.all([halt(), runner?.stopPolling()]);
          },
          async stop() {
            await halt();
            try {
              await runner?.stop();
            } finally {
              try {
                await preparation.stop();
              } finally {
                await runtime.close();
              }
            }
          },
        };
      };
      context.addService(startPreparation);
    },
  };
}

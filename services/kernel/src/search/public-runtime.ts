import { withBookProjectionDelivery } from '../semantic/book-projection-delivery.ts';
import { DEFAULT_CATALOGUE_PROPERTIES, publishedCatalogueProperties } from './catalogue-properties.ts';
import { prepareScopedSuggestionWindow, prepareTerminalSuggestionWindow } from './terminal-suggestion-window.ts';
import { prepareTerminalSubjectWindow } from './terminal-subject-window.ts';
import { takeCatalogueOpening, type CatalogueOpening } from './catalogue-opening.ts';
import { prepareTerminalDiscoveryWindow } from './terminal-discovery-window.ts';
import type { AssetFacetProperty } from './asset-facet.ts';
import { retainAssetFacetValues, retainPublicClose } from './public-preparation-store.ts';
import {
  bookRelevanceBound,
  confirmBookRelevance,
  offerBookRelevance,
  withinBookRelevance,
  type PostingBound,
} from './book-relevance-bound.ts';
import { bookPageRelease } from './book-page-publication.ts';
import { AsyncLocalStorage } from 'node:async_hooks';
import { isDeepStrictEqual } from 'node:util';
import {
  forwardPublicFilterCoveragePage,
  handHomeCustodyToPublisher,
  openPublicFilterCoveragePage,
  type TitleWorkCandidates,
} from './public-filter-coverage-page.ts';
import { homeViewNeedsPublication, publishHomeView } from './home-ordered-view.ts';
import type { RetainedSearchContinuation } from './cursor.ts';
import type { SubjectPageSettlement } from './subject-page-progress.ts';
import type { SearchHit, SubjectHit } from './query.ts';
import { advanceSearchRecovery } from './page-recovery.ts';
import { collectRetainedUsefulPage, type RetainedUsefulPage } from './useful-page.ts';
import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import type { DiscoveryRegistry, DiscoveryConsumerCaptureInput, DiscoveryEngineHit } from './discovery.ts';
import type { DiscoveryProducerEntry } from './discovery-api.ts';
import { discoveryKindDirectory } from './discovery-registry.ts';
import {
  readBookDiscoveryScope,
  readDiscoveryScope,
  resolveDiscoveryOwnerAdapters,
} from './discovery-owner-registry.ts';
import { discoveryAliasMatches } from './generations.ts';
import { discoveryCapabilityMatches } from './discovery-capability.ts';
import { nativeDiscoveryRegistry, type DiscoveryTarget } from './account-discovery.ts';
import { discoveryIndexName, discoveryPhysicalTargetMatches } from './indices.ts';
import type { GenerationPublicationJob, SearchGenerationPublication } from './generation-publication.ts';
import type { Access } from '../request/access.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import type { KernelClock } from '../clock.ts';
import { retainNativePublicFilterMeaning } from './public-filter-meaning.ts';
import { closeFencedBookLease, createPublicFilterCustody } from './public-filter-custody.ts';
import { createRatedSubjectSource } from './rated-source.ts';
import { subjectListingSource } from '../library/listing-counts.ts';
import { subjectConsumer } from './consumer-name.ts';
import type { PublicFilterConsumer, PublicFilterProjectionMeaning } from '../semantic/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { createPublicSuggestionOperations, type PublicSuggestionOperations } from './public-suggestion.ts';
import { createPublicFilterConsumerOperations, finishPublicFilterPit } from './public-filter-consumer.ts';
import type { SubjectLiteralStep } from './subject-literal-step.ts';
import { retireExpiredSubjectInput } from './subject-literal-expiry.ts';
import type {
  BookViewSettlement,
  PublicFilterConsumerCapture,
  PublicFilterConsumerCaptureInput,
  PublicFilterConsumerContext,
  PublicFilterConsumerJob,
  PublicFilterConsumerOperations,
  PublicFilterConsumerRefill,
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
  PublicSuggestionCaptureInput,
} from './public-filter-consumer-contract.ts';
import { subjectGenerations, subjectIndexName, readSubjectIndexUuid } from './indices.ts';
import { OpenSearchError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';
import type { CreditSearchSource } from './credit-search.ts';
import type { BookFacetProperty, FacetDiscoveryProvider } from './facet-discovery-native.ts';
import { createFacetNativeOperations } from './facet-discovery-operations.ts';
import { facetConsumerAdapter } from './facet-discovery-runtime.ts';
import type { FacetAccessObservationPort } from './facet-access-port.ts';
import { createScopedFacetApplication } from './scoped-facet-application.ts';
import { createQueryPrivacyConsumer, type QueryPrivacyConsumer } from './query-privacy-consumer.ts';
import { searchSourcePublicationApplication } from './source-publication-application.ts';
import {
  defaultHomeDiscoveryPlan,
  bookFilterPopulationPlan,
  discoveryCandidateRegistration,
  readDiscoveryCandidateCoverage,
  type BookCandidateCoverage,
  type DiscoveryCandidateRegistration,
} from './discovery-candidate-coverage.ts';
import { assetPopulationPlan } from './asset-population.ts';
import { compileDiscoveryCapture } from './discovery-filter.ts';
import { checkDiscoveryShardCheckpoint, observeDiscoveryShardCheckpoint } from './discovery-shard-custody.ts';
import { publishBookViewAtCheckpoint } from './discovery-replacement.ts';
import type { BookRankPublisher } from './book-rank-publication.ts';
import { SECOND_SCOPE_PUBLIC_METADATA_KINDS } from './discovery-readiness.ts';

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
  subjectLiteralStep?: SubjectLiteralStep;
}>;
export type BoundPublicRequest = Readonly<{
  operations: PublicFilterConsumerOperations;
  capture: PublicFilterConsumerCapture;
}>;
export type DiscoveryPopulation = 'home' | 'mixed-home' | 'book-filters' | 'asset-numbers';
type DiscoveryOpenMode = 'shared' | 'enrollment' | 'book-view';
type BookDiscoverySelection = NonNullable<Awaited<ReturnType<typeof readBookDiscoveryScope>>>;
type BookViewPublication =
  | { status: 'published' | 'waiting' | 'superseded' }
  | { status: 'repair'; job: PublicFilterConsumerJob };
export type DefaultPublicFilterRuntime = Readonly<{
  /** Pins the active mixed physical allocation; retained roots must still address that allocation. */
  openDiscovery(
    registry: DiscoveryRegistry,
    scope: DiscoveryTarget,
    digest: string,
    context: PublicFilterConsumerContext,
    queried?: PublicFilterQueriedObservation,
    mode?: DiscoveryOpenMode,
    bookSelection?: BookDiscoverySelection,
  ): Promise<PublicDiscoveryConsumerOperations>;
  prepareDefaultHome(
    target: DiscoveryTarget,
    context: PublicFilterConsumerContext,
    population?: DiscoveryPopulation,
  ): Promise<PublicFilterConsumerJob | undefined>;
  publishDefaultHomeView(target: DiscoveryTarget, context: PublicFilterConsumerContext): Promise<void>;
  resolveDefaultHomeCandidateRegistration(
    target: DiscoveryTarget,
    registry: DiscoveryRegistry,
    context: PublicFilterConsumerContext,
  ): Promise<DiscoveryCandidateRegistration | undefined>;
  /** Observe the named Book receipt and physical checkpoint. Publication must revalidate under its own custody. */
  readBookCandidateCoverage(
    target: DiscoveryTarget,
    context: PublicFilterConsumerContext,
  ): Promise<BookCandidateCoverage>;
  publishBookView(
    target: DiscoveryTarget,
    context: PublicFilterConsumerContext,
    settlement?: BookViewSettlement,
  ): Promise<BookViewPublication>;
  publication: SearchGenerationPublication;
  enrollPublication(
    job: GenerationPublicationJob,
    context: PublicFilterConsumerContext,
    active: () => boolean,
  ): Promise<
    | { status: 'progress' | 'reconciled'; sourceAdvanced?: boolean }
    | Pick<PublicFilterConsumerUnavailable, 'status' | 'reason'>
  >;
  preparePublication(
    generation: number,
    context: PublicFilterConsumerContext,
  ): ReturnType<SearchGenerationPublication['prepare']>;
  readScopedSuggestion?(
    plan: PublicSuggestionCaptureInput,
    context: PublicFilterConsumerContext,
    receive: (hits: readonly SearchHit[], exhausted: boolean) => Promise<number>,
  ): Promise<Readonly<{ hits: readonly SearchHit[]; finish(): Promise<boolean> }> | undefined>;
  readTerminalSuggestion?(
    plan: PublicSuggestionCaptureInput,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ hits: readonly SubjectHit[]; finish(): Promise<boolean> }> | undefined>;
  readTerminalSubject?(
    plan: PublicFilterConsumerCaptureInput,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ hits: readonly SearchHit[]; incarnation: string; finish(): Promise<boolean> }> | undefined>;
  bindRequest(
    request:
      | Readonly<{ plan: PublicFilterConsumerCaptureInput; snapshot: 'pit' | 'prepared' | 'bounded-relevance' }>
      | Readonly<{ plan: PublicSuggestionCaptureInput & { pageSize: number }; snapshot: 'pit' }>,
    context: PublicFilterConsumerContext,
    acceptedRelease?: string,
    bookPage?: object,
  ): Promise<BoundPublicRequest>;
  /** Reopen a factory for retained producer state without recapturing or resetting its allowance. */
  resumeRequest(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    acceptedRelease?: string,
    bookPage?: object,
  ): Promise<PublicFilterConsumerOperations>;
  bindSuggestion(
    request: PublicSuggestionCaptureInput,
    context: PublicFilterConsumerContext,
  ): Promise<Readonly<{ operations: PublicSuggestionOperations; capture: PublicFilterConsumerCapture }>>;
  retireExpiredInput(
    job: PublicFilterConsumerJob,
    context: PublicFilterConsumerContext,
  ): Promise<'done' | 'wait' | 'drain'>;
  repair(
    job: PublicFilterConsumerJob,
    context: PublicFilterConsumerContext,
    valueFacet?: BookFacetProperty | AssetFacetProperty,
  ): Promise<
    | Awaited<ReturnType<PublicFilterConsumerOperations['repairStep']>>
    | { status: 'retired' }
    | { status: 'replaced'; job: PublicFilterConsumerJob }
  >;
  readTerminalDiscovery?(
    plan: DiscoveryConsumerCaptureInput,
    registry: DiscoveryRegistry,
    scope: DiscoveryTarget,
    meaning: PublicFilterProjectionMeaning,
    context: PublicFilterConsumerContext,
    pinnedBootstrap?: string,
  ): Promise<
    | {
        hits: readonly DiscoveryEngineHit[];
        directory: string;
        physicalTarget: string;
        incarnation: string;
        generation: number;
        finish(): Promise<boolean>;
      }
    | undefined
  >;
  releaseExhausted(
    operations: PublicFilterConsumerOperations,
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    dispose: () => Promise<void>,
  ): Promise<void>;
  closeRetainedObservation(
    queried: PublicFilterQueriedObservation,
    context: PublicFilterConsumerContext,
    book?: true,
  ): Promise<void>;
  /** Typed currentness and aggregate proofs over retained capture/query/repair. */
  privacy(operations: PublicFilterConsumerOperations): QueryPrivacyConsumer;
  /** Trusted native facet composition; omitted generation or meaning stays closed. */
  facetProvider(
    context?: PublicFilterConsumerContext,
    prepare?: (job: PublicFilterConsumerJob) => Promise<void>,
  ): Promise<FacetDiscoveryProvider | undefined>;
  close(context?: PublicFilterConsumerContext): Promise<void>;
}>;

function notReady(): never {
  throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}
function checkDeadline(context: PublicFilterConsumerContext): number {
  const remaining = context.deadline - Date.now();
  if (!Number.isSafeInteger(context.deadline) || remaining <= 0) throw new ProblemError('deadline_exceeded');
  return remaining;
}

// Only the native capture that proved this posting may start a ranked page under its bound.
const rankedOpenings = new WeakMap<PublicFilterConsumerCapture, number>();

export function searchBeforeDeadline(search: OpenSearch, context: PublicFilterConsumerContext): OpenSearch {
  return {
    ...search,
    async request<T>(
      method: Parameters<OpenSearch['request']>[0],
      path: string,
      body?: unknown,
      options?: SearchRequestOptions,
    ) {
      const remaining = checkDeadline(context);
      const response = await search.request<T>(method, path, body, {
        ...options,
        timeoutMs: Math.min(options?.timeoutMs ?? Infinity, remaining),
      });
      checkDeadline(context);
      return response;
    },
  };
}

/** Trusted default composition. Neither Source nor Actor nor physical identity is injectable. */
export function createDefaultPublicFilterRuntime(config: DefaultPublicFilterRuntimeConfig): DefaultPublicFilterRuntime {
  const scopedFacets = createScopedFacetApplication({
    ...(config.facetAccess === undefined ? {} : { access: config.facetAccess }),
  }).source;
  const sourcePublication = searchSourcePublicationApplication();
  type ActiveRelease = NonNullable<Awaited<ReturnType<typeof sourcePublication.activeRelease>>>;
  function requestMeaning(context: PublicFilterConsumerContext): Promise<ActiveRelease | null>;
  function requestMeaning(
    context: PublicFilterConsumerContext,
    acceptedRelease: string | undefined,
  ): Promise<Pick<ActiveRelease, 'digest' | 'release'> | null>;
  async function requestMeaning(context: PublicFilterConsumerContext, acceptedRelease?: string) {
    checkDeadline(context);
    // Native release reads own their short snapshot on the original pool and inherit
    // this absolute deadline, including physical checkout and transaction settlement.
    const meaning = await withRequestDeadline(context.deadline, async () => {
      if (acceptedRelease === undefined) return sourcePublication.activeRelease(config.pool);
      const release = await sourcePublication.readRelease(config.pool, acceptedRelease);
      return release ? { digest: acceptedRelease, release } : null;
    });
    checkDeadline(context);
    return meaning;
  }
  function requestSearch(context: PublicFilterConsumerContext): OpenSearch {
    return searchBeforeDeadline(config.search, context);
  }
  async function openSubjectPublication(
    context: PublicFilterConsumerContext,
    acceptedRelease?: string,
    bookPage?: object,
    catalogue?: CatalogueOpening,
  ) {
    const observed = catalogue?.meaning as Pick<ActiveRelease, 'digest' | 'release'> | undefined;
    // Definitions verifies the body by reference and digest before we use its full release type.
    // Terminal START proves the same active digest on its published Source. The serving
    // request separately verifies its original release head before terminal FINAL.
    const catalogueMeaning =
      observed && sourcePublication.hasVerifiedReleaseDigest(observed.release, observed.digest) ? observed : undefined;
    const opening =
      acceptedRelease === undefined
        ? (catalogueMeaning ?? bookPageRelease(bookPage, config.pool, context.deadline))
        : undefined;
    const release = opening ?? (await requestMeaning(context, acceptedRelease));
    if (!release) notReady();
    const active = catalogue?.generation ?? (await subjectGenerations(requestSearch(context), config.prefix)).active;
    if (active === null) notReady();
    return { release, active, target: subjectIndexName(config.prefix, active) };
  }

  // Each list still owns its capture or retained observation. Only its opening
  // publication inputs belong to the whole native Book request.
  const bookPublications = new WeakMap<object, Map<string | undefined, ReturnType<typeof openSubjectPublication>>>();
  function subjectPublication(context: PublicFilterConsumerContext, acceptedRelease?: string, bookPage?: object) {
    if (!bookPage) return openSubjectPublication(context, acceptedRelease);
    let releases = bookPublications.get(bookPage);
    if (!releases) bookPublications.set(bookPage, (releases = new Map()));
    let opening = releases.get(acceptedRelease);
    if (!opening) {
      opening = openSubjectPublication(context, acceptedRelease, bookPage);
      releases.set(acceptedRelease, opening);
    }
    return opening;
  }
  if (!(config.routeKey instanceof Uint8Array) || config.routeKey.byteLength !== 32)
    throw new TypeError('Public Search requires the canonical route key');
  const source = sourcePublication.publicFilterSource(config);
  const binding = sourcePublication.createPublicFilterSourceBinding(config.pool, config.routeKey, config.access);
  const sourceKeys = sourcePublication.createSubjectSourceKeyPages(config.pool, config.routeKey, config.access);
  // A fresh worker can resume at the writer fence before it constructs a query consumer.
  // Settlement must already be able to reopen the original repair chain on this Pool.
  const custody = createPublicFilterCustody(config.pool, binding);
  const nativeSource = createRatedSubjectSource(config.pool, config.routeKey, config.creditSearch).source;
  const listing = subjectListingSource(config.pool);
  type Factory = Pick<PublicFilterConsumerOperations, 'close'>;
  const owned = new Set<Factory>();
  const pending = new Set<Promise<unknown>>();
  // Mixed factories retain PIT ownership until exhaustion or runtime shutdown. Reusing the
  // active factory avoids closing signed continuations at the end of their HTTP request.
  const mixed = new Map<string, Promise<PublicDiscoveryConsumerOperations>>();
  let bookFamily: { allocation: string } | undefined;
  // Subject factories use the same native close contract. The runtime retains one current
  // factory so request cleanup cannot drain a continuation or a bounded repair.
  const subjects = new Map<string, Promise<PublicDiscoveryConsumerOperations>>();
  const closingObservations = new Set<Promise<void>>();
  const closeWidth = config.pool.options.max ?? 10;
  const queuedBookCloses: (() => Promise<void>)[] = [];
  let closed = false;
  let closing: Promise<void> | undefined;
  let cleanupFailure: { error: unknown } | undefined;
  let publicationBindingFailure: string | undefined;
  function trackObservationClose(close: Promise<void>) {
    closingObservations.add(close);
    void close
      .finally(() => {
        closingObservations.delete(close);
        startQueuedBookCloses();
      })
      .catch(() => {});
  }
  function startQueuedBookCloses() {
    while (queuedBookCloses.length && closingObservations.size < closeWidth)
      trackObservationClose(Promise.resolve().then(queuedBookCloses.shift()!));
  }
  function scheduleBookClose(start: () => Promise<void>): boolean {
    if (closed || queuedBookCloses.length >= closeWidth) return false;
    // Each admitted callback already owns a durable close receipt. Bound the
    // waiting callbacks as well as the active attempts.
    const inOwnerScope = AsyncLocalStorage.snapshot();
    queuedBookCloses.push(() => inOwnerScope(start));
    startQueuedBookCloses();
    return true;
  }
  const track = <T>(operation: () => Promise<T>): Promise<T> => {
    if (closed) return Promise.reject(new ProblemError('index_not_ready'));
    const promise = operation();
    pending.add(promise);
    void promise.finally(() => pending.delete(promise)).catch(() => {});
    return promise;
  };
  function retire(factory: Promise<Factory>, context: PublicFilterConsumerContext): void {
    // Factory cleanup can drain other requests. Keep it runtime-owned without
    // extending the request that observed a replacement or a failed capture.
    const drain = factory.then(
      (operations) => operations.close(context),
      () => {},
    );
    pending.add(drain);
    void drain.then(
      () => pending.delete(drain),
      (error: unknown) => {
        pending.delete(drain);
        cleanupFailure ??= { error };
      },
    );
  }
  function facetOperations(
    generation: number,
    current: Pick<ActiveRelease, 'digest' | 'release'>,
    prepare?: (job: PublicFilterConsumerJob) => Promise<void>,
  ) {
    const physicalTarget = subjectIndexName(config.prefix, generation);
    const assetValues: Parameters<typeof createFacetNativeOperations>[0]['assetValues'] = prepare && {
      generation,
      reserve: (job, property, queried, context) =>
        retainAssetFacetValues(config.pool, config.prefix, job, property, queried, context.deadline),
    };
    return createFacetNativeOperations({
      ...facetConsumerAdapter(generation, (context) => subjectOperations(physicalTarget, current, context), prepare),
      ...(assetValues && { assetValues }),
      pool: config.pool,
      routeKey: config.routeKey,
      access: config.access,
      search: config.search,
      clock: config.clock,
      source,
      binding,
      subjects: nativeSource,
      scopedFacets,
      async repair(job, context) {
        const digest = job.consumer.meaningDigest;
        const release = digest === null ? null : (await requestMeaning(context, digest))?.release;
        if (!release || digest === null) notReady();
        return (await subjectOperations(job.consumer.physicalTarget, { digest, release }, context)).repairStep(
          job,
          context,
        );
      },
    });
  }

  async function publicationFor(consumer: PublicFilterConsumer, context: PublicFilterConsumerContext) {
    checkDeadline(context);
    const digest = consumer.meaningDigest;
    if (digest === null) notReady();
    const release = (await requestMeaning(context, digest))?.release;
    const match = /subjects-g([1-9][0-9]*)$/.exec(consumer.physicalTarget);
    const generation = Number(match?.[1]);
    if (
      !release ||
      !Number.isSafeInteger(generation) ||
      consumer.physicalTarget !== subjectIndexName(config.prefix, generation)
    )
      notReady();
    // Publication admits calendar, credit and sort formats together on its native target.
    return sourcePublication.createGenerationPublication({
      pool: config.pool,
      search: config.search,
      source,
      sourceKeys,
      clock: config.clock,
      meaning: { digest, release },
      binding,
      ...(config.subjectSubscriptionProtocol === 1 ? { subjectSubscriptionProtocol: 1 } : {}),
      ...(config.subjectAckProtocol === undefined ? {} : { subjectAckProtocol: config.subjectAckProtocol }),
      writer: {
        index: consumer.physicalTarget,
        consumer: subjectConsumer(config.prefix, generation),
        source: nativeSource,
        listing,
      },
    });
  }
  const publication: SearchGenerationPublication = {
    prepare(consumer, context) {
      return track(async () => {
        const native = await publicationFor(consumer, context);
        try {
          return await native.prepare(consumer, context);
        } finally {
          await native.close();
        }
      });
    },
    step(job, context, options) {
      return track(async () => {
        const native = await publicationFor(job.consumer, context);
        try {
          // The worker holds the delivery lease. Each native step still locks and
          // checks the job, commits its own frontier and spends its own allowance.
          let started = Date.now();
          let result = await native.step(job, context, options);
          if (!options?.batchSource) return result;
          const previous = [];
          let longest = Date.now() - started;
          while (result.status === 'progress' && result.sourceAdvanced && previous.length < 15) {
            started = Date.now();
            if (started + 2 * longest >= context.deadline) break;
            const spent = [result.cost, ...(result.additionalEnrollmentCosts ?? [])];
            const remaining = (options.heldOffers ?? 16) - previous.length - spent.length;
            if (remaining <= 0 || (spent.length >= 5 && remaining < 5)) break;
            previous.push(...spent);
            result = await native.step(job, context, { ...options, heldOffers: remaining });
            longest = Math.max(longest, Date.now() - started);
          }
          if (!previous.length) return result;
          const additional = 'additionalEnrollmentCosts' in result ? result.additionalEnrollmentCosts : undefined;
          return { ...result, additionalEnrollmentCosts: [...previous, ...(additional ?? [])] };
        } finally {
          await native.close();
        }
      });
    },
    activate(job, context, options) {
      return track(async () => {
        const native = await publicationFor(job.consumer, context);
        try {
          return await native.activate(job, context, options);
        } finally {
          await native.close();
        }
      });
    },
    async close() {
      await custody.close();
    },
  };
  async function create(
    physicalTarget: string,
    meaning: Pick<ActiveRelease, 'digest' | 'release'>,
    context: PublicFilterConsumerContext,
    registry?: DiscoveryRegistry,
    scope?: DiscoveryTarget,
    preparation?: 'enrollment' | 'repair',
    bookView = false,
  ): Promise<PublicDiscoveryConsumerOperations> {
    checkDeadline(context);
    const operations = await createPublicFilterConsumerOperations({
      pool: config.pool,
      source,
      ...(config.creditSearch === undefined ? {} : { creditSearch: config.creditSearch }),
      binding,
      search: config.search,
      clock: config.clock,
      context,
      physicalTarget,
      ...(!registry && !scope && config.subjectLiteralStep && { subjectLiteralStep: config.subjectLiteralStep }),
      meaning: retainNativePublicFilterMeaning(
        { digest: meaning.digest, release: meaning.release },
        sourcePublication.hasVerifiedReleaseDigest,
      ),
      ...(registry === undefined ? {} : { registry, discoveryAccess: config.access }),
      ...(scope && { discoveryTarget: scope }),
      ...(preparation && { discoveryPreparation: preparation }),
      ...(bookView && { discoveryBookView: true, scheduleBookClose }),
    });
    // Native factory close drains owned observations; shutdown and replacement use this wrapper.
    let draining: Promise<void> | undefined;
    const wrapper: PublicDiscoveryConsumerOperations = {
      capture: operations.capture.bind(operations),
      captureDiscovery: operations.captureDiscovery.bind(operations),
      queryDiscovery: operations.queryDiscovery.bind(operations),
      query: operations.query.bind(operations),
      ...(operations.executeFacetPopulation && {
        executeFacetPopulation: operations.executeFacetPopulation.bind(operations),
      }),
      repairStep: operations.repairStep.bind(operations),
      readStatus: operations.readStatus.bind(operations),
      closeObservation: operations.closeObservation.bind(operations),
      close: (context) => (draining ??= operations.close(context).finally(() => owned.delete(wrapper))),
    };
    owned.add(wrapper);
    forwardPublicFilterCoveragePage(operations, wrapper);
    return wrapper;
  }
  function requestHandle(operations: PublicDiscoveryConsumerOperations): PublicDiscoveryConsumerOperations {
    const handle: PublicDiscoveryConsumerOperations = {
      capture: operations.capture.bind(operations),
      captureDiscovery: operations.captureDiscovery.bind(operations),
      queryDiscovery: operations.queryDiscovery.bind(operations),
      query: operations.query.bind(operations),
      ...(operations.executeFacetPopulation && {
        executeFacetPopulation: operations.executeFacetPopulation.bind(operations),
      }),
      repairStep: operations.repairStep.bind(operations),
      readStatus: operations.readStatus.bind(operations),
      closeObservation: operations.closeObservation.bind(operations),
      close: async () => {},
    };
    // Request cleanup does not own the shared factory, but the request still uses
    // its exact capture, meter and native START/FINAL page. Forward the private
    // opener through every handle, including handles reopened for continuations.
    forwardPublicFilterCoveragePage(operations, handle);
    return handle;
  }
  async function subjectOperations(
    physicalTarget: string,
    meaning: Pick<ActiveRelease, 'digest' | 'release'>,
    context: PublicFilterConsumerContext,
  ): Promise<PublicDiscoveryConsumerOperations> {
    checkDeadline(context);
    const key = JSON.stringify([physicalTarget, meaning.digest]);
    let operations = subjects.get(key);
    if (!operations) {
      operations = create(physicalTarget, meaning, context);
      subjects.set(key, operations);
      void operations.catch(() => {
        if (subjects.get(key) === operations) subjects.delete(key);
      });
    }
    checkDeadline(context);
    // Saved rules can read an older accepted meaning while ordinary Search reads the active one.
    // Closing that meaning's factory would close its retained observations and break continuation.
    const retired = [...subjects].filter(
      ([candidate]) => (JSON.parse(candidate) as [string, string])[0] !== physicalTarget,
    );
    for (const [candidate, old] of retired) {
      subjects.delete(candidate);
      retire(old, context);
    }
    const current = await operations;
    checkDeadline(context);
    return current;
  }
  const postings = new WeakMap<PublicFilterConsumerCaptureInput, { digest: string; bound: PostingBound }>();
  async function readTerminalWindow<
    Input extends PublicFilterConsumerCaptureInput | PublicSuggestionCaptureInput,
    Hit extends SubjectHit,
  >(
    input: Input,
    context: PublicFilterConsumerContext,
    prepare: (
      search: OpenSearch,
      prefix: string,
      target: string,
      plan: Input,
      deadline: number,
      admitSortFormat?: () => void,
    ) => Promise<
      | { incarnation: string; execute(start: object): Promise<{ hits: readonly Hit[]; receipt: object } | undefined> }
      | undefined
    >,
    scopedSuggestion?: true,
  ) {
    if (!binding.beginTerminalSubject) return;
    const plan = structuredClone(input);
    const opening = takeCatalogueOpening(context, config.pool, config.search, config.prefix);
    const { release, active, target } = await openSubjectPublication(context, undefined, undefined, opening);
    if (plan.generation !== active) throw new ProblemError('search_restart_required');
    const search = requestSearch(context);
    if (opening?.admitSortFormat && 'sort' in input && 'sort' in plan) {
      offerBookRelevance(search, target, plan, (bound) => postings.set(input, { digest: release.digest, bound }));
    }
    const window = await prepare(search, config.prefix, target, plan, context.deadline, opening?.admitSortFormat).catch(
      (error: unknown) => {
        if (error instanceof OpenSearchError && [400, 403, 404].includes(error.status)) return undefined;
        throw error;
      },
    );
    if (!window) return;
    const start = await binding.beginTerminalSubject(
      {
        source,
        meaning: { digest: release.digest, release: release.release },
        target,
        incarnation: window.incarnation,
        capture: plan,
        ...(scopedSuggestion ? { scopedSuggestion } : {}),
      },
      context,
    );
    if (!start) return;
    const measured = await window.execute(start.start);
    if (!measured) return;
    const { hits, receipt } = measured;
    const finish = await start.observe(receipt);
    if (!finish) notReady();
    return {
      hits,
      incarnation: window.incarnation,
      async finish() {
        return (await readSubjectIndexUuid(search, config.prefix, active)) === window.incarnation && finish();
      },
    };
  }
  async function discoveryPopulationTarget(
    target: DiscoveryTarget,
    context: PublicFilterConsumerContext,
    population: DiscoveryPopulation,
    role: 'enrollment' | 'candidate' | 'book-view' = 'enrollment',
  ) {
    const producers = config.discoveryProducers;
    if (!producers || target.prefix !== config.prefix) return;
    const scope = await readDiscoveryScope(config.pool, config.prefix, context.deadline, target.generation);
    if (!scope) return;
    // A known replaced or retired allocation ends its original repair. Missing evidence remains retryable.
    if (
      scope.state === 'retired' ||
      (scope.state === 'retiring' && !scope.bookRetained) ||
      scope.generation !== target.generation ||
      scope.uuid !== target.uuid ||
      scope.incarnation !== target.incarnation
    )
      return null;
    const home = population === 'home' ? 'subjects' : population === 'mixed-home' ? 'mixed' : undefined;
    if (
      (scope.state === 'retiring' && home) ||
      (role === 'candidate' && scope.state !== 'reconciling' && scope.state !== 'ready') ||
      (role === 'book-view' && !['ready', 'active', 'retiring'].includes(scope.state))
    )
      return;
    const active = scope.state === 'active';
    const assets = population === 'asset-numbers';
    if (assets && (!active || role !== 'enrollment')) return;
    const serving = active && (home || assets) && role === 'enrollment';
    const owners = await resolveDiscoveryOwnerAdapters(
      producers,
      scope.metadataKinds,
      serving ? undefined : 'population',
    );
    // Pre-activation Home enrollment waits for the full configured owner set. Book uses every owner bound to its copy.
    if (
      (home &&
        !active &&
        Object.keys(producers.metadataProducers).some((kind) => !Object.hasOwn(owners.metadataProducers, kind))) ||
      scope.metadataKinds.some((kind) => !owners.metadataProducers[kind]) ||
      !discoveryCapabilityMatches(scope, scope.capability, owners.capabilityWitnesses)
    )
      return;
    const release = await requestMeaning(context);
    const matches = serving ? discoveryAliasMatches : discoveryPhysicalTargetMatches;
    if (release === null || !(await matches(requestSearch(context), scope))) return;
    const registry = await nativeDiscoveryRegistry(config.pool, config.routeKey, producers.subjects, {
      release: release.release,
      ownerAdapters: owners.ownerAdapters,
      accounts: producers.accounts,
      omittedKinds: owners.omittedKinds,
    });
    const plan = home
      ? defaultHomeDiscoveryPlan(registry, home)
      : assets
        ? assetPopulationPlan(registry, release.release)
        : bookFilterPopulationPlan(registry, release.release);
    return plan && { scope, release, registry, plan };
  }

  async function resolveCandidateRegistration(
    target: DiscoveryTarget,
    registry: DiscoveryRegistry,
    { digest, release }: Pick<ActiveRelease, 'digest' | 'release'>,
    plan: DiscoveryConsumerCaptureInput,
    context: PublicFilterConsumerContext,
  ) {
    const capture = compileDiscoveryCapture(plan, registry, release);
    const resolved = await binding.resolve({ source, meaning: { digest, release }, capture, readOnly: true }, context);
    if (resolved.status !== 'resolved') return;
    return discoveryCandidateRegistration(target, resolved.definition);
  }

  const runtime: DefaultPublicFilterRuntime = {
    openDiscovery(registry, scope, digest, context, queried, mode = 'shared', bookSelection) {
      return track(async () => {
        checkDeadline(context);
        const originalBookFamily = bookFamily;
        if (scope.prefix !== config.prefix || !scope.uuid) notReady();
        const target = discoveryIndexName(config.prefix, scope.generation);
        const familyKey = mode === 'book-view' ? 'book:' : 'shared:';
        const allocationKey = familyKey + JSON.stringify([target, scope.uuid, scope.incarnation, digest]);
        const kinds = discoveryKindDirectory(registry).map(({ kind }) => kind);
        const key = allocationKey + ':' + JSON.stringify([mode, kinds]);
        const selectedBook =
          mode === 'book-view' && bookSelection?.scope === scope && bookSelection.digest === digest
            ? bookSelection
            : undefined;
        const sameBookFamily = originalBookFamily?.allocation === allocationKey;
        const selectedFactory = selectedBook && sameBookFamily ? mixed.get(key) : undefined;
        const reuseSelection =
          selectedBook && (selectedFactory !== undefined || (!queried && (!originalBookFamily || sameBookFamily)));
        const bookScopeUnavailable = () => {
          if (queried) throw new ProblemError('search_restart_required');
          notReady();
        };
        const currentBook = async () => {
          const book = await readBookDiscoveryScope(config.pool, config.prefix, context.deadline);
          if (!book) notReady();
          if (book.digest !== digest) throw new ProblemError('search_restart_required');
          const bound = book.scope;
          if (
            !bound ||
            bound.generation !== scope.generation ||
            bound.uuid !== scope.uuid ||
            bound.incarnation !== scope.incarnation
          )
            bookScopeUnavailable();
          return book;
        };
        // Constructing a factory performs no native I/O. First-page capture
        // qualifies the allocation and full physical format before registration.
        // Switching families still needs a fresh read before retiring any factory.
        let release = reuseSelection
          ? selectedBook
          : mode === 'book-view'
            ? await currentBook()
            : await requestMeaning(context);
        if (!release) notReady();
        if (release.digest !== digest) throw new ProblemError('search_restart_required');
        if (!reuseSelection || queried) {
          const matches = mode === 'shared' ? discoveryAliasMatches : discoveryPhysicalTargetMatches;
          if (!(await matches(requestSearch(context), scope))) notReady();
        }
        if (
          queried &&
          (queried.consumer.physicalTarget !== target ||
            queried.consumer.incarnation !== scope.uuid ||
            queried.consumer.meaningDigest !== digest)
        )
          throw new ProblemError('search_restart_required');
        if (mode === 'book-view') {
          // A slow old index response cannot retire a factory installed by another
          // request after this request's original Book selection.
          const installed = bookFamily;
          if (
            (installed !== originalBookFamily && installed?.allocation !== allocationKey) ||
            (selectedFactory && mixed.get(key) !== selectedFactory)
          ) {
            release = await currentBook();
            if (bookFamily !== installed && bookFamily?.allocation !== allocationKey) bookScopeUnavailable();
          }
          checkDeadline(context);
          if (bookFamily?.allocation !== allocationKey) bookFamily = { allocation: allocationKey };
        }
        let operations = mixed.get(key);
        if (!operations) {
          operations = create(
            target,
            release,
            context,
            registry,
            scope,
            mode === 'enrollment' ? 'enrollment' : undefined,
            mode === 'book-view',
          );
          mixed.set(key, operations);
          void operations.catch(() => {
            if (mixed.get(key) === operations) mixed.delete(key);
          });
        }
        checkDeadline(context);
        // A real generation/release switch invalidates old cursors. Drain their factories rather
        // than retaining one resource owner for every historical release in a long-lived process.
        const retired = [...mixed].filter(
          ([candidate]) => candidate.startsWith(familyKey) && !candidate.startsWith(allocationKey + ':'),
        );
        for (const [candidate, old] of retired) {
          mixed.delete(candidate);
          retire(old, context);
        }
        const current = await operations;
        checkDeadline(context);
        return current;
      });
    },
    prepareDefaultHome(target, context, population = 'home') {
      return track(async () => {
        const candidate = await discoveryPopulationTarget(target, context, population);
        if (!candidate) return;
        const { scope, release, registry, plan } = candidate;
        const operations = await create(
          discoveryIndexName(config.prefix, scope.generation),
          release,
          context,
          registry,
          scope,
          'enrollment',
        );
        try {
          // Enrollment produces only the durable repair locator for this population.
          const capture = await operations.captureDiscovery({ plan, snapshot: 'pit' }, context);
          return capture.status === 'preparing' ? capture.repair : undefined;
        } finally {
          await operations.close(context);
        }
      });
    },
    publishDefaultHomeView(target, context) {
      return track(async () => {
        const candidate = await discoveryPopulationTarget(target, context, 'home');
        if (!candidate || candidate.scope.state !== 'active') return;
        const { scope, release, registry, plan } = candidate;
        const view = { target: scope, release };
        if (!(await homeViewNeedsPublication(config.pool, view, context.deadline))) return;
        const operations = await create(
          discoveryIndexName(config.prefix, scope.generation),
          release,
          context,
          registry,
          scope,
        );
        try {
          const cutAt = Date.now();
          const capture = await operations.captureDiscovery({ plan, snapshot: 'pit' }, context);
          if (capture.status !== 'captured' || !handHomeCustodyToPublisher(operations, capture)) return;
          if (!(await publishHomeView(config.pool, view, capture.queried, cutAt, context.deadline)))
            await operations.closeObservation(capture.queried, { deadline: Date.now() + 2_000 });
        } finally {
          await operations.close({ deadline: Date.now() + 2_000 });
        }
      });
    },
    resolveDefaultHomeCandidateRegistration(target, registry, context) {
      return track(async () => {
        if (target.prefix !== config.prefix) return;
        const plan = defaultHomeDiscoveryPlan(registry);
        if (!plan) return;
        const meaning = await requestMeaning(context);
        if (!meaning) return;
        return resolveCandidateRegistration(target, registry, meaning, plan, context);
      });
    },
    readBookCandidateCoverage(target, context) {
      return track(async (): Promise<BookCandidateCoverage> => {
        const candidate = await discoveryPopulationTarget(target, context, 'book-filters', 'candidate');
        if (!candidate) return { status: 'unproven' };
        const { scope, release, registry, plan } = candidate;
        const named = await resolveCandidateRegistration(scope, registry, release, plan, context);
        if (!named) return { status: 'unproven' };
        const proof = await withBoundedReadOnlyTransaction(config.pool, context.deadline, (client) =>
          readDiscoveryCandidateCoverage(client, scope, named),
        );
        if (!proof || proof.release_head !== release.head || proof.release_digest !== release.digest)
          return { status: 'unproven' };
        const observed = await observeDiscoveryShardCheckpoint(requestSearch(context), scope);
        if (!observed) return { status: 'checkpoint-unavailable' };
        if (!checkDiscoveryShardCheckpoint(scope, proof, named, observed).current)
          return { status: 'checkpoint-changed' };
        return { status: 'verified', named, proof };
      });
    },
    publishBookView(target, context, settlement) {
      return track(async (): Promise<BookViewPublication> => {
        const candidate = await discoveryPopulationTarget(target, context, 'book-filters', 'book-view');
        if (!candidate) return { status: settlement && candidate === null ? 'superseded' : 'waiting' };
        const { scope, release, registry, plan } = candidate;
        if (settlement && settlement.releaseDigest !== release.digest) return { status: 'superseded' };
        const named = await resolveCandidateRegistration(scope, registry, release, plan, context);
        if (!named) return { status: 'waiting' };
        const publisher = SECOND_SCOPE_PUBLIC_METADATA_KINDS.every((kind) => scope.metadataKinds.includes(kind))
          ? config.bookRankPublisher
          : undefined;
        const { published, changed, repair, superseded, rank } = await publishBookViewAtCheckpoint(
          config.pool,
          requestSearch(context),
          scope,
          named,
          context.deadline,
          settlement && {
            releaseHead: release.head,
            releaseDigest: settlement.releaseDigest,
            bootstrap: settlement.bootstrap,
            settledRegistration: settlement.registration,
          },
          publisher && { prepare: () => track(() => publisher.prepare(scope, { deadline: Date.now() + 2_000 })) },
        );
        if (superseded) return { status: 'superseded' };
        if (published) {
          // A new view may have committed before receiver capture was ready.
          if (changed || rank) publisher?.wake();
          return { status: 'published' };
        }
        if (repair) return { status: 'repair', job: repair };
        return { status: 'waiting' };
      });
    },
    publication,
    enrollPublication(job: GenerationPublicationJob, context: PublicFilterConsumerContext, active: () => boolean) {
      return track(async () => {
        const native = await publicationFor(job.consumer, context);
        // Delivery consumes scheduling progress. Each native invocation owns and
        // checks its own offers, including the turns overlapped by the other owner.
        const progress = (result: Awaited<ReturnType<typeof native.step>>) =>
          'reason' in result
            ? { status: result.status, reason: result.reason }
            : { status: result.status, sourceAdvanced: result.sourceAdvanced === true };
        try {
          const options = { enrollSource: true, batchSource: true };
          const started = Date.now();
          const first = await native.step(job, context, options);
          // The SDK background lock and a native child query need one session each.
          // At minimum width let the delivery resume this same exclusive step. Two
          // concurrent lane locks would consume the child query's last session.
          if (first.status !== 'progress' || !first.sourceAdvanced || (config.pool.options.max ?? 10) < 4)
            return progress(first);
          let longest = Date.now() - started;
          let capturing: ReturnType<typeof native.step> | undefined;
          const ready = () => active() && Date.now() + 2 * longest < context.deadline;
          const advance = async (heldLane: 'capture' | 'source') => {
            while (ready()) {
              const start = Date.now();
              const turn = native.step(job, context, { ...options, heldLane });
              if (heldLane === 'capture') capturing = turn;
              const result = await turn;
              longest = Math.max(longest, Date.now() - start);
              if (result.status === 'progress' && result.sourceAdvanced) continue;
              // A Source that has caught the producer waits for its committed
              // successor. An occupied writer never holds the producer here.
              if (
                heldLane === 'source' &&
                result.status === 'unready' &&
                result.reason === 'source_pending' &&
                capturing
              ) {
                const producer = await capturing;
                if (producer.status === 'progress' && producer.sourceAdvanced) continue;
              }
              return result;
            }
          };
          const producer = advance('capture').finally(() => {
            capturing = undefined;
          });
          const turns = await Promise.allSettled([producer, advance('source')]);
          for (const turn of turns) {
            if (turn.status === 'rejected') throw turn.reason;
            if (turn.value?.status === 'unavailable') return progress(turn.value);
          }
          // The ordinary exclusive step owns phase changes and torn handoffs.
          return progress(ready() ? await native.step(job, context, options) : first);
        } finally {
          await native.close();
        }
      });
    },
    preparePublication(generation, context) {
      return track(async () => {
        checkDeadline(context);
        const current = await requestMeaning(context);
        if (!current) notReady();
        // Publish the Book band and Event ordering dependencies on the same physical generation.
        // An explicit list can still omit Event keys. Native keyset preparation then owns the order.
        const properties = publishedCatalogueProperties(
          current.release,
          config.catalogueProperties ?? DEFAULT_CATALOGUE_PROPERTIES,
        );
        const resolved = await binding.resolve(
          {
            source,
            meaning: { digest: current.digest, release: current.release },
            capture: {
              filterDocument: undefined,
              text: undefined,
              sort: 'id',
              size: 1,
              catalogueCoverage: true,
              catalogueNameSort: true,
              ...(properties.length ? { catalogueProperties: properties } : {}),
            },
          },
          context,
        );
        if (resolved.status !== 'resolved') {
          const failure = `${generation}:${resolved.status}:${resolved.reason}`;
          if (publicationBindingFailure !== failure) {
            publicationBindingFailure = failure;
            console.warn(
              JSON.stringify({
                event: 'search.public_preparation.source_binding',
                prefix: config.prefix,
                generation,
                status: resolved.status,
                reason: resolved.reason,
              }),
            );
          }
          return {
            status: resolved.status,
            reason: resolved.reason === 'deadline' ? ('deadline' as const) : ('source_pending' as const),
            cost: resolved.cost,
          };
        }
        publicationBindingFailure = undefined;
        const registered = await custody.register(
          {
            definition: resolved.definition,
            physicalTarget: subjectIndexName(config.prefix, generation),
            consumerGeneration: String(generation),
            projectionGeneration: resolved.definition.readDefinition,
          },
          config.search,
          context,
        );
        if (registered.status !== 'registered')
          return { status: registered.status, reason: 'registration_missing' as const, cost: registered.cost };
        // Resolve native producer/registration evidence; never synthesize a queried observation or ACK.
        const native = await publicationFor(registered.consumer, context);
        try {
          return await native.prepare(registered.consumer, context);
        } finally {
          await native.close();
        }
      });
    },
    readTerminalSubject(input, context) {
      return track(() => readTerminalWindow(input, context, prepareTerminalSubjectWindow));
    },
    readScopedSuggestion(input, context, receive) {
      return track(() =>
        readTerminalWindow(
          input,
          context,
          (search, prefix, target, plan, deadline) =>
            prepareScopedSuggestionWindow(search, prefix, target, plan, deadline, receive),
          true,
        ),
      );
    },
    readTerminalSuggestion(input, context) {
      return track(() => readTerminalWindow(input, context, prepareTerminalSuggestionWindow));
    },
    bindRequest(request, context, acceptedRelease, bookPage) {
      return track(async () => {
        checkDeadline(context);
        if ('purpose' in request.plan) {
          const { release, active, target } = await subjectPublication(context, acceptedRelease);
          if (request.plan.generation !== active) throw new ProblemError('search_restart_required');
          const operations = requestHandle(await subjectOperations(target, release, context));
          const capture = await operations.capture({ plan: structuredClone(request.plan), snapshot: 'pit' }, context);
          return { operations, capture };
        }
        const offered = postings.get(request.plan);
        postings.delete(request.plan);
        const { release, active, target } = await subjectPublication(context, acceptedRelease, bookPage);
        if (request.plan.generation !== undefined && request.plan.generation !== active)
          throw new ProblemError('search_restart_required');
        const operations = requestHandle(await subjectOperations(target, release, context));
        const bounded = request.snapshot === 'bounded-relevance';
        const posting =
          bounded &&
          acceptedRelease === undefined &&
          offered &&
          offered.digest === release.digest &&
          offered.bound.target === target &&
          isDeepStrictEqual(offered.bound.plan, request.plan)
            ? offered.bound
            : undefined;
        const readBound = () => bookRelevanceBound(requestSearch(context), target, request.plan.pageSize);
        const opening = bounded && !posting ? await readBound() : null;
        const snapshot =
          request.snapshot === 'bounded-relevance' ? (posting || opening ? 'pit' : 'prepared') : request.snapshot;
        const capture = await operations.capture({ plan: structuredClone(request.plan), snapshot }, context);
        if (bounded && capture.status === 'captured' && capture.queried.snapshot.kind === 'pit') {
          let verified = false;
          try {
            const { incarnation, physicalTarget, meaningDigest } = capture.queried.consumer;
            verified = posting
              ? physicalTarget === target &&
                meaningDigest === release.digest &&
                (await confirmBookRelevance(requestSearch(context), posting, incarnation))
              : opening !== null && incarnation === opening.uuid && isDeepStrictEqual(opening, await readBound());
            if (verified && posting) rankedOpenings.set(capture, posting.count);
          } finally {
            if (!verified) await operations.closeObservation(capture.queried, context);
          }
          if (!verified) notReady();
        }
        if (capture.status === 'captured' && Date.now() >= context.deadline)
          finishPublicFilterPit(capture.queried, false);
        checkDeadline(context);
        return { operations, capture };
      });
    },
    resumeRequest(queried, context, acceptedRelease, bookPage) {
      return track(async () => {
        checkDeadline(context);
        const { release, target } = await subjectPublication(context, acceptedRelease, bookPage);
        if (queried.consumer.physicalTarget !== target || queried.consumer.meaningDigest !== release.digest)
          throw new ProblemError('search_restart_required');
        // Native query resolves incarnation, Source registration and the exact retained execution.
        return requestHandle(await subjectOperations(queried.consumer.physicalTarget, release, context));
      });
    },
    readTerminalDiscovery(input, registry, scope, meaning, context, pinnedBootstrap) {
      return track(async () => {
        if (!binding.beginTerminalDiscovery || scope.prefix !== config.prefix || !input.text) return;
        const plan = structuredClone(input);
        const search = requestSearch(context);
        const target = discoveryIndexName(config.prefix, scope.generation);
        const window = await prepareTerminalDiscoveryWindow(search, scope, plan, registry, context.deadline).catch(
          (error: unknown) => {
            if (error instanceof OpenSearchError && [400, 403, 404].includes(error.status)) return undefined;
            throw error;
          },
        );
        if (!window) return;
        if (scope.uuid !== window.incarnation) notReady();
        const population = await binding.beginTerminalDiscovery(
          {
            source,
            meaning,
            capture: plan,
            target,
            incarnation: scope.uuid,
            allocation: scope.incarnation,
            ...(pinnedBootstrap ? { pinnedBootstrap } : {}),
          },
          context,
        );
        if (!population) return;
        const measured = await window.execute(population.start);
        if (!measured) return;
        const finish = await population.observe(measured.receipt);
        if (!finish) notReady();
        return {
          hits: measured.hits,
          directory: population.directory,
          physicalTarget: target,
          incarnation: scope.uuid,
          generation: scope.generation,
          async finish() {
            return (await discoveryAliasMatches(search, scope)) && finish();
          },
        };
      });
    },
    releaseExhausted(operations, queried, context, dispose) {
      return track(async () => {
        const receipt = await retainPublicClose(config.pool, config.prefix, queried, context.deadline);
        await dispose();
        // A changed tuple gets the native stale-observation result with its original deadline.
        if (receipt.status === 'changed') return operations.closeObservation(queried, context);
        if (receipt.status === 'retained') return;
        // Use the factory that holds this observation in memory. Its durable lease
        // funds cleanup only. Final disclosure and lease disposal retain the request deadline.
        const backpressure = closingObservations.size >= closeWidth;
        const deadline = backpressure ? Math.min(receipt.deadline, context.deadline) : receipt.deadline;
        const close = operations
          .closeObservation(queried, { deadline })
          .then(() => receipt.complete())
          .catch(() => {
            /* The preparation worker reclaims this exact observation after lease expiry. */
          });
        trackObservationClose(close);
        if (backpressure) await close;
      });
    },
    closeRetainedObservation(queried, context, book) {
      return track(async () => {
        const target = queried.consumer.physicalTarget;
        if (book) {
          const generation = Number(/discovery-g([1-9][0-9]*)$/.exec(target)?.[1]);
          if (
            queried.snapshot.kind !== 'pit' ||
            !Number.isSafeInteger(generation) ||
            target !== discoveryIndexName(config.prefix, generation)
          )
            notReady();
          await closeFencedBookLease(custody, queried, config.search, context);
          return;
        }
        const generation = Number(/subjects-g([1-9][0-9]*)$/.exec(target)?.[1]);
        const digest = queried.consumer.meaningDigest;
        if (!digest || !Number.isSafeInteger(generation) || target !== subjectIndexName(config.prefix, generation))
          notReady();
        const meaning = await requestMeaning(context, digest);
        if (!meaning) notReady();
        // Cleanup follows the retained meaning and physical allocation across alias switches.
        const operations = await create(target, meaning, context);
        try {
          await operations.closeObservation(queried, context);
        } finally {
          await operations.close(context);
        }
      });
    },
    bindSuggestion(request, context) {
      return track(async () => {
        checkDeadline(context);
        const release = await requestMeaning(context);
        if (!release) notReady();
        const state = await subjectGenerations(requestSearch(context), config.prefix);
        if (state.active === null) notReady();
        if (request.generation !== undefined && request.generation !== state.active)
          throw new ProblemError('search_restart_required');
        const native = await createPublicSuggestionOperations({
          pool: config.pool,
          source,
          binding,
          search: config.search,
          clock: config.clock,
          context,
          physicalTarget: subjectIndexName(config.prefix, state.active),
          meaning: { digest: release.digest, release: release.release },
        });
        let draining: Promise<void> | undefined;
        const operations: PublicSuggestionOperations = {
          ...native,
          close: (context) => (draining ??= native.close(context).finally(() => owned.delete(operations))),
        };
        owned.add(operations);
        try {
          checkDeadline(context);
          const capture = await operations.capture(structuredClone({ ...request, generation: state.active }), context);
          checkDeadline(context);
          return { operations, capture };
        } catch (error) {
          retire(Promise.resolve(operations), context);
          throw error;
        }
      });
    },
    privacy(operations) {
      return createQueryPrivacyConsumer(operations);
    },
    retireExpiredInput(job, context) {
      return track(() =>
        retireExpiredSubjectInput(config.pool, config.prefix, config.search, custody, binding, job, context),
      );
    },
    repair(job, context, valueFacet) {
      return track(async () => {
        checkDeadline(context);
        const digest = job.consumer.meaningDigest;
        if (digest === null) notReady();
        const locator = /^0:bootstrap:0%3A([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/.exec(job.job);
        if (valueFacet !== undefined) {
          if (!locator) return { status: 'retired' as const };
          const bootstrap = `0:${locator[1]}`;
          const current = await openSubjectPublication(context);
          if (current.target !== job.consumer.physicalTarget || current.release.digest !== digest)
            return { status: 'retired' as const };
          const recovered = await binding.recover({ bootstrap }, context);
          if (recovered.status !== 'adopted')
            return { status: 'unready' as const, reason: 'source_pending' as const, cost: recovered.cost };
          return facetOperations(current.active, current.release).prepareFacetValues(
            job,
            valueFacet,
            recovered,
            current.active,
            current.release,
            context,
          );
        }
        // The job only locates producer state. Native repair resolves incarnation, definition and grant again.
        if (job.consumer.physicalTarget.startsWith(`${config.prefix}discovery-g`)) {
          const generation = Number(job.consumer.physicalTarget.slice(`${config.prefix}discovery-g`.length));
          if (
            !Number.isSafeInteger(generation) ||
            generation < 1 ||
            discoveryIndexName(config.prefix, generation) !== job.consumer.physicalTarget
          )
            notReady();
          const scope = await readDiscoveryScope(config.pool, config.prefix, context.deadline, generation);
          if (!scope || job.consumer.incarnation !== scope.uuid) notReady();
          if (scope.state === 'retired') return { status: 'retired' as const };
          const release = (await requestMeaning(context, digest))?.release;
          if (!release) notReady();
          const producers = config.discoveryProducers;
          const owners =
            producers &&
            (await resolveDiscoveryOwnerAdapters(
              producers,
              scope.metadataKinds,
              scope.state === 'active' ? undefined : 'population',
            ));
          const registry = await nativeDiscoveryRegistry(
            config.pool,
            config.routeKey,
            producers?.subjects ?? nativeSource,
            {
              release,
              ...(owners && { ownerAdapters: owners.ownerAdapters, omittedKinds: owners.omittedKinds }),
              ...(producers && { accounts: producers.accounts }),
            },
          );
          const operations = await create(
            job.consumer.physicalTarget,
            { digest, release },
            context,
            registry,
            scope,
            'repair',
          );
          const step = async () => {
            try {
              return await operations.repairStep(job, context);
            } finally {
              await operations.close();
            }
          };
          if (!locator || scope.state !== 'active') return step();
          return withBookProjectionDelivery(config.pool, job.consumer, '0:' + locator[1], async (repair) => {
            try {
              const result = await step();
              if (!repair.displaced || !('reason' in result) || result.reason !== 'source_pending') return result;
              // Recover through the regular population owner. It must independently
              // bind the failed original before opening a fresh generation.
              const next = await runtime.prepareDefaultHome(scope, context, 'book-filters');
              if (repair.superseded) return { status: 'retired' as const };
              if (!next || next.job === job.job || !isDeepStrictEqual(next.consumer, job.consumer)) return result;
              return { status: 'replaced' as const, job: next };
            } finally {
              repair.finish();
            }
          });
        }
        const release = (await requestMeaning(context, digest))?.release;
        if (!release) notReady();
        return (await subjectOperations(job.consumer.physicalTarget, { digest, release }, context)).repairStep(
          job,
          context,
        );
      });
    },
    facetProvider(context = { deadline: deadlineFor(30_000) }, prepare) {
      return track(async () => {
        // Bound acquisition only; retained operations below receive each later caller's context.
        const acquisition = {
          ...context,
          deadline: Math.min(context.deadline, deadlineFor(checkDeadline(context))),
        };
        const current = await requestMeaning(acquisition);
        const state = await subjectGenerations(requestSearch(acquisition), config.prefix);
        checkDeadline(acquisition);
        const generation = state.active;
        if (!current || generation === null) return undefined;
        const meaning = { digest: current.digest, release: current.release };
        const provider = {
          source: config.prefix,
          meaning,
          generation,
          operations: facetOperations(generation, meaning, prepare),
        };
        checkDeadline(acquisition);
        return provider;
      });
    },
    close(context) {
      if (closing) return closing;
      closed = true;
      const retirement = { deadline: context?.deadline ?? deadlineFor(10_000) };
      closing = (async () => {
        await Promise.allSettled([...pending]);
        while (closingObservations.size) await Promise.allSettled([...closingObservations]);
        const results = await Promise.allSettled([
          ...pending,
          ...[...owned].map((operations) => operations.close(retirement)),
        ]);
        mixed.clear();
        subjects.clear();
        owned.clear();
        await publication.close();
        const failed = results.find((result) => result.status === 'rejected');
        if (failed?.status === 'rejected') throw failed.reason;
        if (cleanupFailure) throw cleanupFailure.error;
      })();
      return closing;
    },
  };
  return runtime;
}

function readiness(): ProblemError {
  return new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
}

function unavailable(result: PublicFilterConsumerUnavailable, continuing: boolean): never {
  if (continuing && (result.reason === 'incarnation_changed' || result.reason === 'observation_lost'))
    throw new ProblemError('search_restart_required');
  throw readiness();
}

function sameObservation(a: PublicFilterQueriedObservation, b: PublicFilterQueriedObservation): boolean {
  return (
    isDeepStrictEqual(a.consumer, b.consumer) &&
    a.snapshot.observation === b.snapshot.observation &&
    (a.snapshot.kind === 'pit'
      ? b.snapshot.kind === 'pit'
      : b.snapshot.kind === 'prepared' &&
        a.snapshot.build === b.snapshot.build &&
        a.snapshot.generation === b.snapshot.generation)
  );
}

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
export async function readPublicSearchPage<T>(options: {
  operations: PublicFilterConsumerOperations;
  plan: PublicFilterConsumerCaptureInput | (PublicSuggestionCaptureInput & { pageSize: number });
  context: PublicFilterConsumerContext;
  continuation?: RetainedSearchContinuation;
  /** The default runtime already performed the actual bound capture. */
  capture?: PublicFilterConsumerCapture;
  /** Existing durable preparation delivery, when installed by the host. */
  prepare?: (job: PublicFilterConsumerJob) => Promise<void>;
  releaseExhausted?: DefaultPublicFilterRuntime['releaseExhausted'];
  /** A trusted planner choice. Prepared is the conservative default, not a claim of readiness. */
  snapshot?: 'pit' | 'prepared';
  check: (
    hits: readonly SearchHit[],
    titleWorks?: TitleWorkCandidates,
    firstPitWindow?: boolean,
  ) => Promise<ReadonlyMap<SearchHit, T>>;
  canonicalId: (value: T) => string;
  pendingPage?: {
    ids: readonly string[];
    singleWindow?: true;
    restore(hits: readonly SearchHit[]): Promise<readonly T[]>;
    checkpoint(continuation: RetainedSearchContinuation, values: readonly T[]): Promise<SubjectPageSettlement>;
    complete?: SubjectPageSettlement;
  };
}): Promise<PublicSearchRead<T>> {
  const { operations, context, plan } = options;
  const limit = plan.pageSize;
  if (!Number.isInteger(limit) || limit === undefined || limit < 1 || limit > 100)
    throw new RangeError('A useful Search capture requires pageSize in 1..100');
  if (!Number.isFinite(context.deadline) || context.deadline <= Date.now()) throw readiness();
  const recover = async (job: PublicFilterConsumerJob): Promise<void> => {
    if (options.prepare) {
      await options.prepare(job);
      return;
    }
    const step = await advanceSearchRecovery(operations, job, context);
    if (step.status === 'unready' || step.status === 'unavailable')
      return unavailable(step, options.continuation !== undefined);
  };
  let queried: PublicFilterQueriedObservation;
  let repair: PublicFilterConsumerJob;
  let captured: Extract<PublicFilterConsumerCapture, { status: 'captured' }> | undefined;
  const suggestion = 'purpose' in plan;
  const cataloguePage = !suggestion && (plan.bookCharacterIndex === true || plan.bookTypeList === true);
  let previous = options.continuation;
  if (previous) {
    queried = previous.queried;
    repair = previous.repair;
    const prepared = queried.snapshot.kind === 'prepared';
    const candidateLimit = prepared ? 2 * limit + 2 : Math.min(600, 6 * limit + 3);
    const roundLimit = prepared ? 2 : 3;
    if (
      !Number.isInteger(previous.work.rounds) ||
      previous.work.rounds < 0 ||
      previous.work.rounds > roundLimit ||
      !Number.isInteger(previous.work.candidates) ||
      previous.work.candidates < 0 ||
      previous.work.candidates > candidateLimit
    )
      throw new RangeError('Invalid retained Search allowance');
    // A partial prepared refill would consume the last usable execution without enough
    // slots to fill this page or prove EOF. Reserve the signed successor before dispatch.
    const remaining = candidateLimit - previous.work.candidates;
    if (previous.scoredLiteral || cataloguePage || suggestion) {
      // The locator can request a new page. Only the native owner can admit it below.
      if (
        (previous.scoredLiteral && !prepared) ||
        !previous.work.rounds ||
        previous.window.consumed < 1 ||
        previous.window.consumed > previous.work.candidates ||
        (suggestion
          ? prepared || previous.scoredLiteral
          : !isDeepStrictEqual(plan.after, previous.frontier.after) || plan.ratingPhase !== undefined)
      )
        throw new ProblemError('search_restart_required');
    } else if (previous.work.rounds === roundLimit || !remaining || (prepared && remaining < limit)) {
      // No current root or dispatch exists yet. A spent prior continuation can
      // select only an actual prepared replacement, with its own native enrollment;
      // it cannot reset a live root or rewrite the previous observation's cut.
      if (!isDeepStrictEqual(plan.after, previous.frontier.after) || plan.ratingPhase !== previous.frontier.ratingPhase)
        throw new ProblemError('search_restart_required');
      const replacement = await operations.capture(
        { plan, snapshot: 'prepared', predecessor: queried.consumer },
        context,
      );
      if (replacement.status !== 'captured') {
        if (replacement.status === 'preparing') await recover(replacement.repair);
        else return unavailable(replacement, true);
        throw readiness();
      }
      if (
        replacement.queried.snapshot.kind !== 'prepared' ||
        (!isDeepStrictEqual(queried.consumer, replacement.queried.consumer) &&
          !isDeepStrictEqual(queried.consumer, replacement.predecessor))
      )
        throw new ProblemError('search_restart_required');
      if (queried.snapshot.observation === replacement.queried.snapshot.observation) {
        await recover(replacement.repair);
        throw readiness();
      }
      captured = replacement;
      queried = replacement.queried;
      repair = replacement.repair;
      previous = undefined;
    }
  } else {
    const capture =
      options.capture ?? (await operations.capture({ plan, snapshot: options.snapshot ?? 'prepared' }, context));
    if (capture.status === 'captured') {
      captured = capture;
      queried = capture.queried;
      repair = capture.repair;
    } else if (capture.status === 'preparing') {
      await recover(capture.repair);
      // Settlement is diagnostic. Only a subsequent actual capture can be ready.
      throw readiness();
    } else return unavailable(capture, false);
  }
  const coverage = (() => {
    try {
      return openPublicFilterCoveragePage(operations, context, captured);
    } catch {
      // Missing native composition or a capture from another owner is unavailable.
      throw readiness();
    }
  })();
  const dispose = async () => {
    try {
      await coverage.dispose();
    } catch (error) {
      return unavailable(coverage.failure(error), options.continuation !== undefined);
    }
  };
  try {
    let firstPitWindow = queried.snapshot.kind === 'pit';
    const posting = captured && rankedOpenings.get(captured);
    let scoredLiteral = previous?.scoredLiteral;
    const readWindow = async (refill?: PublicFilterConsumerRefill) => {
      const result = await coverage.query(queried, refill);
      if (result.status === 'queried') {
        if (!sameObservation(queried, result.queried)) throw readiness();
        if (firstPitWindow && posting !== undefined && !withinBookRelevance(result, posting, limit)) throw readiness();
        if (refill && result.window.scoredLiteral !== scoredLiteral) throw new ProblemError('search_restart_required');
        scoredLiteral = result.window.scoredLiteral;
        queried = result.queried;
        return { execution: result.execution, hits: result.result.hits, window: result.window };
      }
      if (result.status === 'preparing') {
        await recover(repair);
        throw readiness();
      }
      return unavailable(result, options.continuation !== undefined);
    };
    // Admit the exact finished tail and reserve the next execution before starting a
    // fresh accounting period. Count that execution once, including its unused suffix.
    const ids = options.pendingPage?.ids ?? [];
    if (
      ids.length &&
      (!previous || (!previous.scoredLiteral && !suggestion) || ids.length >= limit || !coverage.resumePageCandidates)
    )
      throw new ProblemError('search_restart_required');
    let admitted =
      previous && (previous.scoredLiteral || cataloguePage || suggestion)
        ? await readWindow({
            ...previous.window,
            size: Math.min(200, 2 * (limit - ids.length) + 1),
            finishedParent: {
              ...previous.work,
              kind: previous.scoredLiteral ? 'literal' : suggestion ? 'suggestion' : 'catalogue',
            },
          })
        : undefined;
    let carried: readonly T[] | undefined;
    if (ids.length && options.pendingPage) {
      const rows = await coverage.resumePageCandidates!(ids);
      const byId = new Map(rows.filter((hit): hit is SearchHit => !('key' in hit)).map((hit) => [hit.id, hit]));
      if (byId.size !== ids.length || ids.some((id) => !byId.has(id)))
        throw new ProblemError('search_restart_required');
      carried = await options.pendingPage.restore(ids.map((id) => byId.get(id)!));
      if (carried.length !== ids.length) throw new ProblemError('search_restart_required');
    }
    const page = await collectRetainedUsefulPage({
      limit,
      ...(carried && { carried }),
      ...(suggestion && options.pendingPage?.singleWindow && { singleWindow: true as const }),
      prepared: queried.snapshot.kind === 'prepared',
      freshIdPage: !suggestion && !options.continuation && queried.snapshot.kind === 'pit' && plan.sort === 'id',
      ...(previous
        ? {
            continuation: previous.window,
            ...(admitted ? {} : { spent: previous.work }),
            frontier: previous.frontier,
          }
        : {}),
      read: async (_size, refill) => {
        if (!admitted) return readWindow(refill);
        const first = admitted;
        admitted = undefined;
        return first;
      },
      check: (hits) => {
        const first = firstPitWindow;
        firstPitWindow = false;
        return options.check(hits, coverage.titleWorkCandidates, first);
      },
      canonicalId: options.canonicalId,
      consume: ({ execution, consumed }, finalWindow) =>
        coverage.consume(execution, consumed, (scoredLiteral || cataloguePage || suggestion) && finalWindow),
    });
    const continuation: RetainedSearchContinuation = {
      queried,
      repair,
      window: page.continuation,
      frontier: page.frontier,
      work: { candidates: page.candidates, rounds: page.rounds },
      ...(scoredLiteral && { scoredLiteral }),
      ...(!suggestion && plan.rating
        ? {
            rating: {
              questionId: plan.rating.questionId,
              populationId: plan.rating.populationId,
              priorEpoch: plan.rating.priorEpoch,
            },
          }
        : {}),
    };
    const finish = (settlement?: SubjectPageSettlement) =>
      settlement ? coverage.finish(undefined, undefined, undefined, undefined, settlement) : coverage.finish();
    if (page.status === 'preparing') {
      if ((scoredLiteral || suggestion) && options.pendingPage && page.continuation.consumed > 0) {
        const progress = await options.pendingPage.checkpoint(continuation, page.values);
        // No response or public cursor. Only FINAL may hand the prefix to a later request.
        await finish(progress);
      } else {
        await recover(repair);
      }
      throw readiness();
    }
    let finalized = false;
    return {
      page,
      continuation,
      async finalize() {
        // One current role verifies the entire native child/own-row chain after
        // owner hydration, metadata, response/cursor and as_of construction.
        try {
          await finish(options.pendingPage?.complete);
        } catch (error) {
          return unavailable(coverage.failure(error), options.continuation !== undefined);
        }
        finalized = true;
      },
      async release() {
        if (!finalized) throw readiness();
        if (page.status !== 'exhausted' && !suggestion) return dispose();
        try {
          if (coverage.closeExhausted) await coverage.closeExhausted();
          else if (options.releaseExhausted) await options.releaseExhausted(operations, queried, context, dispose);
          else {
            await dispose();
            await operations.closeObservation(queried, context);
          }
        } catch (error) {
          return unavailable(coverage.failure(error), options.continuation !== undefined);
        }
      },
      dispose,
    };
  } catch (error) {
    try {
      await coverage.dispose();
    } catch {
      // Preserve the serving failure. Native failed/pending custody is retained
      // when cleanup itself cannot finish within the original frame.
    }
    return unavailable(coverage.failure(error), options.continuation !== undefined);
  }
}

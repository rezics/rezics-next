import { readAccountDiscoverySummaries } from '../access/account-discovery-source.ts';
import { prepareSearchReviewContexts } from './review-context.ts';
import { boundWorkContexts } from './work-context.ts';
import {
  readFollowDiscovery,
  prepareViewerFollowSnapshots,
  type ViewerFollowSnapshots,
} from '../library/follow-discovery.ts';
import { readSpaceDiscoveryEntryBatch, type SpaceEntryActionRuntime } from '../community/space-discovery-entry.ts';
import { observeSearchSpaceEntries, spaceEntryFollowing, type SpaceEntryFollowProducer } from './space-entry.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ProblemError } from '../http/problem-error.ts';
import { isDeepStrictEqual } from 'node:util';
import { searchSourcePublicationApplication } from './source-publication-application.ts';
import { createWorkClient } from '../work/client.ts';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { prepareListPresentationFacts } from '../semantic/copy-work-application.ts';
import {
  prepareViewerFactsForRecheck,
  readViewerFacts,
  viewerFactsCurrent,
  type ViewerFactInput,
  type ViewerFactsPage,
  type PreparedViewerFacts,
} from '../library/index.ts';
import { readPublicFigureViews } from '../rating/public-figure-http.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { snapshotReadActor, type AccountActor } from '../request/access.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { nativeDiscoveryRegistry } from './account-discovery.ts';
import { createDiscoveryKindDirectory, type DiscoveryKindDirectoryRead } from './discovery-kind-directory.ts';
import { readDiscoveryOpening, resolveDiscoveryOwnerAdapters } from './discovery-owner-registry.ts';
import { CollectionDiscoveryReadinessError } from './collection-discovery.ts';
import type {
  DiscoveryFeedSearch,
  DiscoveryPage,
  DiscoveryProducerEntry,
  DiscoveryReadContext,
  DiscoveryUnionHit,
  MixedDiscoveryRequest,
} from './index.ts';
import {
  createRetainedDiscoverySearch,
  type DiscoverySearch,
  type RetainedDiscoveryRead,
  type RetainedDiscoverySearch,
} from './discovery-service.ts';
import { prepareConceptDiscoveryFilter } from './concept-discovery.ts';
import { ownDiscoveryRequest } from './discovery-request.ts';
import { createDefaultPublicFilterRuntime, type DefaultPublicFilterRuntimeConfig } from './public-runtime.ts';
import { createPublicPreparationStore } from './public-preparation-store.ts';
import { discoveryConsumer, DiscoveryProducerCoverageError, assertDiscoveryCapabilityBinding } from './generations.ts';
import { discoveryIndexName } from './indices.ts';
import { createSearchDisclosureApplication } from './disclosure-application.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import type { SearchDisclosureApplication } from './disclosure-application.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { createFreshness } from './freshness.ts';
import { searchObservation } from './search-context.ts';
import type {
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerUnavailable,
} from './public-filter-consumer-contract.ts';
import type { IndexedSubject } from './source.ts';
import type { TextNode } from './text.ts';
import {
  installPublicFilterCoveragePage,
  openPublicFilterCoveragePage,
  type PublicFilterCaptureWitness,
  type PublicFilterCoveragePage,
} from './public-filter-coverage-page.ts';

export type DiscoveryServingObservation = Readonly<{
  generation: number | null;
  generationState?: string;
  captureRole?: 'enrollment' | 'serving';
  witness?: PublicFilterCaptureWitness | undefined;
  remainingAtStartMs?: number;
  stage: 'allocation' | 'capture' | 'query' | 'repair' | 'capability' | 'final';
  result:
    | 'no_active_generation'
    | 'active'
    | 'captured'
    | 'progress'
    | 'settled'
    | 'queried'
    | 'preparing'
    | 'capability_changed'
    | 'published_space_reader_missing'
    | 'finished'
    | PublicFilterConsumerUnavailable['reason'];
}>;

export type DefaultDiscoverySearchConfig = DefaultPublicFilterRuntimeConfig & {
  keys: KeyRing;
  disclosure?: SearchDisclosureApplication;
  /** Real wall time for the space-entry deadlines of discovery pages, supplied by composition. */
  deadlineNow: () => number;
  spaceEntryActions?: SpaceEntryActionRuntime;
  spaceEntryFollow?: SpaceEntryFollowProducer;
  observeServing?(observation: DiscoveryServingObservation): void;
};
export type DefaultDiscoverySearch = Readonly<{
  search: DiscoverySearch;
  kinds: DiscoveryKindDirectoryRead;
  feed: DiscoveryFeedSearch;
  open: RetainedDiscoverySearch;
  close(): Promise<void>;
}>;

type SemanticDiscoveryHit = Extract<DiscoveryUnionHit, { summary: { kind: 'subject' } }>;
type EnrichedDiscoveryPage = Readonly<{
  page: DiscoveryPage;
  spaces: Awaited<ReturnType<typeof observeSearchSpaceEntries>>;
  viewer: Readonly<{ actor: AccountActor; prepared: PreparedViewerFacts }> | null;
}>;

function viewerRowKey(hit: SemanticDiscoveryHit) {
  return JSON.stringify([hit.key.owner, hit.key.kind, hit.key.route, hit.key.id]);
}

/** Publication owns the retained read until both private and public final authority have completed. */
export async function readAdmittedDiscoveryPage(
  read: Pick<RetainedDiscoveryRead, 'search' | 'finish' | 'close'>,
  assemble: (page: DiscoveryPage) => Promise<Readonly<{ page: DiscoveryPage; viewerCurrent: boolean }>>,
): Promise<DiscoveryPage> {
  try {
    const assembled = await assemble(await read.search());
    // Losing viewer authority invalidates the whole assembly, including its cursors.
    // A producer's unavailable envelope is separate: it can accompany a current public page.
    if (!assembled.viewerCurrent) throw new ProblemError('search_restart_required');
    await read.finish();
    return assembled.page;
  } finally {
    // close also settles the native execution when assembly or a final guard refuses publication.
    await read.close();
  }
}

function discoveryFollowTargets(page: DiscoveryPage) {
  const targets = page.hits.flatMap((hit) => {
    if (hit.summary.kind !== 'collection') return [];
    const card = hit.summary.value.card;
    return [
      {
        targetId: hit.key.id,
        targetType: 'collection' as const,
        source: JSON.stringify([
          card.id,
          card.sourceGeneration,
          card.revision,
          card.membershipKind,
          card.membershipKind === 'curated' ? card.orderEpoch : card.outputGeneration,
        ]),
      },
    ];
  });
  const accountTargets = page.hits.flatMap((hit) => {
    const target = hit.summary.kind === 'account' ? hit.summary.value.context?.followTarget : undefined;
    return target?.state === 'available'
      ? [{ targetId: target.id, targetType: 'subject' as const, source: target.source }]
      : [];
  });
  return [...targets, ...accountTargets];
}

async function enrichDiscoveryPage(
  config: DefaultDiscoverySearchConfig,
  principal: string,
  page: DiscoveryPage,
  context: DiscoveryReadContext,
  follows?: ViewerFollowSnapshots,
): Promise<EnrichedDiscoveryPage> {
  const languages = context.languages ?? ['en'];
  const subjects = page.hits.filter((hit): hit is SemanticDiscoveryHit => hit.summary.kind === 'subject');
  const originals = subjects.map(({ key }) => key.id);
  const figureIds = [...new Set(subjects.filter(({ summary }) => summary.value.creativeWork).map(({ key }) => key.id))];
  let prepared: PreparedViewerFacts | undefined;
  let viewerActor: AccountActor | undefined;
  let viewerFacts: ViewerFactsPage | null =
    context.actor.kind === 'anonymous'
      ? null
      : {
          state: 'unavailable',
          reason: 'currentness',
          retryable: true,
        };
  // Presentation and viewer/figure preparation own separate snapshots over the same selected IDs.
  // Both complete before the respective currentness checks and the retained population FINAL.
  const readViewerAndFigures = async () => {
    if (context.actor.kind === 'account' && principal === `account:${context.actor.accountId}`) {
      viewerActor = context.actor;
      try {
        prepared = await prepareViewerFactsForRecheck(
          { pool: config.pool, access: config.access, coLocatedHomes: true },
          viewerActor,
          subjects.map((hit) => ({ rowKey: viewerRowKey(hit), subjectId: hit.key.id }) satisfies ViewerFactInput),
          STANDARD_QUESTION_ID,
          context.deadline,
        );
      } catch (error) {
        if (!(error instanceof RangeError) || error.message !== 'Viewer facts input exceeds 16384 encoded bytes')
          throw error;
        viewerFacts = { state: 'unavailable', reason: 'response_limit', retryable: false };
        viewerActor = undefined;
      }
    }
    if (!prepared || !viewerActor)
      return { viewerFacts: null, figures: await readDiscoveryFigures(config, figureIds, context.deadline) };
    const follow = await follows?.prepare('before');
    return withBoundedReadOnlyTransaction(
      config.pool,
      context.deadline,
      async (client) => {
        const viewerFacts =
          prepared && viewerActor ? await readViewerFacts(client, viewerActor, prepared, follow) : null;
        const figures = await readPublicFigureViews(client, figureIds);
        return { viewerFacts, figures };
      },
      { deadlineError: () => new SearchUnavailableError('Search discovery read deadline expired') },
    );
  };
  const [presentationRead, snapshotRead] = await Promise.allSettled([
    prepareListPresentationFacts(
      {
        pool: config.pool,
        coLocatedHomes: true,
        access: config.access,
        actor: context.actor,
        routeKey: config.routeKey,
        deadline: context.deadline,
      },
      originals,
      { languages, workContext: true },
    ),
    readViewerAndFigures(),
  ]);
  if (presentationRead.status === 'rejected') throw presentationRead.reason;
  if (snapshotRead.status === 'rejected') throw snapshotRead.reason;
  const snapshot = snapshotRead.value;
  const spaces = await observeSearchSpaceEntries({
    page,
    actor: context.actor,
    deadline: context.deadline,
    read: (ids) => readSpaceDiscoveryEntryBatch(config, context.actor, ids, context.deadline, config.spaceEntryActions),
    follow:
      config.spaceEntryFollow ??
      spaceEntryFollowing((actor, targets, deadline) => readFollowDiscovery(config, actor, targets, deadline)),
  });
  const [finalPresentation, finalFigures] = await Promise.allSettled([
    presentationRead.value.finish(),
    figureIds.length ? readDiscoveryFigures(config, figureIds, context.deadline) : snapshot.figures,
  ]);
  if (finalPresentation.status === 'rejected') throw finalPresentation.reason;
  if (finalFigures.status === 'rejected') throw finalFigures.reason;
  const presentation = finalPresentation.value;
  if (!presentation || !isDeepStrictEqual(snapshot.figures, finalFigures.value))
    throw new ProblemError('search_restart_required');
  const facts = subjects.map((hit) => {
    const value = presentation.get(hit.key.id);
    if (!value) throw new SearchUnavailableError('Current Search facts are incomplete');
    return { rowKey: viewerRowKey(hit), subjectId: hit.key.id, facts: structuredClone(value.facts) };
  });
  if (prepared && viewerActor) viewerFacts = snapshot.viewerFacts;
  if (snapshot.figures) {
    for (const id of figureIds)
      if (!snapshot.figures.has(id)) throw new SearchUnavailableError('Current public figure is incomplete');
  }
  const contexts = boundWorkContexts(subjects.map((hit) => presentation.get(hit.key.id)?.workContext));
  const byContext = new Map(subjects.map((hit, index) => [hit.key.id, contexts[index]]));
  const bySubject = new Map(subjects.map((hit, index) => [hit.key.id, facts[index]!]));
  return {
    page: {
      ...spaces.page,
      hits: spaces.page.hits.map((hit) => {
        if (hit.summary.kind !== 'subject') return hit;
        const current = bySubject.get(hit.key.id);
        const workContext = byContext.get(hit.key.id);
        const figure = snapshot.figures?.get(hit.key.id)?.figure;
        return {
          ...hit,
          ...(current ? { facts: current.facts } : {}),
          ...(workContext ? { workContext } : {}),
          ...(figure && hit.summary.value.creativeWork ? { figure: { ...figure, scale: { ...figure.scale } } } : {}),
        };
      }),
      viewerFacts:
        viewerFacts?.state === 'current' && prepared
          ? (() => {
              const mappings = new Map(prepared.mappings.map(({ subjectId, mapping }) => [subjectId, mapping]));
              const current = {
                ...viewerFacts,
                rows: viewerFacts.rows.map((row) => {
                  const mapping = mappings.get(row.subjectId);
                  return { ...row, resolvedSubjectId: mapping?.state === 'mapped' ? mapping.terminal : row.subjectId };
                }),
              };
              return new TextEncoder().encode(JSON.stringify(current)).byteLength <= 65536
                ? current
                : { state: 'unavailable' as const, reason: 'response_limit' as const, retryable: false };
            })()
          : viewerFacts,
    },
    spaces,
    viewer: prepared && viewerActor ? { actor: viewerActor, prepared } : null,
  };
}

async function readDiscoveryFigures(config: DefaultDiscoverySearchConfig, ids: readonly string[], deadline: number) {
  if (!ids.length) return readPublicFigureViews(config.pool, ids);
  return withBoundedReadConnection(config.pool, deadline, (client) => readPublicFigureViews(client, ids), {
    deadlineError: () => new SearchUnavailableError('Search discovery read deadline expired'),
  });
}

/** Default public catalogue/Account candidates, also consumed by the home feed with its current Actor.
 * Source owns whole-population readiness. Neither a local census nor returned summaries replace it.
 */
export function createDefaultDiscoverySearch(
  config: DefaultDiscoverySearchConfig,
  producers: DiscoveryProducerEntry,
): DefaultDiscoverySearch {
  const freshness = new Map<number, ReturnType<typeof createFreshness>>();
  const runtime = createDefaultPublicFilterRuntime(config);
  const source = searchSourcePublicationApplication().publicFilterSource(config);
  const { subjects, accounts } = producers;
  const disclosureApplication =
    config.disclosure ??
    createSearchDisclosureApplication({
      analyze: (index, analyzer, texts) => analyzeInstalledMany(config.search, index, { analyzer, text: texts }),
    });
  const textDisclosures = new Map<string, ReturnType<SearchDisclosureApplication['currentText']>>();
  const currentTextMatches = (
    physicalTarget: string,
    subject: IndexedSubject,
    query: TextNode,
    incarnation: string,
  ) => {
    const key = JSON.stringify([physicalTarget, incarnation]);
    let disclosure = textDisclosures.get(key);
    if (!disclosure) disclosure = disclosureApplication.currentText(physicalTarget);
    textDisclosures.delete(key);
    textDisclosures.set(key, disclosure);
    if (textDisclosures.size > 4) textDisclosures.delete(textDisclosures.keys().next().value!);
    return disclosure.matchesText(subject, query);
  };
  let work: ReturnType<typeof createWorkClient> | undefined;
  const pending = new Set<Promise<unknown>>();
  const retained = new Set<RetainedDiscoveryRead>();
  let closed = false;
  let closing: Promise<void> | undefined;
  const open = (
    principal: Parameters<RetainedDiscoverySearch>[0],
    request: MixedDiscoveryRequest,
    context: DiscoveryReadContext,
    accountContext: true | 'verified-agent' = true,
  ): ReturnType<RetainedDiscoverySearch> => {
    if (closed) return Promise.reject(new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } }));
    request = ownDiscoveryRequest(request);
    const languages = request.languages ?? ['en'];
    request = { ...request, languages };
    context = { ...context, languages };
    const deadline = context.deadline;
    const actor = snapshotReadActor(context.actor);
    const execute = async () => {
      let operations: PublicDiscoveryConsumerOperations | undefined;
      const opening = await readDiscoveryOpening(config.pool, config.prefix, deadline);
      if (!opening) {
        config.observeServing?.({ generation: null, stage: 'allocation', result: 'no_active_generation' });
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      }
      const { scope: activeGeneration, release: current } = opening;
      if (!current) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      const generation = activeGeneration.generation;
      const observe = (
        stage: DiscoveryServingObservation['stage'],
        result: DiscoveryServingObservation['result'],
        remainingAtStartMs?: number,
      ) =>
        config.observeServing?.({
          generation,
          stage,
          result,
          ...(remainingAtStartMs === undefined ? {} : { remainingAtStartMs }),
        });
      const enrollmentOnly = activeGeneration.state !== 'active';
      observe('allocation', enrollmentOnly ? 'no_active_generation' : 'active');
      if (enrollmentOnly && (request.cursor || request.kindPage?.cursor))
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      const ownerAdapters = await resolveDiscoveryOwnerAdapters(
        producers,
        activeGeneration.metadataKinds,
        enrollmentOnly ? 'population' : undefined,
      );
      const missingKinds = activeGeneration.metadataKinds.filter((kind) => !ownerAdapters.metadataProducers[kind]);
      if (missingKinds.length) {
        observe('capability', missingKinds.includes('space') ? 'published_space_reader_missing' : 'capability_changed');
        // The engine filter is part of the immutable Source definition. Wait for
        // the admitted kinds before starting enrollment, so a temporarily unavailable
        // reader cannot start another full repair for a subset of this generation.
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      }
      const registry = await nativeDiscoveryRegistry(config.pool, config.routeKey, subjects, {
        release: current.release,
        languages,
        accountContext,
        ownerAdapters: ownerAdapters.ownerAdapters,
        accounts,
        omittedKinds: ownerAdapters.omittedKinds,
      });
      const bound = () => {
        if (!operations) throw new Error('Discovery capture or retained resume must precede consumer work');
        return operations;
      };
      const openOperations = (
        nativeContext: Parameters<typeof runtime.openDiscovery>[3],
        queried?: Parameters<typeof runtime.openDiscovery>[4],
      ) => runtime.openDiscovery(registry, activeGeneration, current.digest, nativeContext, queried, enrollmentOnly);
      const confirmCapability = async () => {
        try {
          await assertDiscoveryCapabilityBinding(config.pool, activeGeneration, ownerAdapters.metadataProducers);
        } catch (error) {
          if (error instanceof DiscoveryProducerCoverageError)
            observe(
              'capability',
              error.unsupportedKinds.includes('space') && !ownerAdapters.metadataProducers.space
                ? 'published_space_reader_missing'
                : 'capability_changed',
            );
          throw error;
        }
      };
      const consumer: PublicDiscoveryConsumerOperations = {
        capture: (input, nativeContext) => bound().capture(input, nativeContext),
        async captureDiscovery(input, nativeContext) {
          operations = await openOperations(nativeContext);
          return operations.captureDiscovery(input, nativeContext);
        },
        async queryDiscovery(queried, nativeContext, refill) {
          operations ??= await openOperations(nativeContext, queried);
          return operations.queryDiscovery(queried, nativeContext, refill);
        },
        query: (queried, nativeContext, refill) => bound().query(queried, nativeContext, refill),
        readStatus: (input, nativeContext) => bound().readStatus(input, nativeContext),
        async repairStep(job, nativeContext) {
          const result = await bound().repairStep(job, nativeContext);
          observe('repair', 'reason' in result ? result.reason : result.status);
          return result;
        },
        async closeObservation(queried, nativeContext) {
          // A rejected retained generation has not opened a factory in this request.
          if (operations) await operations.closeObservation(queried, nativeContext);
        },
        close: () => runtime.close(),
      };
      installPublicFilterCoveragePage(consumer, (nativeContext) => {
        let page: Promise<PublicFilterCoveragePage> | undefined;
        let completed: Parameters<PublicFilterCoveragePage['queryDiscovery']>[0] | undefined;
        const open = (queried?: Parameters<typeof runtime.openDiscovery>[4]) =>
          (page ??= (async () => {
            operations ??= await openOperations(nativeContext, queried);
            return openPublicFilterCoveragePage(operations, nativeContext);
          })());
        return {
          async capture(plan, snapshot, reserveFirstWindow) {
            const native = await open();
            const result = await native.capture(plan, snapshot, reserveFirstWindow);
            config.observeServing?.({
              generation,
              generationState: activeGeneration.state,
              stage: 'capture',
              result: 'reason' in result ? result.reason : result.status,
              captureRole: enrollmentOnly ? 'enrollment' : 'serving',
              witness: native.captureWitness?.(),
            });
            return result;
          },
          query: async (queried, refill, settlement) => (await open(queried)).query(queried, refill, settlement),
          async queryDiscovery(queried, refill, settlement) {
            const result = await (await open(queried)).queryDiscovery(queried, refill, settlement);
            if (result.status === 'queried') completed = result.queried;
            observe('query', 'reason' in result ? result.reason : result.status);
            return result;
          },
          consume: async (...args) => (await open()).consume(...args),
          async finish(releaseContinued, exhausted) {
            if (!page) throw new Error('Native page was not opened');
            const native = await page;
            const remaining = config.observeServing ? nativeContext.deadline - config.deadlineNow() : undefined;
            try {
              await native.finish(releaseContinued, exhausted);
            } catch (error) {
              if (config.observeServing) observe('final', native.failure(error).reason, remaining);
              throw error;
            }
            await confirmCapability();
            observe('final', 'finished', remaining);
          },
          async closeExhausted() {
            if (!page || !completed) throw new Error('Native observation was not queried');
            const native = await page;
            if (native.closeExhausted) return native.closeExhausted();
            await native.dispose();
            await consumer.closeObservation(completed, nativeContext);
          },
          async dispose() {
            if (page) await (await page).dispose();
          },
          failure(error) {
            // The public discovery boundary translates native refusal after
            // this lazy wrapper has disposed its original resource owner.
            throw error;
          },
        };
      });
      const readCurrentAsOf = async (physical: { physicalTarget: string; incarnation: string }) => {
        if (
          physical.physicalTarget !== discoveryIndexName(config.prefix, generation) ||
          physical.incarnation !== activeGeneration.uuid
        )
          throw new ProblemError('search_restart_required');
        await confirmCapability();
        let reader = freshness.get(generation);
        if (!reader) reader = createFreshness(config.pool, discoveryConsumer(config.prefix, generation));
        // Keep the live and retained generations coalesced while requests overlap an alias change.
        freshness.delete(generation);
        freshness.set(generation, reader);
        if (freshness.size > 4) {
          const oldest = freshness.keys().next();
          if (!oldest.done) freshness.delete(oldest.value);
        }
        return searchObservation(await reader.current());
      };
      const read = await createRetainedDiscoverySearch({
        disclosure: disclosureApplication,
        consumer,
        source,
        keys: config.keys,
        prepareConceptFilter: (input) =>
          prepareConceptDiscoveryFilter(
            {
              ...input,
              pool: config.pool,
              prefix: config.prefix,
              routeKey: config.routeKey,
              now: () => config.clock().getTime(),
            },
            disclosureApplication,
          ),
        now: () => config.clock().getTime(),
        resolve: async () => ({ ...current, registry }),
        currentTextMatches,
        currentTextProjection: 'terms',
        async prepare(job) {
          // Enqueue on the existing durable default-worker path. No executor is launched by a request.
          work ??= createWorkClient(config.pool.options.connectionString ?? '', config.pool);
          await createPublicPreparationStore(config.pool, await work, config.prefix).retain(
            { kind: 'repair', key: JSON.stringify(job), job },
            Date.now() + 24 * 60 * 60 * 1000,
          );
        },
        asOf: (queried) => readCurrentAsOf(queried.consumer),
        terminalAsOf: readCurrentAsOf,
        ...(runtime.readTerminalDiscovery && !enrollmentOnly
          ? {
              readTerminal: (plan, pinnedBootstrap) =>
                runtime.readTerminalDiscovery!(
                  plan,
                  registry,
                  activeGeneration,
                  { digest: current.digest, release: current.release },
                  { deadline },
                  pinnedBootstrap,
                ),
            }
          : {}),
      })(principal, request, {
        ...context,
        deadline,
        actor,
        access: config.access,
        descriptions: request.descriptions === true,
      });
      const wrapped: RetainedDiscoveryRead = Object.freeze({
        search: () => read.search(),
        currentPrimaryCandidates: (keys) => read.currentPrimaryCandidates(keys),
        currentSelectedCandidates: (keys) => read.currentSelectedCandidates(keys),
        finish: () => read.finish(),
        async close() {
          try {
            await read.close();
          } finally {
            retained.delete(wrapped);
          }
        },
      });
      retained.add(wrapped);
      return wrapped;
    };
    const operation = execute().catch((error: unknown) => {
      if (error instanceof ProblemError || error instanceof SearchOperationError) throw error;
      if (error instanceof CollectionDiscoveryReadinessError) throw error;
      throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
    });
    pending.add(operation);
    void operation.finally(() => pending.delete(operation)).catch(() => {});
    return operation;
  };
  const revalidateAccounts = async (
    page: DiscoveryPage,
    context: DiscoveryReadContext,
    accountContext: true | 'verified-agent' = true,
  ) => {
    const accounts = page.hits.filter((hit) => hit.summary.kind === 'account');
    if (!accounts.length) return;
    const current = await readAccountDiscoverySummaries(
      { ...config, actor: { kind: 'anonymous' }, deadline: context.deadline },
      accounts.map((hit) => hit.key.id),
      { languages: context.languages ?? ['en'], context: accountContext },
    );
    if (accounts.some((hit) => !isDeepStrictEqual(hit.summary.value, current.get(hit.key.id))))
      throw new ProblemError('search_restart_required');
  };
  const feed: DiscoveryFeedSearch = (principal, inputRequest, inputContext) => {
    const request = ownDiscoveryRequest(inputRequest);
    const context = {
      ...inputContext,
      actor: snapshotReadActor(inputContext.actor),
      languages: request.languages ?? ['en'],
    };
    const operation = (async () => {
      const read = await open(principal, request, context, 'verified-agent');
      const reviewsFor = (page: DiscoveryPage) =>
        prepareSearchReviewContexts({ ...config, tokens: config.keys }, page, context);
      try {
        const initial = await read.search();
        // Content composes viewer data and uses the current Review witness for qualification.
        const [reviews, accounts] = await Promise.allSettled([
          reviewsFor(initial),
          revalidateAccounts(initial, context, 'verified-agent'),
        ]);
        if (reviews.status === 'rejected') throw reviews.reason;
        if (accounts.status === 'rejected') throw accounts.reason;
        const page = await reviews.value.finish(initial);
        let currentFailure: unknown;
        return {
          page,
          async current(keys: Parameters<typeof read.currentSelectedCandidates>[0]) {
            try {
              const selected = await read.currentSelectedCandidates(keys);
              const current = { ...initial, hits: selected.flatMap((hit) => (hit ? [hit] : [])) };
              const confirmed = await (await reviewsFor(current)).finish(current);
              let index = 0;
              return selected.map((hit) => (hit ? confirmed.hits[index++] : undefined));
            } catch (error) {
              currentFailure = error;
              throw error;
            }
          },
          finish: () => read.finish(),
          async close() {
            try {
              await read.close();
            } catch (error) {
              if (error !== currentFailure) throw error;
            }
          },
        };
      } catch (error) {
        await read.close();
        if (
          error instanceof ProblemError ||
          error instanceof SearchOperationError ||
          error instanceof CollectionDiscoveryReadinessError
        )
          throw error;
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      }
    })();
    pending.add(operation);
    void operation.finally(() => pending.delete(operation)).catch(() => {});
    return operation;
  };
  const search: DiscoverySearch = (...args) => {
    const [principal, inputRequest, inputContext] = args;
    const ownedRequest = ownDiscoveryRequest(inputRequest);
    const languages = ownedRequest.languages ?? ['en'];
    const request = { ...ownedRequest, languages };
    const context = { ...inputContext, languages };
    const operation = (async () => {
      const read = await open(principal, request, context);
      return readAdmittedDiscoveryPage(read, async (page) => {
        try {
          const reviews = await prepareSearchReviewContexts({ ...config, tokens: config.keys }, page, context);
          const allTargets = discoveryFollowTargets(page);
          const validTargets = new Set(allTargets.map((target) => target.targetId)).size === allTargets.length;
          const sharedFollows =
            validTargets && context.actor.kind === 'account' && principal === `account:${context.actor.accountId}`
              ? prepareViewerFollowSnapshots(config, context.actor, allTargets, context.deadline)
              : undefined;
          const enriched = await enrichDiscoveryPage(
            config,
            principal,
            page,
            {
              ...context,
              descriptions: request.descriptions === true,
            },
            sharedFollows,
          );
          // Enrichment only adds presentation fields to the already disclosed hits above.
          const follows = sharedFollows?.observed()
            ? undefined
            : validTargets
              ? await readFollowDiscovery(config, context.actor, allTargets, context.deadline)
              : { state: 'unavailable' as const, reason: 'native' as const };
          if (!(await enriched.spaces.finish())) throw new ProblemError('search_restart_required');
          const reviewedPage = await reviews.finish(enriched.page);
          const viewerCurrent =
            !enriched.viewer ||
            (await viewerFactsCurrent(
              { pool: config.pool, access: config.access, coLocatedHomes: true },
              enriched.viewer.actor,
              enriched.viewer.prepared,
              context.deadline,
              follows ? undefined : sharedFollows,
            ));
          // The public target must still have the same current Account context after both private observations.
          await revalidateAccounts(enriched.page, context);
          const followPage = follows ?? sharedFollows!.result();
          const collectionFollows =
            followPage.state === 'current'
              ? { ...followPage, rows: followPage.rows.filter((row) => row.targetType === 'collection') }
              : followPage;
          const accountFollows =
            followPage.state === 'current'
              ? { ...followPage, rows: followPage.rows.filter((row) => row.targetType === 'subject') }
              : followPage;
          return { page: { ...reviewedPage, collectionFollows, accountFollows }, viewerCurrent };
        } catch (error) {
          if (
            error instanceof ProblemError ||
            error instanceof SearchOperationError ||
            error instanceof CollectionDiscoveryReadinessError
          )
            throw error;
          throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
        }
      });
    })();
    pending.add(operation);
    void operation.finally(() => pending.delete(operation)).catch(() => {});
    return operation;
  };
  const directory = createDiscoveryKindDirectory(config, producers);
  return {
    search,
    kinds(...args) {
      if (closed) throw new ProblemError('index_not_ready');
      const operation = directory(...args);
      pending.add(operation);
      void operation.finally(() => pending.delete(operation)).catch(() => {});
      return operation;
    },
    feed,
    open,
    close() {
      closed = true;
      return (closing ??= (async () => {
        await Promise.allSettled([...pending]);
        try {
          await Promise.allSettled([...retained].map((read) => read.close()));
          await runtime.close();
        } finally {
          if (work) await (await work).close();
        }
      })());
    },
  };
}

import { readAccountDiscoverySummaries } from '../access/account-discovery-source.ts';
import { prepareSearchReviewContexts } from './review-context.ts';
import { boundWorkContexts } from './work-context.ts';
import { readFollowDiscovery } from '../library/follow-discovery.ts';
import { readSpaceDiscoveryEntryBatch, type SpaceEntryActionRuntime } from '../community/space-discovery-entry.ts';
import { observeSearchSpaceEntries, spaceEntryFollowing, type SpaceEntryFollowProducer } from './space-entry.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ProblemError } from '../http/problem-error.ts';
import { isDeepStrictEqual } from 'node:util';
import { searchSourcePublicationApplication } from './source-publication-application.ts';
import { createWorkClient } from '../work/client.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { openBookListPresentationOnSummary, prepareListPresentationFacts } from '../semantic/copy-work-application.ts';
import type { CopyWorkListOpening } from '../semantic/copy-work-reader-port.ts';
import { readBookPageSummaries } from './native-bindings.ts';
import {
  prepareViewerFactsForRecheck,
  readViewerFacts,
  viewerFactsCurrent,
  type ViewerFactInput,
  type ViewerFactsPage,
  type PreparedViewerFacts,
} from '../library/index.ts';
import { observePublicFigureViews, readPublicFigureViews } from '../rating/public-figure-http.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import {
  prepareReadDecisions,
  snapshotReadActor,
  type AccessClient,
  type AccountActor,
  type ReadDecisions,
} from '../request/access.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { nativeDiscoveryRegistry } from './account-discovery.ts';
import {
  readBookDiscoveryScope,
  readDiscoveryPreparationScope,
  readDiscoveryScope,
  resolveDiscoveryOwnerAdapters,
  resolveFirstBookDiscoveryOwners,
  type BookRankGrantHint,
} from './discovery-owner-registry.ts';
import { CollectionDiscoveryReadinessError } from './collection-discovery.ts';
import type {
  DiscoveryFeedSearch,
  DiscoveryPage,
  DiscoveryProducerEntry,
  DiscoveryReadContext,
  DiscoveryUnionHit,
  MixedDiscoveryRequest,
} from './index.ts';
import type { DiscoveryConsumerCaptureInput } from './discovery-api.ts';
import {
  createRetainedDiscoverySearch,
  type DiscoverySearch,
  type BookRankWindowCursor,
  type RankedBookWindow,
  type RetainedDiscoveryRead,
  type RetainedDiscoverySearch,
} from './discovery-service.ts';
import type { DiscoverySubjectRefusal } from './discovery-current.ts';
import {
  openPreparedBookCardPage,
  type BookCardPublicationReader,
  type PreparedBookCardOpening,
} from './book-card-opening.ts';
import { prepareConceptDiscoveryFilter } from './concept-discovery.ts';
import { isBookViewRequest, ownDiscoveryRequest } from './discovery-request.ts';
import { defaultHomeDiscoveryPlan } from './discovery-candidate-coverage.ts';
import { compileDiscoveryCapture, compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import {
  decodeHomeViewCursor,
  encodeHomeViewCursor,
  readHomeViewPage,
  readPublishedHomeView,
} from './home-ordered-view.ts';
import { createHomeOrderBudget } from './home-order-budget.ts';
import {
  createDefaultPublicFilterRuntime,
  searchBeforeDeadline,
  type DefaultPublicFilterRuntimeConfig,
} from './public-runtime.ts';
import { createDiscoveryKindDirectory, type DiscoveryKindDirectoryRead } from './discovery-kind-directory.ts';
import { createPublicPreparationStore } from './public-preparation-store.ts';
import {
  discoveryAliasMatches,
  discoveryConsumer,
  DiscoveryProducerCoverageError,
  assertDiscoveryCapabilityBinding,
} from './generations.ts';
import { discoveryIndexName } from './indices.ts';
import { createSearchDisclosureApplication } from './disclosure-application.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import type { SearchDisclosureApplication } from './disclosure-application.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { createFreshness } from './freshness.ts';
import { createBookOwnerReadiness } from './book-owner-readiness.ts';
import type { AdmissionYield } from '../http/admission.ts';
import type { StockBookRankBorrow } from './stock-book-rank-window.ts';
import { searchObservation } from './search-context.ts';
import type {
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import {
  BookCardPresentationStale,
  BookSnapshotMiss,
  installPublicFilterCoveragePage,
  openPublicFilterCoveragePage,
  type BookPageDisclosureCheck,
  type BookPagePresentationClose,
  type PublicFilterCaptureWitness,
  type PublicFilterCoveragePage,
  type BookFirstWindowSelection,
} from './public-filter-coverage-page.ts';
import type { PublicFilterProjectionMeaning, PublicFilterSource } from '../semantic/public-filter-source-contract.ts';
import { BookAnchorSelectionPending } from './source.ts';

export type DiscoveryServingObservation = Readonly<{
  generation: number | null;
  generationState?: string;
  captureRole?: 'enrollment' | 'serving';
  witness?: PublicFilterCaptureWitness | undefined;
  homeCost?: ReturnType<ReturnType<typeof createHomeOrderBudget>['observedCost']>;
  remainingAtStartMs?: number;
  stage: 'allocation' | 'capture' | 'query' | 'current' | 'presentation' | 'repair' | 'capability' | 'final';
  result:
    | 'no_active_generation'
    | 'active'
    | 'book-view'
    | 'captured'
    | 'progress'
    | 'settled'
    | 'queried'
    | 'preparing'
    | 'capability_changed'
    | 'published_space_reader_missing'
    | 'book_cards_opened'
    | 'book_cards_recovering'
    | 'book_snapshot_closed'
    | 'list_facts_changed'
    | 'public_figures_changed'
    | 'finished'
    | ProblemError['code']
    | DiscoverySubjectRefusal
    | PublicFilterConsumerUnavailable['reason'];
}>;

export type DefaultDiscoverySearchConfig = DefaultPublicFilterRuntimeConfig & {
  keys: KeyRing;
  disclosure?: SearchDisclosureApplication;
  /** Real wall time for the space-entry deadlines of discovery pages, supplied by composition. */
  deadlineNow: () => number;
  spaceEntryActions?: SpaceEntryActionRuntime;
  spaceEntryFollow?: SpaceEntryFollowProducer;
  bookCardPublications?: BookCardPublicationReader;
  homeOrderedView?: true;
  signedBookRank?: true;
  readBookRankWindow?(
    input: Readonly<{
      plan: DiscoveryConsumerCaptureInput;
      registry: Awaited<ReturnType<typeof nativeDiscoveryRegistry>>;
      target: NonNullable<NonNullable<Awaited<ReturnType<typeof readBookDiscoveryScope>>>['scope']>;
      meaning: PublicFilterProjectionMeaning & { head: number };
      source: PublicFilterSource;
      subjects: DiscoveryProducerEntry['subjects'];
      deadline: number;
      rankGrantHint?: BookRankGrantHint | null;
      waitForRank?: AdmissionYield;
      signal?: AbortSignal;
      resume?: BookRankWindowCursor;
      stockFirst?: StockBookRankBorrow;
    }>,
  ): Promise<RankedBookWindow | undefined>;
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
type DiscoveryReadWithBookPresentation = RetainedDiscoveryRead & {
  installBookPresentation?: (prepare: BookPagePresentationClose) => void;
};
type EnrichedDiscoveryPage = Readonly<{
  page: DiscoveryPage;
  spaces: Awaited<ReturnType<typeof observeSearchSpaceEntries>>;
  viewer: Readonly<{ actor: AccountActor; prepared: PreparedViewerFacts }> | null;
}>;
type BookListOpening = Readonly<{
  kind: 'stock';
  ids: readonly string[];
  open: CopyWorkListOpening;
  figureIds: readonly string[];
  figures: Awaited<ReturnType<typeof readPublicFigureViews>>;
}>;
type BookPresentationOpening =
  | BookListOpening
  | PreparedBookCardOpening
  | { kind: 'closed'; afterFinish(page: DiscoveryPage): DiscoveryPage };

function viewerRowKey(hit: SemanticDiscoveryHit) {
  return JSON.stringify([hit.key.owner, hit.key.kind, hit.key.route, hit.key.id]);
}

/** Publication owns the retained read until both private and public final authority have completed. */
export async function readAdmittedDiscoveryPage(
  read: Pick<RetainedDiscoveryRead, 'search' | 'finish' | 'close'>,
  assemble: (page: DiscoveryPage) => Promise<
    Readonly<{
      page: DiscoveryPage;
      viewerCurrent: boolean;
      afterFinish?(page: DiscoveryPage): DiscoveryPage;
    }>
  >,
): Promise<DiscoveryPage> {
  try {
    const assembled = await assemble(await read.search());
    // Losing viewer authority invalidates the whole assembly, including its cursors.
    // A producer's unavailable envelope is separate: it can accompany a current public page.
    if (!assembled.viewerCurrent) throw new ProblemError('search_restart_required');
    await read.finish();
    return assembled.afterFinish ? assembled.afterFinish(assembled.page) : assembled.page;
  } finally {
    // close also settles the native execution when assembly or a final guard refuses publication.
    await read.close();
  }
}

async function enrichDiscoveryPage(
  config: DefaultDiscoverySearchConfig,
  principal: string,
  page: DiscoveryPage,
  context: DiscoveryReadContext,
  installBookPresentation?: DiscoveryReadWithBookPresentation['installBookPresentation'],
  bookListOpening?: BookListOpening,
): Promise<EnrichedDiscoveryPage> {
  const languages = context.languages ?? ['en'];
  const subjects = page.hits.filter((hit): hit is SemanticDiscoveryHit => hit.summary.kind === 'subject');
  const originals = subjects.map(({ key }) => key.id);
  const figureIds = [...new Set(subjects.filter(({ summary }) => summary.value.creativeWork).map(({ key }) => key.id))];
  const bookPage =
    context.actor.kind === 'anonymous' &&
    subjects.length === page.hits.length &&
    subjects.every(({ key }) => key.kind === 'schema:Book');
  const sharedOpening =
    bookPage && bookListOpening && isDeepStrictEqual(bookListOpening.ids, originals) ? bookListOpening : undefined;
  const preparePresentation =
    sharedOpening?.open ??
    (() =>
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
      ));
  const observeFigures = () => observePublicFigureViews(config.pool, figureIds, context.deadline);
  let guestFigures: Awaited<ReturnType<typeof observeFigures>> | undefined;
  let visit: Awaited<ReturnType<typeof preparePresentation>>;
  if (bookPage && figureIds.length > 0) {
    // Both openings use the selected Book IDs. Drain both before any closing observation or refusal.
    const readOpeningFigures = () =>
      sharedOpening && isDeepStrictEqual(sharedOpening.figureIds, figureIds)
        ? Promise.resolve(sharedOpening.figures)
        : observeFigures();
    const [presentation, rating] = await Promise.allSettled([preparePresentation(), readOpeningFigures()]);
    if (presentation.status === 'rejected') throw presentation.reason;
    if (rating.status === 'rejected') throw rating.reason;
    visit = presentation.value;
    guestFigures = rating.value;
  } else visit = await preparePresentation();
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
  const viewer = prepared && viewerActor ? { actor: viewerActor, prepared } : null;
  const snapshot = viewer
    ? await withBoundedReadOnlyTransaction(
        config.pool,
        context.deadline,
        async (client) => {
          const viewerFacts = await readViewerFacts(client, viewer.actor, viewer.prepared);
          return { viewerFacts, figures: await readPublicFigureViews(client, figureIds) };
        },
        { deadlineError: () => new SearchUnavailableError('Search discovery read deadline expired') },
      )
    : { viewerFacts: null, figures: guestFigures === undefined ? await observeFigures() : guestFigures };
  if (viewer) viewerFacts = snapshot.viewerFacts;
  const { figures } = snapshot;
  if (figures) {
    for (const id of figureIds)
      if (!figures.has(id)) throw new SearchUnavailableError('Current public figure is incomplete');
  }
  const spaces = await observeSearchSpaceEntries({
    page,
    actor: context.actor,
    deadline: context.deadline,
    read: (ids) => readSpaceDiscoveryEntryBatch(config, context.actor, ids, context.deadline, config.spaceEntryActions),
    follow:
      config.spaceEntryFollow ??
      spaceEntryFollowing((actor, targets, deadline) => readFollowDiscovery(config, actor, targets, deadline)),
  });
  const finishPresentation = async () => {
    const presentation = await visit.finish();
    if (!presentation) {
      config.observeServing?.({ generation: null, stage: 'presentation', result: 'list_facts_changed' });
      throw new ProblemError('search_restart_required');
    }
    return presentation;
  };
  const finishFigures = async (client?: AccessClient) => {
    if (!figureIds.length) return;
    const current = client ? await readPublicFigureViews(client, figureIds) : await observeFigures();
    if (!isDeepStrictEqual(figures, current)) {
      config.observeServing?.({ generation: null, stage: 'presentation', result: 'public_figures_changed' });
      throw new ProblemError('search_restart_required');
    }
  };
  let presentation: Awaited<ReturnType<typeof finishPresentation>>;
  if (guestFigures !== undefined && installBookPresentation && visit.nativeClose) {
    const close = visit.nativeClose();
    installBookPresentation(async () => {
      const current = await close.prepare();
      return async (client) => {
        if (!(await current(client))) {
          config.observeServing?.({ generation: null, stage: 'presentation', result: 'list_facts_changed' });
          throw new ProblemError('search_restart_required');
        }
        await finishFigures(client);
      };
    });
    presentation = close.provisional;
  } else if (guestFigures !== undefined) {
    // Both openings have settled. The independent owner checks must both settle before native FINAL.
    const [cards, rating] = await Promise.allSettled([finishPresentation(), finishFigures()]);
    if (cards.status === 'rejected') throw cards.reason;
    if (rating.status === 'rejected') throw rating.reason;
    presentation = cards.value;
  } else {
    presentation = await finishPresentation();
  }
  const facts = subjects.map((hit) => {
    const value = presentation.get(hit.key.id);
    if (!value) throw new SearchUnavailableError('Current Search facts are incomplete');
    return { rowKey: viewerRowKey(hit), subjectId: hit.key.id, facts: structuredClone(value.facts) };
  });
  const contexts = boundWorkContexts(subjects.map((hit) => presentation.get(hit.key.id)?.workContext));
  const byContext = new Map(subjects.map((hit, index) => [hit.key.id, contexts[index]]));
  const bySubject = new Map(subjects.map((hit, index) => [hit.key.id, facts[index]!]));
  const enriched: EnrichedDiscoveryPage = {
    page: {
      ...spaces.page,
      hits: spaces.page.hits.map((hit) => {
        if (hit.summary.kind !== 'subject') return hit;
        const current = bySubject.get(hit.key.id);
        const workContext = byContext.get(hit.key.id);
        const figure = figures?.get(hit.key.id)?.figure;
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
    viewer,
  };
  if (guestFigures === undefined) await finishFigures();
  return enriched;
}

/** Default public catalogue/Account candidates, also consumed by the home feed with its current Actor.
 * Source owns whole-population readiness. Neither a local census nor returned summaries replace it.
 */
export function createDefaultDiscoverySearch(
  config: DefaultDiscoverySearchConfig,
  producers: DiscoveryProducerEntry,
): DefaultDiscoverySearch {
  let retainedBookTextIncarnation: string | undefined;
  const freshness = new Map<number, ReturnType<typeof createFreshness>>();
  const registries = new Map<
    true | 'verified-agent',
    {
      release: NonNullable<Awaited<ReturnType<typeof readDiscoveryPreparationScope>>>['release'];
      languages: readonly string[];
      registry: Awaited<ReturnType<typeof nativeDiscoveryRegistry>>;
    }
  >();
  const runtime = createDefaultPublicFilterRuntime(config);
  const source = searchSourcePublicationApplication().publicFilterSource(config);
  const { subjects, accounts } = producers;
  const disclosureApplication =
    config.disclosure ??
    createSearchDisclosureApplication({
      analyze: (index, analyzer, texts, options) =>
        analyzeInstalledMany(config.search, index, { analyzer, text: texts }, options),
    });
  const firstBookOwners = createBookOwnerReadiness((kinds) => resolveFirstBookDiscoveryOwners(producers, kinds));
  const retainedBookOwners = createBookOwnerReadiness((kinds) =>
    resolveDiscoveryOwnerAdapters(producers, kinds, 'population', 'overlap'),
  );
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
    observeBookListOpening?: (value: BookPresentationOpening | undefined) => void,
  ): Promise<DiscoveryReadWithBookPresentation> => {
    if (closed) return Promise.reject(new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } }));
    const languages = request.languages ?? ['en'];
    context = { ...context, languages };
    const deadline = context.deadline;
    const actor = snapshotReadActor(context.actor);
    const execute = async () => {
      let operations: PublicDiscoveryConsumerOperations | undefined;
      const bookRequest = isBookViewRequest(request);
      const current = bookRequest
        ? await readBookDiscoveryScope(
            config.pool,
            config.prefix,
            deadline,
            config.signedBookRank === true &&
              actor.kind === 'anonymous' &&
              context.bookDisclosure !== undefined &&
              !request.cursor &&
              !request.kindPage?.cursor,
          )
        : await readDiscoveryPreparationScope(config.pool, config.prefix, deadline);
      if (!current) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      const bookSelection = bookRequest ? current : undefined;
      const book = bookSelection?.scope;
      const activeGeneration = bookRequest
        ? (book ?? (await readDiscoveryScope(config.pool, config.prefix, deadline, 'preparation')))
        : current.scope;
      if (!activeGeneration) {
        config.observeServing?.({ generation: null, stage: 'allocation', result: 'no_active_generation' });
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      }
      const mountedBookDisclosure = book && actor.kind === 'anonymous' ? context.bookDisclosure : undefined;
      let bookPresentation: BookPagePresentationClose | undefined;
      let bookCandidates: readonly BookPageDisclosureCheck[] = [];
      function closingBookPage(): BookPagePresentationClose | undefined {
        const presentation = bookPresentation;
        if (!bookCandidates.length) return presentation;
        const close: BookPagePresentationClose = async () => {
          const present = await presentation?.();
          return async (client, confirmOriginalAnchors, activation, identityClose) => {
            for (const current of bookCandidates)
              await current(client, confirmOriginalAnchors, activation, identityClose);
            await present?.(client, confirmOriginalAnchors, activation, identityClose);
          };
        };
        if (presentation?.recover) close.recover = presentation.recover;
        return close;
      }
      const { generation, uuid } = activeGeneration;
      const textTarget = discoveryIndexName(config.prefix, generation);
      let textDisclosure: ReturnType<SearchDisclosureApplication['currentTextForIncarnation']> | undefined;
      type BookPageSnapshot = {
        client: AccessClient;
        decisions: Promise<ReadDecisions>;
        text: ReturnType<ReturnType<typeof currentText>['prepareTextQuery']>;
        opening?: PreparedBookCardOpening;
      };
      let bookSnapshot: BookPageSnapshot | undefined;
      function currentText(target: string) {
        if (target !== textTarget) throw new ProblemError('search_restart_required');
        return (textDisclosure ??= disclosureApplication.currentTextForIncarnation(target, uuid, () => deadline))
          .matcher;
      }
      async function prepareBookSnapshot(target: string, query: import('./text.ts').TextNode) {
        const text = currentText(target).prepareTextQuery(query);
        const decisions = prepareReadDecisions(context.access, {
          actor,
          actions: new Set(['subject:read']),
          context: { pool: config.pool, deadline },
        });
        const [literal, access] = await Promise.allSettled([text.prepareLiterals(), decisions]);
        if (literal.status === 'rejected') throw literal.reason;
        if (access.status === 'rejected') throw access.reason;
        return async <T extends { hits: readonly DiscoveryUnionHit[] }>(
          client: AccessClient,
          select: () => Promise<T>,
        ) => {
          const snapshot: BookPageSnapshot = { client, text, decisions };
          bookSnapshot = snapshot;
          try {
            const value = await select();
            if (!snapshot.opening) throw new BookSnapshotMiss();
            const presentation = snapshot.opening.stage(value.hits);
            return { value, presentation: await presentation.close(), afterFinish: presentation.afterFinish };
          } finally {
            bookSnapshot = undefined;
          }
        };
      }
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
      const enrollmentOnly = !book && activeGeneration.state !== 'active';
      observe('allocation', book ? 'book-view' : enrollmentOnly ? 'no_active_generation' : 'active');
      if (enrollmentOnly && (request.cursor || request.kindPage?.cursor))
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      const firstBook = book && !request.cursor && !request.kindPage?.cursor;
      const ownerAdmission = actor.kind === 'anonymous' ? context.bookOwnerAdmission : undefined;
      const sharedOpening =
        ownerAdmission &&
        book &&
        bookSelection &&
        book.metadataKinds.includes('review') &&
        producers.metadataProducers.review?.pageCapabilityWitness === 'none';
      const ownerAdapters = sharedOpening
        ? await (firstBook ? firstBookOwners : retainedBookOwners).observe(
            JSON.stringify([
              generation,
              book.uuid,
              book.incarnation,
              current.digest,
              bookSelection.head,
              book.metadataKinds,
            ]),
            book.metadataKinds,
            ownerAdmission,
          )
        : firstBook
          ? await resolveFirstBookDiscoveryOwners(producers, book.metadataKinds)
          : await resolveDiscoveryOwnerAdapters(
              producers,
              activeGeneration.metadataKinds,
              enrollmentOnly || book ? 'population' : undefined,
              book ? 'overlap' : undefined,
            );
      const missingKinds = activeGeneration.metadataKinds.filter((kind) => !ownerAdapters.metadataProducers[kind]);
      if (missingKinds.length) {
        observe('capability', missingKinds.includes('space') ? 'published_space_reader_missing' : 'capability_changed');
        // The engine filter is part of the immutable Source definition. Wait for
        // the admitted kinds before starting enrollment, so a temporarily unavailable
        // reader cannot start another full repair for a subset of this generation.
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      }
      // Reuse immutable dispatch metadata only after observing the current owners.
      const previous = registries.get(accountContext);
      const omittedKinds = 'omittedKinds' in ownerAdapters ? ownerAdapters.omittedKinds : undefined;
      let registry: Awaited<ReturnType<typeof nativeDiscoveryRegistry>>;
      if (
        previous?.release === current.release &&
        isDeepStrictEqual(previous.languages, languages) &&
        isDeepStrictEqual(previous.registry.ownerAdapters, ownerAdapters.ownerAdapters) &&
        isDeepStrictEqual(previous.registry.omittedKinds ?? [], omittedKinds ?? [])
      ) {
        registry = previous.registry;
      } else {
        const registryLanguages = [...languages];
        registry = await nativeDiscoveryRegistry(config.pool, config.routeKey, subjects, {
          release: current.release,
          languages: registryLanguages,
          accountContext,
          ownerAdapters: ownerAdapters.ownerAdapters,
          accounts,
          ...(omittedKinds && { omittedKinds }),
        });
        registries.set(accountContext, { release: current.release, languages: registryLanguages, registry });
      }
      const bound = () => {
        if (!operations) throw new Error('Discovery capture or retained resume must precede consumer work');
        return operations;
      };
      const openOperations = (
        nativeContext: Parameters<typeof runtime.openDiscovery>[3],
        queried?: Parameters<typeof runtime.openDiscovery>[4],
      ) =>
        runtime.openDiscovery(
          registry,
          activeGeneration,
          current.digest,
          nativeContext,
          queried,
          book ? 'book-view' : enrollmentOnly ? 'enrollment' : 'shared',
          bookSelection,
        );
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
        let closedFirstWindow = false;
        let opened: PublicFilterCoveragePage | undefined;
        const open = (queried?: Parameters<typeof runtime.openDiscovery>[4]) =>
          (page ??= (async () => {
            operations ??= await openOperations(nativeContext, queried);
            opened = openPublicFilterCoveragePage(operations, nativeContext);
            return opened;
          })());
        const capture = async (
          plan: Parameters<PublicFilterCoveragePage['capture']>[0],
          snapshot: 'pit' | 'prepared',
          selected = false,
        ) => {
          const native = await open();
          const result = await (selected && native.captureBookFirstWindow
            ? native.captureBookFirstWindow(
                plan,
                firstBook && ownerAdmission
                  ? (delayMs) =>
                      ownerAdmission.wait(() => Bun.sleep(delayMs), {
                        reserveReturn: true,
                        ifUnfunded: () => Promise.resolve(),
                      })
                  : undefined,
                context.bookStockRank?.kind === 'open' ? context.bookStockRank.members : undefined,
              )
            : native.capture(plan, snapshot));
          config.observeServing?.({
            generation,
            generationState: activeGeneration.state,
            stage: 'capture',
            result: 'reason' in result ? result.reason : result.status,
            captureRole: enrollmentOnly ? 'enrollment' : 'serving',
            witness: native.captureWitness?.(),
          });
          return result;
        };
        return {
          capture,
          query: async (queried, refill) => (await open(queried)).query(queried, refill),
          async queryDiscovery(queried, refill) {
            const result = await (await open(queried)).queryDiscovery(queried, refill);
            observe('query', 'reason' in result ? result.reason : result.status);
            return result;
          },
          ...(mountedBookDisclosure && {
            captureBookFirstWindow: (plan: Parameters<PublicFilterCoveragePage['capture']>[0]) =>
              capture(plan, 'pit', true),
            async queryBookFirstWindow(
              queried: PublicFilterQueriedObservation,
              select?: Parameters<NonNullable<PublicFilterCoveragePage['queryBookFirstWindow']>>[1],
            ) {
              const native = await open(queried);
              let afterFinish: ((page: DiscoveryPage) => DiscoveryPage) | undefined;
              let observedQuery = false;
              const selection: BookFirstWindowSelection | undefined =
                select &&
                observeBookListOpening &&
                config.bookCardPublications &&
                config.readBookRankWindow &&
                uuid === retainedBookTextIncarnation
                  ? {
                      checkDisclosure: mountedBookDisclosure.check,
                      async prepare() {
                        const snapshot = await prepareBookSnapshot(textTarget, select.text);
                        return async (client, window) => {
                          observe('query', 'queried');
                          observedQuery = true;
                          const selected = await snapshot(client, () => select.select(window));
                          afterFinish = selected.afterFinish;
                          return { ...selected.value, presentation: selected.presentation };
                        };
                      },
                    }
                  : undefined;
              const result = native.queryBookFirstWindow
                ? await native.queryBookFirstWindow(queried, undefined, selection)
                : await native.queryDiscovery(queried);
              if (!observedQuery || result.status !== 'queried')
                observe('query', 'reason' in result ? result.reason : result.status);
              if ('closedWindow' in result && result.closedWindow) {
                if (!afterFinish) throw new ProblemError('index_not_ready');
                closedFirstWindow = true;
                observe('final', 'book_snapshot_closed');
                observeBookListOpening?.({ kind: 'closed', afterFinish });
              }
              return result;
            },
            retainStockRank: (execution: string, consumed: number) => opened?.retainStockRank?.(execution, consumed),
          }),
          consume: async (execution, consumed, finalWindow) => (await open()).consume(execution, consumed, finalWindow),
          async finish(_checkBookDisclosure, bookDisposition) {
            if (!page) throw new Error('Native page was not opened');
            const native = await page;
            const remaining = config.observeServing ? nativeContext.deadline - config.deadlineNow() : undefined;
            try {
              if (!closedFirstWindow)
                await native.finish(mountedBookDisclosure?.check, bookDisposition, closingBookPage());
            } catch (error) {
              if (config.observeServing)
                observe('final', error instanceof ProblemError ? error.code : native.failure(error).reason, remaining);
              throw error;
            }
            await confirmCapability();
            mountedBookDisclosure?.confirmed();
            observe('final', 'finished', remaining);
          },
          get closeExhausted() {
            return opened?.closeExhausted?.bind(opened);
          },
          async dispose() {
            if (page) await (await page).dispose();
          },
          mayCloseObservationOnFailure: () => opened?.mayCloseObservationOnFailure?.() !== false,
          failure(error) {
            // The public discovery boundary translates native refusal after
            // this lazy wrapper has disposed its original resource owner.
            throw error;
          },
        };
      });
      const readCurrentAsOf = async (
        physical: { physicalTarget: string; incarnation: string },
        checkCapability: boolean,
      ) => {
        if (
          physical.physicalTarget !== discoveryIndexName(config.prefix, generation) ||
          physical.incarnation !== activeGeneration.uuid
        )
          throw new ProblemError('search_restart_required');
        if (checkCapability) await confirmCapability();
        let reader = freshness.get(generation);
        if (!reader) reader = createFreshness(config.pool, discoveryConsumer(config.prefix, generation));
        // Keep the live and retained generations coalesced while requests overlap an alias change.
        freshness.delete(generation);
        freshness.set(generation, reader);
        if (freshness.size > 4) {
          const oldest = freshness.keys().next();
          if (!oldest.done) freshness.delete(oldest.value);
        }
        return searchObservation(await reader.current({ deadline }));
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
        resolve: async () => ({
          ...current,
          registry,
          ...('observeOmittedKinds' in ownerAdapters && { observeOmittedKinds: ownerAdapters.observeOmittedKinds }),
        }),
        async currentTextMatches(target, subject, query) {
          const matcher = currentText(target);
          if (!bookSnapshot) return matcher.matchesText(subject, query);
          const result = bookSnapshot.text.matchesCached([subject]);
          if (!result) throw new BookSnapshotMiss();
          return result[0]!;
        },
        async currentBookTextMatches(target, subjects, query) {
          const matcher = currentText(target);
          if (!bookSnapshot) return matcher.matchesTexts(subjects, query);
          const result = bookSnapshot.text.matchesCached(subjects);
          if (!result) throw new BookSnapshotMiss();
          return result;
        },
        ...(mountedBookDisclosure &&
          observeBookListOpening && {
            async readBookPageSummaries(ids, { limit, exhausted, openingTerms }, summaryContext) {
              const snapshot = bookSnapshot;
              if (!snapshot) observeBookListOpening(undefined);
              const deps = {
                pool: config.pool,
                routeKey: config.routeKey,
                access: summaryContext.access,
                actor: summaryContext.actor,
                deadline,
              };
              const options = { languages, workContext: true };
              const nativeDeps = { ...deps, coLocatedHomes: true as const };
              const readStock = (
                options: Pick<Parameters<typeof readBookPageSummaries>[2], 'observeBookSummaries' | 'retainClose'>,
              ) => readBookPageSummaries(deps, ids, { limit, languages, ...options });
              if (config.bookCardPublications) {
                const prepared = await openPreparedBookCardPage({
                  deps: nativeDeps,
                  originals: ids,
                  limit,
                  languages,
                  ...(openingTerms !== undefined && { openingTerms }),
                  ...(snapshot && { snapshot }),
                  read: config.bookCardPublications,
                  async readStock() {
                    observe('presentation', 'book_cards_recovering');
                    let opening: CopyWorkListOpening | undefined;
                    const selection = await readStock({
                      retainClose: true,
                      async observeBookSummaries(summaries, lookahead) {
                        const emitted = ids.filter((id) => summaries.get(id)?.type === 'schema:Book').slice(0, limit);
                        if (emitted.length && (exhausted || lookahead !== undefined))
                          opening = await openBookListPresentationOnSummary(nativeDeps, emitted, options);
                      },
                    });
                    return {
                      selection,
                      list: (originals) =>
                        opening ? opening() : prepareListPresentationFacts(nativeDeps, originals, options),
                    };
                  },
                });
                if (prepared) {
                  observe('presentation', 'book_cards_opened');
                  if (snapshot) snapshot.opening = prepared;
                  else observeBookListOpening(prepared);
                  return prepared.selection;
                }
              }
              if (snapshot) throw new BookSnapshotMiss();
              return readStock({
                async observeBookSummaries(summaries, lookahead, client) {
                  const visible = ids.filter((id) => summaries.get(id)?.type === 'schema:Book');
                  if (!visible.length || (!exhausted && lookahead === undefined && visible.length <= limit)) return;
                  const originals = visible.slice(0, limit);
                  const open = await openBookListPresentationOnSummary(nativeDeps, originals, options);
                  if (open) {
                    const figureIds = originals.filter((id) => summaries.get(id)?.creativeWork);
                    const figures = await readPublicFigureViews(client, figureIds);
                    observeBookListOpening({ kind: 'stock', ids: originals, open, figureIds, figures });
                  }
                },
              });
            },
          }),
        ...(mountedBookDisclosure && {
          bookCandidateChecksForPage(checks) {
            bookCandidates = checks;
          },
        }),
        currentTextProjection: 'terms',
        ...(book && config.observeServing && { observeSubjectRefusal: (reason) => observe('current', reason) }),
        async prepare(job) {
          // Enqueue on the existing durable default-worker path. No executor is launched by a request.
          work ??= createWorkClient(config.pool.options.connectionString ?? '', config.pool);
          await createPublicPreparationStore(config.pool, await work, config.prefix).retain(
            { kind: 'repair', key: JSON.stringify(job), job },
            Date.now() + 24 * 60 * 60 * 1000,
          );
        },
        // Book's provisional result stays behind the retained page finish, which
        // checks the live producer capability after all presentation reads.
        asOf: (queried) => readCurrentAsOf(queried.consumer, !book),
        terminalAsOf: (physical) => readCurrentAsOf(physical, !book),
        ...(config.homeOrderedView &&
          accountContext === 'verified-agent' &&
          principal === 'anonymous' &&
          actor.kind === 'anonymous' &&
          context.publishedHomeOrder &&
          !enrollmentOnly &&
          !book && {
            async openHomeOrder(plan, cursor, binding, now) {
              const home = defaultHomeDiscoveryPlan(registry);
              if (
                !home ||
                plan.sort !== 'name' ||
                plan.text ||
                request.spaceId ||
                request.kindPage ||
                request.kindCountLeaf !== undefined ||
                request.collectionDirectory ||
                request.properties ||
                request.descriptions ||
                !isDeepStrictEqual(
                  plan.filterDocument,
                  compileDiscoveryCapture(home, registry, current.release).filterDocument,
                )
              )
                return;
              const scope = { target: activeGeneration, release: current };
              const continuation = cursor && (await decodeHomeViewCursor(config.keys, binding, scope, cursor, now));
              const budget = createHomeOrderBudget(config.search, deadline);
              async function observed<T>(stage: 'capture' | 'query' | 'current' | 'final', run: () => Promise<T>) {
                try {
                  return await run();
                } catch (error) {
                  config.observeServing?.({
                    generation,
                    stage,
                    result: error instanceof ProblemError ? error.code : 'dependency_unavailable',
                    homeCost: budget.observedCost(),
                  });
                  throw error;
                }
              }
              const view = await observed('capture', () =>
                budget.run(() =>
                  readPublishedHomeView(config.pool, scope, deadline, continuation ? continuation.id : undefined),
                ),
              );
              if (!view || (continuation && continuation.expiresAt !== view.expiresAt)) return;
              const query = compileDiscoveryConsumerCapture(plan, current, registry).query;
              return {
                ...(continuation && { after: continuation.after }),
                cutAt: view.cutAt,
                read: (after, size) =>
                  observed('query', async () => {
                    const hits = await budget.run(() =>
                      readHomeViewPage({
                        pool: config.pool,
                        search: budget.search,
                        registry,
                        scope,
                        view,
                        query,
                        size,
                        deadline,
                        ...(after && { after }),
                      }),
                    );
                    budget.raw(hits.length);
                    return hits;
                  }),
                owner: (keys, read) => observed('current', () => budget.owner(keys, read)),
                cursor: (after) => encodeHomeViewCursor(config.keys, binding, scope, view, after, now),
                finish: () =>
                  observed('final', async () => {
                    if (Date.now() >= view.expiresAt) throw new ProblemError('search_restart_required');
                    await budget.run(confirmCapability);
                    const search = searchBeforeDeadline(budget.search, {
                      deadline: Math.min(view.expiresAt, deadline),
                    });
                    if (!(await discoveryAliasMatches(search, scope.target)))
                      throw new ProblemError('search_restart_required');
                    const retained = await budget.run(() =>
                      readPublishedHomeView(config.pool, scope, deadline, view.id),
                    );
                    if (!isDeepStrictEqual(retained, view) || Date.now() >= view.expiresAt)
                      throw new ProblemError('search_restart_required');
                  }),
              };
            },
          }),
        ...(book &&
          bookSelection &&
          mountedBookDisclosure &&
          config.readBookRankWindow && {
            stockBookRank: true as const,
            async readBookRankWindow(
              plan: DiscoveryConsumerCaptureInput,
              resume?: BookRankWindowCursor,
              ownerReadsFinished?: () => boolean,
            ) {
              const result = await config.readBookRankWindow!({
                plan,
                registry,
                target: book,
                meaning: { digest: bookSelection.digest, release: bookSelection.release, head: bookSelection.head },
                source,
                subjects,
                deadline,
                ...(bookSelection.rankGrantHint !== undefined && { rankGrantHint: bookSelection.rankGrantHint }),
                ...(ownerAdmission &&
                  ownerReadsFinished && {
                    waitForRank: (dispatch, options) =>
                      ownerReadsFinished() ? ownerAdmission.wait(dispatch, options) : dispatch(),
                    ...(ownerAdmission.job.signal && { signal: ownerAdmission.job.signal }),
                  }),
                ...(resume && { resume }),
                ...(context.bookStockRank?.kind === 'borrow' && { stockFirst: context.bookStockRank }),
              });
              if (!result) return;
              observe('query', 'queried');
              const checkPage =
                (close?: BookPageDisclosureCheck): BookPageDisclosureCheck =>
                async (client, confirmOriginalAnchors, activation, identityClose) => {
                  await mountedBookDisclosure.check(client);
                  await close?.(client, confirmOriginalAnchors, activation, identityClose);
                };
              const confirmBook = async () => {
                await confirmCapability();
                mountedBookDisclosure.confirmed();
                observe('final', 'finished');
              };
              return {
                ...result,
                async finishBook(terms: Awaited<ReturnType<typeof result.readBookTerms>>) {
                  const presentation = closingBookPage();
                  const finish = async () => {
                    const close = await presentation?.();
                    try {
                      await result.finish(terms, checkPage(close));
                    } catch (error) {
                      if (error instanceof BookAnchorSelectionPending) return error.repair();
                      throw error;
                    }
                  };
                  try {
                    await finish();
                  } catch (error) {
                    if (!(error instanceof BookCardPresentationStale) || !presentation?.recover) throw error;
                    await presentation.recover();
                    await finish();
                  }
                  await confirmBook();
                },
                ...(result.finishOnSnapshot &&
                  observeBookListOpening &&
                  config.bookCardPublications &&
                  plan.text && {
                    async selectOnSnapshot<T extends { hits: readonly DiscoveryUnionHit[] }>(
                      select: (terms: Awaited<ReturnType<RankedBookWindow['readBookTerms']>>) => Promise<T>,
                    ) {
                      const snapshot = await prepareBookSnapshot(result.physicalTarget, plan.text!);
                      let afterFinish: ((page: DiscoveryPage) => DiscoveryPage) | undefined;
                      const selected = await result.finishOnSnapshot!(async (terms, client) => {
                        const selected = await snapshot(client, () => select(terms));
                        afterFinish = selected.afterFinish;
                        return { value: selected.value, check: checkPage(selected.presentation) };
                      });
                      if (!selected || !afterFinish) return;
                      await confirmBook();
                      observe('final', 'book_snapshot_closed');
                      observeBookListOpening({ kind: 'closed', afterFinish });
                      return selected;
                    },
                  }),
              };
            },
          }),
        ...(runtime.readTerminalDiscovery && !enrollmentOnly && !book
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
      const wrapped: DiscoveryReadWithBookPresentation = Object.freeze({
        search: () => read.search(),
        currentPrimaryCandidates: (keys) => read.currentPrimaryCandidates(keys),
        currentSelectedCandidates: (keys) => read.currentSelectedCandidates(keys),
        async finish() {
          await read.finish();
          if (Date.now() < deadline && textDisclosure?.retain() && mountedBookDisclosure)
            retainedBookTextIncarnation = uuid;
        },
        ...(mountedBookDisclosure && {
          installBookPresentation(prepare: BookPagePresentationClose) {
            if (bookPresentation) throw new TypeError('Book presentation already belongs to this page');
            bookPresentation = prepare;
          },
        }),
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
    const request = ownDiscoveryRequest(inputRequest);
    const languages = request.languages ?? ['en'];
    const context = { ...inputContext, languages };
    const operation = (async () => {
      let bookListOpening: BookPresentationOpening | undefined;
      const read = await open(principal, request, context, true, (value) => {
        bookListOpening = value;
      });
      return readAdmittedDiscoveryPage(read, async (page) => {
        try {
          const reviews = await prepareSearchReviewContexts({ ...config, tokens: config.keys }, page, context);
          const opening = bookListOpening;
          const candidate =
            opening?.kind === 'prepared' ? opening.stage(page.hits) : opening?.kind === 'closed' ? opening : undefined;
          const stock = opening?.kind === 'stock' ? opening : undefined;
          if (candidate && 'close' in candidate) {
            if (!read.installBookPresentation) throw new ProblemError('search_restart_required');
            read.installBookPresentation(candidate.close);
          }
          const enriched: EnrichedDiscoveryPage = candidate
            ? { page: { ...page, viewerFacts: null }, spaces: { page, finish: async () => true }, viewer: null }
            : await enrichDiscoveryPage(
                config,
                principal,
                page,
                { ...context, descriptions: request.descriptions === true },
                read.installBookPresentation,
                stock,
              );
          const targets = enriched.page.hits.flatMap((hit) => {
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
          const accountTargets = enriched.page.hits.flatMap((hit) => {
            const target = hit.summary.kind === 'account' ? hit.summary.value.context?.followTarget : undefined;
            return target?.state === 'available'
              ? [{ targetId: target.id, targetType: 'subject' as const, source: target.source }]
              : [];
          });
          const allTargets = [...targets, ...accountTargets];
          const follows =
            new Set(allTargets.map((target) => target.targetId)).size === allTargets.length
              ? await readFollowDiscovery(config, context.actor, allTargets, context.deadline)
              : { state: 'unavailable' as const, reason: 'native' as const };
          const collectionFollows =
            follows.state === 'current'
              ? { ...follows, rows: follows.rows.filter((row) => row.targetType === 'collection') }
              : follows;
          const accountFollows =
            follows.state === 'current'
              ? { ...follows, rows: follows.rows.filter((row) => row.targetType === 'subject') }
              : follows;
          // Recheck public Account context after private preparation without changing eligibility/counts.
          await revalidateAccounts(enriched.page, context);
          if (!(await enriched.spaces.finish())) throw new ProblemError('search_restart_required');
          const reviewedPage = await reviews.finish({ ...enriched.page, collectionFollows, accountFollows });
          const viewerCurrent =
            !enriched.viewer ||
            (await viewerFactsCurrent(
              { pool: config.pool, access: config.access, coLocatedHomes: true },
              enriched.viewer.actor,
              enriched.viewer.prepared,
              context.deadline,
            ));
          return { page: reviewedPage, viewerCurrent, ...(candidate ? { afterFinish: candidate.afterFinish } : {}) };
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
    open(principal, request, context) {
      return open(principal, ownDiscoveryRequest(request), context);
    },
    close() {
      closed = true;
      return (closing ??= (async () => {
        await Promise.allSettled([...pending]);
        await Promise.all([firstBookOwners.drain(), retainedBookOwners.drain()]);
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

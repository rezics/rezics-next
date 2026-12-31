import { readAccountDiscoverySummaries } from '../access/account-discovery-source.ts';
import { prepareSearchReviewContexts } from './review-context.ts';
import { boundWorkContexts } from './work-context.ts';
import { readFollowDiscovery } from '../library/follow-discovery.ts';
import { readRealmDiscoveryEntryBatch, type RealmEntryActionRuntime } from '../community/realm-discovery-entry.ts';
import { observeSearchRealmEntries, realmEntryFollowing, type RealmEntryFollowProducer } from './realm-entry.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ProblemError } from '../http/problem-error.ts';
import { isDeepStrictEqual } from 'node:util';
import { searchSourcePublicationApplication } from './source-publication-application.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { openBookListPresentationOnSummary, prepareListPresentationFacts } from '../semantic/copy-work-application.ts';
import type { CopyWorkListOpening, PublicFilterProjectionMeaning, PublicFilterSource } from '../semantic/index.ts';
import { readBookPageSummaries } from './native-bindings.ts';
import {
  prepareViewerFactsForRecheck,
  readViewerFacts,
  viewerFactsCurrent,
  type ViewerFactInput,
  type ViewerFactsPage,
  type PreparedViewerFacts,
} from '../library/index.ts';
import { observePublicFigureViews, readPublicFigureViews } from '../rating/public-figure-views.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { snapshotReadActor, type AccessClient, type AccountActor } from '../request/access.ts';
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
import type { DiscoverySubjectRefusal, SubjectHomePositionObservation } from './discovery-current.ts';
import type { BookRankDisclosureRefusal } from './book-rank-window-reader.ts';
import { openPreparedBookCardPage, type PreparedBookCardOpening } from './book-card-opening.ts';
import { withDiscoveryBookDetails } from './book-card-details.ts';
import type { ReleaseActivation } from './source.ts';
import type { BookCardPublicationReader } from './native-ports.ts';
import { prepareConceptDiscoveryFilter } from './concept-discovery.ts';
import { bookCardOptions, isBookViewRequest, ownDiscoveryRequest } from './discovery-request.ts';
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
import { retainPublicFilterRepair } from './public-preparation-store.ts';
import { discoveryAliasMatches, discoveryConsumer } from './generations.ts';
import { DiscoveryProducerCoverageError } from './discovery-errors.ts';
import { assertDiscoveryCapabilityBinding } from './discovery-capability.ts';
import { discoveryIndexName } from './indices.ts';
import { readDiscoveryRecoveryFreshness } from './recovery-freshness.ts';
import { recoveryCut } from './recovery-cut.ts';
import { createSearchDisclosureApplication } from './disclosure-application.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import type { SearchDisclosureApplication } from './disclosure-application.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { createFreshness } from './freshness.ts';
import { createBookOwnerReadiness } from './book-owner-readiness.ts';
import type { AdmissionYield } from '../http/job.ts';
import type { StockBookRankBorrow } from './stock-book-rank-window.ts';
import { searchObservation } from './search-context.ts';
import type {
  PublicDiscoveryConsumerOperations,
  PublicFilterConsumerUnavailable,
  PublicFilterQueriedObservation,
} from './public-filter-consumer-contract.ts';
import {
  BookCardPresentationStale,
  installPublicFilterCoveragePage,
  openPublicFilterCoveragePage,
  type BookPageDisclosureCheck,
  type BookPagePresentationClose,
  type BookRankEvent,
  type ObserveBookRank,
  type PublicFilterCaptureWitness,
  type PublicFilterCoveragePage,
} from './public-filter-coverage-page.ts';
import type { AssetCloseStage } from './public-filter-custody-contract.ts';
import { BookAnchorSelectionPending } from './subject-candidates.ts';

export type DiscoveryServingObservation = Readonly<{
  generation: number | null;
  generationState?: string;
  captureRole?: 'enrollment' | 'serving';
  witness?: PublicFilterCaptureWitness | undefined;
  homeCost?: ReturnType<ReturnType<typeof createHomeOrderBudget>['observedCost']>;
  remainingAtStartMs?: number;
  closeStage?: AssetCloseStage;
  subjectHome?: SubjectHomePositionObservation;
  rankRole?: 'first' | 'borrow' | 'next';
  rankGroupSize?: number;
  stage:
    | 'allocation'
    | 'capture'
    | 'query'
    | 'current'
    | 'presentation'
    | 'repair'
    | 'capability'
    | 'asset_close'
    | 'final'
    | 'book_rank';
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
    | 'published_realm_reader_missing'
    | 'book_cards_opened'
    | 'book_cards_recovering'
    | 'session_reused'
    | 'session_changed'
    | 'session_stock'
    | 'session_parent'
    | 'session_inputs'
    | 'session_identity'
    | 'session_scope'
    | 'session_owner'
    | 'session_lifetime'
    | 'session_access'
    | 'session_sealed'
    | 'list_facts_changed'
    | 'public_figures_changed'
    | 'finished'
    | 'started'
    | 'failed'
    | ProblemError['code']
    | DiscoverySubjectRefusal
    | BookRankEvent
    | BookRankDisclosureRefusal
    | PublicFilterConsumerUnavailable['reason'];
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
      stockUntil?: number;
      stockFirst?: StockBookRankBorrow;
      publicSession?: import('./public-book-session.ts').BookSessionCapture;
      observeRefusal?(reason: BookRankDisclosureRefusal): void;
      observeRank?: ObserveBookRank;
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
  release: ReleaseActivation;
};
type EnrichedDiscoveryPage = Readonly<{
  page: DiscoveryPage;
  realms: Awaited<ReturnType<typeof observeSearchRealmEntries>>;
  viewer: Readonly<{ actor: AccountActor; prepared: PreparedViewerFacts }> | null;
}>;
type BookListOpening = Readonly<{
  kind: 'stock';
  ids: readonly string[];
  open: CopyWorkListOpening;
  figureIds: readonly string[];
  figures: Awaited<ReturnType<typeof readPublicFigureViews>>;
}>;
type BookPresentationOpening = BookListOpening | PreparedBookCardOpening;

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
  bookCards: ReturnType<typeof bookCardOptions>,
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
        { languages, workContext: true, ...bookCards },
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
  const realms = await observeSearchRealmEntries({
    page,
    actor: context.actor,
    deadline: context.deadline,
    read: (ids) => readRealmDiscoveryEntryBatch(config, context.actor, ids, context.deadline, config.realmEntryActions),
    follow:
      config.realmEntryFollow ??
      realmEntryFollowing((actor, targets, deadline) => readFollowDiscovery(config, actor, targets, deadline)),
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
      ...realms.page,
      hits: realms.page.hits.map((hit) => {
        if (hit.summary.kind !== 'subject') return hit;
        const current = bySubject.get(hit.key.id);
        const workContext = byContext.get(hit.key.id);
        const figure = figures?.get(hit.key.id)?.figure;
        const editionPresentation =
          bookCards?.bookChoices === 'workEditions' &&
          hit.key.kind === 'bf:Instance' &&
          'listPresentation' in hit &&
          hit.listPresentation;
        return {
          ...hit,
          ...(current ? { facts: current.facts } : {}),
          ...(current &&
            editionPresentation && {
              listPresentation: { ...editionPresentation, keyFacts: Object.keys(current.facts) },
            }),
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
    realms,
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
  const pending = new Set<Promise<unknown>>();
  const retained = new Set<RetainedDiscoveryRead>();
  let closed = false;
  const sessionOpen = () => !closed;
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
      // Seal returning visitors before selecting any current owner or release.
      // A later visitor must make a new selection even for the same held rank.
      const returning = context.bookStockRank?.kind === 'continue' ? context.bookStockRank : undefined;
      if (returning) await returning.seal();
      const returningPeers = returning?.share?.peers;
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
        if (!bookCandidates.length && !mountedBookDisclosure?.session) return presentation;
        if (!bookCandidates.length && !presentation) return;
        const close: BookPagePresentationClose = async () => {
          const present = await presentation?.();
          return async (client, confirmOriginalAnchors, activation, identityClose) => {
            for (const current of bookCandidates)
              await current(client, confirmOriginalAnchors, activation, identityClose);
            await present?.(client, confirmOriginalAnchors, activation, identityClose);
            if (present && activation)
              await mountedBookDisclosure?.session?.close(client, activation, identityClose?.keyword);
          };
        };
        if (presentation?.recover) close.recover = presentation.recover;
        return close;
      }
      const { generation, uuid } = activeGeneration;
      const textTarget = discoveryIndexName(config.prefix, generation);
      let textDisclosure: ReturnType<SearchDisclosureApplication['currentTextForIncarnation']> | undefined;
      function currentText(target: string) {
        if (target !== textTarget) throw new ProblemError('search_restart_required');
        return (textDisclosure ??= disclosureApplication.currentTextForIncarnation(target, uuid, () => deadline))
          .matcher;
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
      const observeRank: ObserveBookRank | undefined =
        book && config.observeServing
          ? (result) =>
              config.observeServing?.({
                generation,
                stage: 'book_rank',
                rankRole: !firstBook ? 'next' : context.bookStockRank?.kind === 'borrow' ? 'borrow' : 'first',
                result,
              })
          : undefined;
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
        observe('capability', missingKinds.includes('realm') ? 'published_realm_reader_missing' : 'capability_changed');
        // The engine filter is part of the immutable Source definition. Wait for
        // the admitted kinds before starting enrollment, so a temporarily unavailable
        // reader cannot start another full repair for a subset of this generation.
        throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
      }
      // Reuse immutable dispatch metadata only after observing the current owners.
      const previous = registries.get(accountContext);
      const omittedKinds = 'omittedKinds' in ownerAdapters ? ownerAdapters.omittedKinds : undefined;
      const publicSession = mountedBookDisclosure?.session;
      if (book && publicSession && ownerAdmission && !closed) {
        publicSession.bind(book, producers.metadataProducers, config.keys, config.observeServing, sessionOpen);
      }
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
          await assertDiscoveryCapabilityBinding(
            config.pool,
            activeGeneration,
            ownerAdapters.metadataProducers,
            !!book,
          );
        } catch (error) {
          if (error instanceof DiscoveryProducerCoverageError)
            observe(
              'capability',
              error.unsupportedKinds.includes('realm') && !ownerAdapters.metadataProducers.realm
                ? 'published_realm_reader_missing'
                : 'capability_changed',
            );
          else if (config.observeServing) observe('capability', 'failed', deadline - config.deadlineNow());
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
        let opened: PublicFilterCoveragePage | undefined;
        const open = (queried?: Parameters<typeof runtime.openDiscovery>[4]) =>
          (page ??= (async () => {
            operations ??= await openOperations(nativeContext, queried);
            opened = openPublicFilterCoveragePage(operations, nativeContext, undefined, observeRank);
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
                context.bookStockRank?.kind === 'open' ? context.bookStockRank.seal : undefined,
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
          titleWorkCandidates: async (ids) => (await open()).titleWorkCandidates?.(ids) ?? [],
          async queryDiscovery(queried, refill, shelf) {
            const result = await (await open(queried)).queryDiscovery(queried, refill, shelf);
            observe('query', 'reason' in result ? result.reason : result.status);
            return result;
          },
          ...(mountedBookDisclosure && {
            captureBookFirstWindow: (plan: Parameters<PublicFilterCoveragePage['capture']>[0]) =>
              capture(plan, 'pit', true),
            async queryBookFirstWindow(queried: PublicFilterQueriedObservation) {
              const native = await open(queried);
              const result = await (native.queryBookFirstWindow?.(queried) ?? native.queryDiscovery(queried));
              observe('query', 'reason' in result ? result.reason : result.status);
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
              const group = context.bookStockRank?.kind === 'open' ? context.bookStockRank : undefined;
              await native.finish(
                mountedBookDisclosure?.check,
                bookDisposition,
                closingBookPage(),
                group?.share && mountedBookDisclosure?.checkGroup
                  ? { members: group.members, check: mountedBookDisclosure.checkGroup }
                  : undefined,
              );
            } catch (error) {
              if (config.observeServing)
                observe('final', error instanceof ProblemError ? error.code : native.failure(error).reason, remaining);
              throw error;
            }
            await confirmCapability();
            mountedBookDisclosure?.confirmed();
            observe('final', 'finished', remaining);
          },
          ownsAssetPit: (queried) => opened?.ownsAssetPit?.(queried) === true,
          get closeExhausted() {
            const close = opened?.closeExhausted?.bind(opened);
            if (!close || book || !config.observeServing) return close;
            return async () => {
              let closeStage: AssetCloseStage = 'before';
              const report = (result: 'started' | 'finished' | 'failed') => {
                try {
                  config.observeServing?.({
                    generation,
                    stage: 'asset_close',
                    closeStage,
                    result,
                    remainingAtStartMs: nativeContext.deadline - config.deadlineNow(),
                  });
                } catch {
                  // A diagnostic sink must never interrupt custody.
                }
              };
              report('started');
              try {
                await close((stage) => {
                  closeStage = stage;
                  report('started');
                });
                report('finished');
              } catch (error) {
                report('failed');
                throw error;
              }
            };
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
        empty: boolean | undefined,
      ) => {
        if (
          physical.physicalTarget !== discoveryIndexName(config.prefix, generation) ||
          physical.incarnation !== activeGeneration.uuid
        )
          throw new ProblemError('search_restart_required');
        if (checkCapability) await confirmCapability();
        // Take the optional proof at the original observation. A later sample
        // must never promote an earlier pending cut to a caught-up one.
        if (
          empty &&
          context.recoveryCut &&
          activeGeneration.state === 'active' &&
          !request.cursor &&
          !request.kindPage?.cursor
        ) {
          const observed = await readDiscoveryRecoveryFreshness(
            config.pool,
            searchBeforeDeadline(config.search, { deadline }),
            deadline,
            {
              discovery: { prefix: config.prefix, generation, uuid, incarnation: activeGeneration.incarnation },
              book: !!book,
              release: current.digest,
              head: current.head,
            },
          ).catch(() => undefined);
          if (!observed || !observed.behind) context.recoveryCut((observed && recoveryCut(observed)) ?? null);
          if (observed) return searchObservation(observed);
        }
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
        currentTextMatches: (target, subject, query) => currentText(target).matchesText(subject, query),
        currentBookTextMatches: (target, subjects, query) => currentText(target).matchesTexts(subjects, query),
        ...(mountedBookDisclosure &&
          observeBookListOpening && {
            async readBookPageSummaries(ids, { limit, exhausted, openingTerms }, summaryContext) {
              observeBookListOpening(undefined);
              const deps = {
                pool: config.pool,
                routeKey: config.routeKey,
                access: summaryContext.access,
                actor: summaryContext.actor,
                deadline,
              };
              const bookCards = bookCardOptions(request);
              const options = { languages, workContext: true, ...bookCards };
              const nativeDeps = { ...deps, coLocatedHomes: true as const };
              const readStock = (
                options: Pick<Parameters<typeof readBookPageSummaries>[2], 'observeBookSummaries' | 'retainClose'>,
              ) => readBookPageSummaries(deps, ids, { limit, languages, ...options });
              if (config.bookCardPublications) {
                const prepared = await openPreparedBookCardPage({
                  showBookCounts: bookCards !== undefined,
                  deps: nativeDeps,
                  originals: ids,
                  limit,
                  languages,
                  ...(openingTerms !== undefined && { openingTerms }),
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
                  observeBookListOpening(prepared);
                  return prepared.selection;
                }
              }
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
        ...(book &&
          config.observeServing && {
            observeSubjectRefusal: (reason, subjectHome) =>
              config.observeServing?.({
                generation,
                stage: 'current',
                result: reason,
                ...(subjectHome && { subjectHome }),
              }),
          }),
        async prepare(job) {
          return retainPublicFilterRepair(config.pool, config.prefix, job);
        },
        // Book's provisional result stays behind the retained page finish, which
        // checks the live producer capability after all presentation reads.
        asOf: (queried, empty) => readCurrentAsOf(queried.consumer, !book, empty),
        terminalAsOf: (physical, empty) => readCurrentAsOf(physical, !book, empty),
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
                plan.feedIntroductions !== home.feedIntroductions ||
                plan.sort !== home.sort ||
                plan.descendingId !== home.descendingId ||
                plan.text ||
                request.realmId ||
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
                ...(publicSession && { publicSession }),
                ...(returningPeers && {
                  stockUntil: Math.max(deadline, ...returningPeers.map(({ member }) => member.deadline)),
                }),
                ...(context.bookStockRank?.kind === 'borrow' && { stockFirst: context.bookStockRank }),
                ...(config.observeServing && { observeRefusal: (reason) => observe('final', reason) }),
                ...(observeRank && { observeRank }),
              });
              if (!result) return;
              observe('query', 'queried');
              return {
                ...result,
                async finishBook() {
                  const presentation = closingBookPage();
                  const finish = async () => {
                    const close = await presentation?.();
                    try {
                      await result.finish(async (client, confirmOriginalAnchors, activation, identityClose) => {
                        if (returningPeers) {
                          if (!mountedBookDisclosure.checkGroup) throw new ProblemError('index_not_ready');
                          await mountedBookDisclosure.checkGroup(client);
                        } else await mountedBookDisclosure.check(client);
                        await close?.(client, confirmOriginalAnchors, activation, identityClose);
                      });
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
                  await confirmCapability();
                  mountedBookDisclosure.confirmed();
                  observe('final', 'finished');
                },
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
        release: { digest: current.digest, head: current.head },
        search: () => read.search(),
        currentPrimaryCandidates: (keys) => read.currentPrimaryCandidates(keys),
        currentSelectedCandidates: (keys) => read.currentSelectedCandidates(keys),
        async finish() {
          await read.finish();
          if (Date.now() < deadline) textDisclosure?.retain();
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
      { languages: context.languages ?? ['en'], context: accountContext, coLocatedHomes: true },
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
        // About emits a narrow public DTO. There are no private viewer facts or related cards to assemble.
        if (context.aboutSearch) return { page, viewerCurrent: true };
        try {
          const reviews = await prepareSearchReviewContexts({ ...config, tokens: config.keys }, page, context);
          const opening = bookListOpening;
          const candidate = opening?.kind === 'prepared' ? opening.stage(page) : undefined;
          const stock = opening?.kind === 'stock' ? opening : undefined;
          if (candidate) {
            if (!read.installBookPresentation) throw new ProblemError('search_restart_required');
            read.installBookPresentation(candidate.close);
          }
          const enriched: EnrichedDiscoveryPage = candidate
            ? { page: { ...page, viewerFacts: null }, realms: { page, finish: async () => true }, viewer: null }
            : await enrichDiscoveryPage(
                config,
                principal,
                page,
                { ...context, descriptions: request.descriptions === true },
                bookCardOptions(request, opening ? undefined : context),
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
          const displayed = context.bookCardCapacity
            ? await withDiscoveryBookDetails(
                enriched.page,
                {
                  pool: config.pool,
                  routeKey: config.routeKey,
                  access: config.access,
                  actor: context.actor,
                  deadline: context.deadline,
                },
                read.release,
                languages,
                request.filter,
                context.bookCardCapacity,
              )
            : enriched.page;
          // Recheck public Account context after private preparation without changing eligibility/counts.
          await revalidateAccounts(displayed, context);
          if (!(await enriched.realms.finish())) throw new ProblemError('search_restart_required');
          const reviewedPage = await reviews.finish({ ...displayed, collectionFollows, accountFollows });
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
        await Promise.allSettled([...retained].map((read) => read.close()));
        await runtime.close();
      })());
    },
  };
}

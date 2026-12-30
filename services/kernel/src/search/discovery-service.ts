import { isDeepStrictEqual } from 'node:util';
import canonicalize from 'canonicalize';
import type { FilterRelease } from '@rezics/filter';
import { ProblemError } from '../http/problem-error.ts';
import { snapshotReadActor } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { compileText, type TextNode } from './text.ts';
import { boundMatchEvidencePage, compileMatchEvidence } from './match-evidence.ts';
import { CollectionDiscoveryReadinessError } from './collection-discovery.ts';
import {
  COLLECTION_DIRECTORY_SCAN_BOUND,
  collectionDirectoryQuery,
  executeCollectionDirectory,
  hasCollectionDirectoryCapability,
  parseCollectionDirectoryAfter,
  projectCollectionDirectoryPage,
} from './collection-directory.ts';
import type { DiscoveryOwnerMetadataSummary } from './discovery.ts';
import type { PublicFilterConsumer, PublicFilterSource } from '../semantic/index.ts';
import type { RealmSubjectPopulation } from '../content/feed-subject-scope.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeDiscoveryCursor, decodeSearchCursor, encodeDiscoveryCursor, encodeSearchCursor } from './cursor.ts';
import { discoveryTuple } from './discovery-query.ts';
import {
  currentDiscoveryCandidates,
  currentDiscoveryPrimaryCandidates,
  type BookPageSummaryReader,
  type DiscoverySubjectRefusal,
  type SubjectHomePositionObservation,
} from './discovery-current.ts';
import type { ConceptFilterExecution } from './concept-browse-statements.ts';
import { admitDiscoveryPage } from './discovery-http.ts';
import { compileDiscoveryCapture } from './discovery-filter.ts';
import { discoveryFilterApplicability, discoveryKindDirectory, discoveryRegistryDigest } from './discovery-registry.ts';
import {
  admitDiscoveryRequest,
  bookShelfSelection,
  discoveryCandidateScanBound,
  isBookViewRequest,
  ownDiscoveryRequest,
  type MixedDiscoveryRequest,
} from './discovery-request.ts';
import type {
  DiscoveryPage,
  DiscoveryReadContext,
  DiscoveryRegistry,
  DiscoveryOwnerRegistry,
  DiscoveryOmittedKind,
  DiscoveryUnionHit,
  DiscoveryConsumerQuery,
  DiscoveryEngineHit,
  DiscoveryEngineResult,
  DiscoveryKey,
} from './discovery.ts';
import type { DiscoverySearch } from './discovery-api.ts';
import type { IndexedSubject, RelationFacetMatch } from './source.ts';
import type {
  PublicFilterConsumerJob,
  PublicDiscoveryConsumerOperations,
  PublicFilterQueriedObservation,
  PublicFilterConsumerRefill,
} from './public-filter-consumer-contract.ts';
import {
  finishDiscoveryDisclosure,
  revalidateOwnerCurrentSummaries,
  type SearchDisclosureApplication,
} from './disclosure-application.ts';
import { openPublicFilterCoveragePage, type BookPageDisclosureCheck } from './public-filter-coverage-page.ts';
import {
  admitTaggedWorkPlan,
  taggedWorkEngineWindow,
  taggedWorkHitScanBound,
  taggedWorkRawBound,
  taggedWorkRemainingHasConcept,
} from './tagged-work-plan.ts';
import { proveCurrentKindCounts } from './type-facet.ts';
import { bookTitleQuery, groupedBookEditions } from './book-title-results.ts';
import { kindWitnessCounts, predicateIdentity, selectCurrentPredicatePage } from './current-predicate.ts';
import { projectKindDirectoryCounts } from './kind-count-proof.ts';
import { isHomeViewCursor, type HomeOrderedRead } from './home-ordered-view.ts';

const ready = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
const invalid = (pointer: string) =>
  new ProblemError('invalid_request', { errors: [{ pointer, code: 'invalid_format' }] });

function kindLeaves(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(kindLeaves);
  if (value === null || typeof value !== 'object') return [];
  const node = value as Record<string, unknown>;
  if (Object.hasOwn(node, 'kind')) return [node];
  return Object.values(node).flatMap(kindLeaves);
}

/** Return exact positive kind conjuncts; complex kind logic stays unknown instead of guessing. */
function selectedKindsForApplicability(filter: unknown): readonly string[] | null | undefined {
  if (filter === undefined) return undefined;
  const root =
    filter !== null && typeof filter === 'object' && !Array.isArray(filter)
      ? (filter as Record<string, unknown>)
      : undefined;
  const top = root && Object.keys(root).length === 1 && Array.isArray(root.and) ? root.and : [filter];
  const direct = top.filter(
    (value): value is Record<string, unknown> =>
      value !== null && typeof value === 'object' && !Array.isArray(value) && Object.hasOwn(value, 'kind'),
  );
  if (top.some((value) => kindLeaves(value).length > 0 && !direct.includes(value as Record<string, unknown>)))
    return null;
  if (!direct.length) return undefined;
  let selected: string[] | undefined;
  for (const node of direct) {
    const kind = node.kind;
    if (
      node === null ||
      Object.keys(node).length !== 1 ||
      kind === null ||
      typeof kind !== 'object' ||
      Array.isArray(kind) ||
      !Array.isArray((kind as Record<string, unknown>).in) ||
      !(kind as { in: unknown[] }).in.every((entry) => typeof entry === 'string')
    )
      return null;
    const values = (kind as { in: string[] }).in;
    selected = selected === undefined ? [...values] : selected.filter((entry) => values.includes(entry));
  }
  return selected;
}

type DiscoveryContextWithRealm = DiscoveryReadContext & {
  realmPopulation?: RealmSubjectPopulation;
  conceptFilter?: ConceptFilterExecution;
};
type Principal = 'anonymous' | `account:${string}`;
export type { DiscoverySearch } from './discovery-api.ts';

export type RetainedDiscoveryRead = Readonly<{
  search(): Promise<DiscoveryPage>;
  currentPrimaryCandidates(keys: readonly DiscoveryKey[]): Promise<readonly boolean[]>;
  currentSelectedCandidates(
    keys: readonly DiscoveryUnionHit['key'][],
  ): Promise<readonly (DiscoveryUnionHit | undefined)[]>;
  finish(): Promise<void>;
  close(): Promise<void>;
}>;

export type RetainedDiscoverySearch = (
  principal: Principal,
  request: MixedDiscoveryRequest,
  context: DiscoveryReadContext,
) => Promise<RetainedDiscoveryRead>;

export type BookRankWindowCursor = Readonly<{
  queried: PublicFilterQueriedObservation;
  execution: string;
  consumed: number;
}>;

export type RankedBookWindow = Readonly<{
  hits: readonly DiscoveryEngineHit[];
  bookTerms: NonNullable<DiscoveryEngineResult['bookTerms']>;
  consumer: PublicFilterConsumer;
  physicalTarget: string;
  incarnation: string;
  retain(consumed: number): BookRankWindowCursor;
  finish(check: BookPageDisclosureCheck): Promise<void>;
}>;

type DiscoveryConfiguration = {
  disclosure?: SearchDisclosureApplication;
  stockBookRank?: true;
  consumer: PublicDiscoveryConsumerOperations;
  source: PublicFilterSource;
  keys: KeyRing;
  resolve(request: MixedDiscoveryRequest): Promise<{
    registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>;
    release: FilterRelease;
    digest: string;
    observeOmittedKinds?(): Promise<readonly DiscoveryOmittedKind[]>;
  }>;
  readTerminal?(
    plan: import('./discovery-api.ts').DiscoveryConsumerCaptureInput,
    pinnedBootstrap?: string,
  ): Promise<
    | {
        hits: readonly DiscoveryEngineHit[];
        directory: string;
        generation: number;
        physicalTarget: string;
        incarnation: string;
        finish(): Promise<boolean>;
      }
    | undefined
  >;
  readBookRankWindow?(
    plan: import('./discovery-api.ts').DiscoveryConsumerCaptureInput,
    resume?: BookRankWindowCursor,
    ownerReadsFinished?: () => boolean,
  ): Promise<(Omit<RankedBookWindow, 'finish'> & { finishBook(): Promise<void> }) | undefined>;
  terminalAsOf?(
    physical: { physicalTarget: string; incarnation: string },
    empty?: boolean,
  ): ReturnType<DiscoveryConfiguration['asOf']>;
  now(): number;
  openHomeOrder?(
    plan: import('./discovery-api.ts').DiscoveryConsumerCaptureInput,
    cursor: string | undefined,
    binding: import('./cursor.ts').SearchCursorBinding,
    now: number,
  ): Promise<HomeOrderedRead | undefined>;
  asOf(
    queried: PublicFilterQueriedObservation,
    empty?: boolean,
  ): Promise<string | import('./search-context.ts').SearchObservation>;
  prepareConceptFilter?(
    input: Readonly<{
      principal: string;
      request: unknown;
      filter: import('@rezics/filter').DiscoveryFilterDocument;
      limit: number;
      countCandidateLimit: number;
    }>,
  ): Promise<ConceptFilterExecution | undefined>;
  /** The installed text matcher only consumes public names, aliases and descriptions. */
  currentTextProjection?: 'terms';
  observeSubjectRefusal?(reason: DiscoverySubjectRefusal, home?: SubjectHomePositionObservation): void;
  currentTextMatches?: (
    physicalTarget: string,
    subject: IndexedSubject,
    query: TextNode,
  ) => Promise<RelationFacetMatch>;
  currentBookTextMatches?: (
    physicalTarget: string,
    subjects: readonly IndexedSubject[],
    query: TextNode,
  ) => Promise<readonly RelationFacetMatch[]>;
  readBookPageSummaries?: BookPageSummaryReader;
  bookCandidateChecksForPage?(checks: readonly BookPageDisclosureCheck[]): void;
  prepare?(job: PublicFilterConsumerJob): Promise<void>;
};

type RetainedPrimaryReader = (keys: readonly DiscoveryKey[]) => Promise<readonly boolean[]>;
type RetainedSelectedReader = RetainedDiscoveryRead['currentSelectedCandidates'];
type RetainedReaders = Readonly<{ primary: RetainedPrimaryReader; selected: RetainedSelectedReader }>;

/** The public completed search and retained readers use the same native execution. The
 * rendezvous is after projection and cursor construction and BEFORE its terminal observation.
 * No capture, ledger or original cut is copied into the retaining caller.
 */
export function createRetainedDiscoverySearch(config: DiscoveryConfiguration): RetainedDiscoverySearch {
  return async (principal, request, context) => {
    // Retention extends past the caller's initial await. Keep the admitted actor,
    // request and deadline stable while preserving the actual Access dependency.
    request = ownDiscoveryRequest(request);
    context = Object.freeze({
      ...context,
      actor: snapshotReadActor(context.actor),
    });
    let deliver!: (value: { page: DiscoveryPage; readers: RetainedReaders }) => void;
    let refuse!: (error: unknown) => void;
    const projected = new Promise<{ page: DiscoveryPage; readers: RetainedReaders }>((resolve, reject) => {
      deliver = resolve;
      refuse = reject;
    });
    let finish!: () => void;
    let abandon!: (error: unknown) => void;
    const publication = new Promise<void>((resolve, reject) => {
      finish = resolve;
      abandon = reject;
    });
    // Closing can precede projection. Retain the refusal without an unhandled rejection.
    void publication.catch(() => {});
    let state: 'open' | 'finishing' | 'finished' | 'closing' | 'closed' = 'open';
    let reading: Promise<unknown> | undefined;
    let searched = false;
    let terminal: Promise<void> | undefined;
    let closing: Promise<void> | undefined;
    let expired = false;
    const expire = () => {
      expired = true;
      // Expiry removes publication authority immediately. The actual in-flight owner
      // operation still owns the original root until it settles, including on refusal.
      // Rejecting the rendezvous first would run disposal underneath that operation.
      if (reading)
        void reading.then(
          () => abandon(ready()),
          () => abandon(ready()),
        );
      else abandon(ready());
    };
    const execution = executeDiscoverySearch(config, async (page, readers) => {
      deliver({ page, readers });
      await publication;
    })(principal, request, context);
    const expiry = setTimeout(expire, Math.max(0, context.deadline - Date.now()));
    expiry.unref();
    void execution.finally(() => clearTimeout(expiry)).catch(() => {});
    // The native execution owns both finally blocks, including projection and finish failures.
    void execution.catch(refuse);
    let value: Awaited<typeof projected>;
    try {
      value = await projected;
    } catch (error) {
      abandon(error);
      await execution.catch(() => {});
      throw error;
    }
    const requireOpen = () => {
      if (state !== 'open') throw new TypeError('Retained discovery operation is no longer open');
      if (expired || Date.now() >= context.deadline) {
        expire();
        throw ready();
      }
    };
    const readPositions = <Key extends DiscoveryUnionHit['key'], Value>(
      keys: readonly Key[],
      maximum: number,
      reader: (saved: readonly Key[]) => Promise<Value>,
    ) => {
      requireOpen();
      if (reading) throw new TypeError('Retained discovery permits one positional owner batch');
      if (!Array.isArray(keys) || keys.length > maximum) throw new RangeError('Invalid positional owner batch');
      const saved = keys.map((key) => Object.freeze({ ...key }));
      const result = Promise.resolve()
        .then(() => reader(saved))
        .then((output) => {
          if (expired || Date.now() >= context.deadline) throw ready();
          return output;
        });
      reading = result;
      void result.catch(() => {});
      return result;
    };
    return Object.freeze({
      async search() {
        requireOpen();
        if (searched) throw new TypeError('Retained discovery permits one search');
        searched = true;
        return structuredClone(value.page);
      },
      currentPrimaryCandidates(keys) {
        return readPositions(keys, 160, value.readers.primary);
      },
      currentSelectedCandidates(keys) {
        return readPositions(keys, 100, value.readers.selected);
      },
      finish() {
        if (terminal) return terminal;
        requireOpen();
        state = 'finishing';
        terminal = (async () => {
          try {
            if (reading) await reading;
            // A finish started before the deadline can be awaiting an owner callback
            // when the deadline passes. It must not publish that callback's late result.
            if (expired || Date.now() >= context.deadline) {
              expire();
              throw ready();
            }
            finish();
            await execution;
            // The native final and its disposal can also outlive the deadline.
            // Their completion does not restore publication authority.
            if (expired || Date.now() >= context.deadline) throw ready();
            state = 'finished';
          } catch (error) {
            abandon(error);
            await execution.catch(() => {});
            state = 'closed';
            throw error;
          }
        })();
        return terminal;
      },
      close() {
        return (closing ??= (async () => {
          if (state === 'finishing') {
            try {
              await terminal;
            } finally {
              state = 'closed';
            }
            return;
          }
          if (state === 'finished' || state === 'closed') {
            state = 'closed';
            return;
          }
          state = 'closing';
          // Do not release the original while a caller's actual owner batch is in flight.
          try {
            if (reading) await reading;
          } finally {
            abandon(new Error('Retained discovery operation was abandoned'));
            await execution.catch(() => {});
            state = 'closed';
          }
        })());
      },
    });
  };
}

/** Actual retained consumer and Source are mandatory here. The mounted route may omit this provider while
 * native owner integration is absent, in which case it returns readiness before enumeration.
 */
export function createDiscoverySearch(config: DiscoveryConfiguration): DiscoverySearch {
  const open = createRetainedDiscoverySearch(config);
  return async (...args) => {
    const read = await open(...args);
    try {
      const page = await read.search();
      await read.finish();
      return page;
    } finally {
      await read.close();
    }
  };
}

function executeDiscoverySearch(
  config: DiscoveryConfiguration,
  retain: (page: DiscoveryPage, readers: RetainedReaders) => Promise<void>,
): DiscoverySearch {
  const disclosure = config.disclosure ?? { finishDiscoveryDisclosure, revalidateOwnerCurrentSummaries };
  const execute: DiscoverySearch = async (principal, request, context) => {
    const { registry, release, digest, observeOmittedKinds } = await config.resolve(request);
    // Directory capability is advertised on a ready Collection adapter. An omitted producer must not
    // reach filter admission or enumeration: missing Commerce listing operands are readiness.
    if (request.collectionDirectory !== undefined && !hasCollectionDirectoryCapability(registry)) throw ready();
    const admitted = admitDiscoveryRequest(request, registry, release, context.feedWindow?.outsideFocus);
    context = {
      ...context,
      ...(admitted.text === undefined ? {} : { textQuery: admitted.text }),
      ...(admitted.textField === undefined ? {} : { textField: admitted.textField }),
    };
    if (admitted.collectionDirectory && !hasCollectionDirectoryCapability(registry)) throw ready();
    // Credited text is evidenced by its nested inner hits, so catalogue match evidence is not compiled for it.
    const matchEvidencePlan =
      admitted.text && admitted.textField === undefined
        ? compileMatchEvidence(compileText(admitted.text, { field: 'search_text', prefix: 't' }))
        : undefined;
    const realmPopulation = (context as DiscoveryContextWithRealm).realmPopulation;
    if (
      (request.realmId === undefined) !== (realmPopulation === undefined) ||
      (realmPopulation && realmPopulation.observation.realmId !== request.realmId)
    )
      throw new ProblemError('dependency_unavailable');
    let currentContext: DiscoveryContextWithRealm = { ...context };
    const directoryAfter: import('./cursor.ts').SearchSortValue[] = [];
    let directoryNextAfter: import('./cursor.ts').SearchSortValue[] | null = null;
    const kindDirectory = discoveryKindDirectory(registry);
    const taggedWork =
      admitted.kindCountLeaf === undefined ||
      admitted.filter === undefined ||
      !taggedWorkRemainingHasConcept(admitted.filter, admitted.kindCountLeaf)
        ? undefined
        : admitTaggedWorkPlan({
            filter: admitted.filter,
            kindCountLeaf: admitted.kindCountLeaf,
            sort: admitted.sort,
            limit: admitted.limit,
            registeredKinds: new Set(kindDirectory.map((entry) => entry.kind)),
          });
    if (taggedWork?.execution === 'preparing') throw ready();
    const taggedScanBound = taggedWorkHitScanBound(taggedWork, admitted.limit);
    const digestRegistry = (omitted: readonly DiscoveryOmittedKind[]) =>
      discoveryRegistryDigest(registry, kindDirectory, omitted);
    const about = context.aboutSearch;
    const introductions = about ?? context.feedIntroductions;
    const alternative =
      about?.alternativeFilter === undefined
        ? undefined
        : admitDiscoveryRequest(
            { representation: 'discovery-v1', filter: about.alternativeFilter },
            registry,
            release,
            false,
            '/alternativeFilter',
          ).filter;
    const feedRelease = introductions ? `${digest}:${introductions.scope}` : digest;
    const binding = {
      operation: 'subjects.search.discovery-v1',
      principal,
      request: {
        ...admitted.bindingRequest,
        realmObservation: realmPopulation?.observation ?? null,
        ...(introductions && { feedIntroductions: introductions.scope }),
        ...(about && {
          about: { terms: about.terms, includeNames: about.includeNames, alternative: alternative ?? null },
        }),
      },
    };
    const kindBinding = { ...binding, operation: `${binding.operation}.kinds` };
    const now = config.now();
    const nativeContext = { deadline: context.deadline };
    const prepare = (job: PublicFilterConsumerJob) =>
      config.prepare ? config.prepare(job) : config.consumer.repairStep(job, nativeContext);
    let coverage = openPublicFilterCoveragePage(config.consumer, nativeContext);
    let bookFreshness:
      | Readonly<{
          physicalTarget: string;
          incarnation: string;
          observed: ReturnType<DiscoveryConfiguration['asOf']>;
        }>
      | undefined;
    const observeBookFreshness = (
      { physicalTarget, incarnation }: { physicalTarget: string; incarnation: string },
      read: () => ReturnType<DiscoveryConfiguration['asOf']>,
    ) => {
      const observed = withRequestDeadline(context.deadline, async () => read());
      bookFreshness = { physicalTarget, incarnation, observed };
      void observed.catch(() => {});
    };
    const knownOmissions = registry.omittedKinds ?? [];
    let omittedReadsFinished = observeOmittedKinds === undefined;
    const omittedObservation =
      observeOmittedKinds &&
      withRequestDeadline(context.deadline, async () => {
        try {
          return await observeOmittedKinds();
        } finally {
          omittedReadsFinished = true;
        }
      });
    void omittedObservation?.catch(() => {});
    let checkedRegistryDigest: string | undefined;
    try {
      let queried!: PublicFilterQueriedObservation;
      let observationOpened = false;
      let refill: PublicFilterConsumerRefill | undefined;
      let repair: PublicFilterConsumerJob | undefined;
      let resumeBook: BookRankWindowCursor | undefined;
      let bookPublication: import('./search-context.ts').SearchObservation | undefined;
      let kindAfter = '';
      let kindPhysical: string | undefined;
      let terminalDirectory: { generation: number; scope: string } | undefined;
      const kindCursor = request.kindPage?.cursor;
      if (kindCursor) {
        const token = await decodeSearchCursor(config.keys, kindBinding, kindCursor, now);
        if (!token.ok)
          throw token.reason === 'expired' ? new ProblemError('search_restart_required') : invalid('/kindPage/cursor');
        if (typeof token.after[2] !== 'string' || typeof token.after[3] !== 'string') throw invalid('/kindPage/cursor');
        if (
          token.after.length === 5 &&
          token.after[3] === 'terminal-mixed-v1' &&
          typeof token.after[4] === 'string' &&
          /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.[A-Za-z0-9_-]{43}$/.test(token.after[4])
        ) {
          terminalDirectory = { generation: token.generation, scope: token.after[4] };
        } else if (token.after.length === 4) kindPhysical = token.after[3];
        else throw invalid('/kindPage/cursor');
        checkedRegistryDigest ??= digestRegistry(await (omittedObservation ?? knownOmissions));
        if (token.after[0] !== digest || token.after[1] !== checkedRegistryDigest)
          throw new ProblemError('search_restart_required');
        kindAfter = token.after[2];
      }
      const hitCursor = request.cursor;
      const homeCursor = isHomeViewCursor(hitCursor) ? hitCursor : undefined;
      const returning = context.bookStockRank?.kind === 'continue' ? context.bookStockRank.share : undefined;
      if (hitCursor && !homeCursor) {
        const token = await decodeDiscoveryCursor(config.keys, binding, hitCursor, now);
        if (!token.ok)
          throw token.reason === 'expired' ? new ProblemError('search_restart_required') : invalid('/cursor');
        checkedRegistryDigest ??= digestRegistry(await (omittedObservation ?? knownOmissions));
        if (token.state.release !== digest || token.state.registry !== checkedRegistryDigest)
          throw new ProblemError('search_restart_required');
        if (admitted.collectionDirectory) {
          // Directory pages recapture the identity frontier so newly eligible rows sort globally.
          if (token.state.retained || !parseCollectionDirectoryAfter(token.state.after))
            throw new ProblemError('search_restart_required');
          directoryAfter.push(...token.state.after);
        } else {
          if (!token.state.retained) throw new ProblemError('search_restart_required');
          queried = token.state.queried;
          const { execution, consumed, kind } = token.state.retained;
          if (kind === 'complete-book-window') {
            resumeBook = { queried, execution, consumed };
            bookPublication = token.state.retained.publication;
            if (returning) {
              if (principal !== 'anonymous' || queried.snapshot.kind !== 'pit')
                throw new ProblemError('search_restart_required');
              // A local credit only schedules the visit. Authenticate the whole
              // cursor, including its exact execution and page boundary, afresh.
              for (const peer of returning.peers) {
                const candidate = peer.cursor && (await decodeDiscoveryCursor(config.keys, binding, peer.cursor, now));
                if (!candidate || !candidate.ok || !isDeepStrictEqual(candidate.state, token.state))
                  throw new ProblemError('search_restart_required');
              }
            }
          } else {
            observationOpened = true;
            repair = token.state.repair;
            refill = {
              execution,
              consumed,
              size: taggedWorkEngineWindow({
                prepared: queried.snapshot.kind === 'prepared',
                remainingHits: admitted.limit,
                remainingRaw: taggedWorkRawBound(queried.snapshot.kind === 'prepared', taggedWork, admitted.limit),
              }),
            };
          }
        }
      }
      if (returning && !resumeBook) throw new ProblemError('search_restart_required');
      const conceptFilter =
        admitted.filter === undefined || !config.prepareConceptFilter
          ? undefined
          : await config.prepareConceptFilter({
              principal,
              request: admitted.bindingRequest,
              filter: admitted.filter,
              limit: admitted.limit,
              countCandidateLimit:
                admitted.kindCountLeaf === undefined ? 0 : Math.min(200, discoveryCandidateScanBound(admitted.limit)),
            });
      const alternativeConcept =
        alternative && config.prepareConceptFilter
          ? await config.prepareConceptFilter({
              principal,
              request: binding.request,
              filter: alternative,
              limit: admitted.limit,
              countCandidateLimit: 0,
            })
          : undefined;
      currentContext = {
        ...context,
        ...(conceptFilter ? { conceptFilter } : {}),
        ...(admitted.collectionDirectory
          ? { collectionQuery: collectionDirectoryQuery(admitted.collectionDirectory) }
          : {}),
      };
      // A guest can reopen the first page, a signed reader any consumed window.
      // Start at the original ordered key under fresh scope, disclosure and work admission.
      const opening = context.feedWindow ?? introductions?.opening;
      let feedAfter: (string | number | null)[] | undefined;
      if (opening) {
        if (
          request.cursor ||
          request.kindPage ||
          admitted.collectionDirectory ||
          (context.feedWindow && context.publishedHomeOrder) ||
          admitted.sort === 'rating'
        )
          throw invalid('/cursor');
        const budget = context.feedWindow?.candidateLimit;
        if (budget !== undefined && (!Number.isSafeInteger(budget) || budget < 2 * admitted.limit + 1))
          throw invalid('/limit');
        if (opening.after !== undefined) {
          let saved: unknown;
          try {
            saved = JSON.parse(opening.after);
          } catch {
            throw invalid('/cursor');
          }
          checkedRegistryDigest ??= digestRegistry(await (omittedObservation ?? knownOmissions));
          if (
            !Array.isArray(saved) ||
            saved.length !== 3 ||
            saved[0] !== feedRelease ||
            saved[1] !== checkedRegistryDigest ||
            !discoveryTuple(saved[2], admitted.sort)
          )
            throw new ProblemError('search_restart_required');
          feedAfter = saved[2];
        }
      }
      const nativePlan = compileDiscoveryCapture(
        {
          representation: 'discovery-v1',
          comparator: 'mixed-public-v1',
          filterDocument: taggedWork?.filter ?? admitted.filter,
          text: admitted.text,
          sort: admitted.sort,
          size: Math.min(200, 2 * admitted.limit + 1),
          pageSize: admitted.limit,
          ...(feedAfter ? { after: feedAfter } : {}),
          // Catalogue and soft-filter alternatives include Subjects without an About placement.
          // Their population is the ordinary indexed hard filter, never a new Feed scope.
          ...(introductions && introductions.scope !== 'all-subjects' && { feedIntroductions: introductions.scope }),
          ...((context.feedWindow || context.publishedHomeOrder || about?.scope === 'subjects') &&
            admitted.sort === 'id' && { descendingId: true as const }),
          ...(typeof request.text !== 'string' || admitted.textField !== undefined ? {} : { boost: request.text }),
          ...(admitted.textField === undefined
            ? {}
            : { textField: admitted.textField, creditQualifiers: admitted.creditQualifiers ?? [] }),
        },
        registry,
        release,
      );
      const home =
        !context.feedWindow && (!hitCursor || homeCursor)
          ? await config.openHomeOrder?.(nativePlan, homeCursor, binding, now)
          : undefined;
      if (homeCursor && !home) throw new ProblemError('search_restart_required');
      const ownerRead = <T>(keys: number, read: () => Promise<T>) => (home ? home.owner(keys, read) : read());
      let homeAfter = home?.after ?? feedAfter;
      const shelf = bookShelfSelection(request, context, admitted.filter);
      const bookView = !introductions && !context.feedWindow && isBookViewRequest(request);
      const terminalBook =
        bookView &&
        config.readBookRankWindow &&
        config.terminalAsOf &&
        !observationOpened &&
        (!request.cursor || resumeBook !== undefined) &&
        (!kindCursor || resumeBook !== undefined) &&
        !realmPopulation &&
        !admitted.collectionDirectory &&
        admitted.kindCountLeaf === undefined &&
        admitted.text &&
        !admitted.textField &&
        admitted.sort === 'relevance'
          ? await config.readBookRankWindow(nativePlan, resumeBook, () => omittedReadsFinished)
          : undefined;
      if (resumeBook && !terminalBook) throw new ProblemError('search_restart_required');
      if (context.bookStockRank?.kind === 'borrow' && !terminalBook) throw ready();
      const terminal =
        terminalBook ??
        (!introductions &&
        !context.feedWindow &&
        !observationOpened &&
        kindPhysical === undefined &&
        !realmPopulation &&
        !admitted.collectionDirectory &&
        admitted.kindCountLeaf === undefined &&
        !!admitted.text &&
        !admitted.textField &&
        config.terminalAsOf
          ? await config.readTerminal?.(nativePlan, terminalDirectory?.scope.slice(0, 36))
          : undefined);
      if (
        terminalDirectory &&
        (!terminal ||
          !('directory' in terminal) ||
          terminal.directory !== terminalDirectory.scope ||
          terminal.generation !== terminalDirectory.generation)
      )
        throw new ProblemError('search_restart_required');
      if (!observationOpened && !terminal && !home) {
        const selectedBookWindow =
          bookView &&
          !request.cursor &&
          kindPhysical === undefined &&
          !realmPopulation &&
          !admitted.collectionDirectory &&
          admitted.kindCountLeaf === undefined &&
          admitted.text !== undefined &&
          admitted.textField === undefined &&
          admitted.sort === 'relevance' &&
          coverage.queryBookFirstWindow;
        const captured = await (selectedBookWindow && coverage.captureBookFirstWindow
          ? coverage.captureBookFirstWindow(nativePlan)
          : coverage.capture(nativePlan, 'pit'));
        if (captured.status === 'preparing') {
          await prepare(captured.repair);
          throw ready();
        }
        if (captured.status !== 'captured') throw ready();
        queried = captured.queried;
        observationOpened = true;
        repair = captured.repair;
      }
      if (admitted.text !== undefined && admitted.textField === undefined && config.currentTextMatches) {
        const { physicalTarget } = terminal ?? queried.consumer;
        const currentTextMatches = (subject: IndexedSubject, query: TextNode) =>
          config.currentTextMatches!(physicalTarget, subject, query);
        const text = {
          currentTextMatches,
          ...(config.currentTextProjection ? { currentTextProjection: config.currentTextProjection } : {}),
        };
        context = { ...context, ...text };
        currentContext = { ...currentContext, ...text };
      }
      const hits: DiscoveryUnionHit[] = [];
      const selectedRaw = new Map<string, DiscoveryEngineHit>();
      const selectedIdentity = (key: DiscoveryUnionHit['key']) =>
        JSON.stringify([key.owner, key.kind, key.route, key.id]);
      const seen = new Set<string>();
      const prior = new Set<string>();
      const witnesses = new Map<string, number>();
      let finalCurrent: (() => Promise<boolean>) | undefined;
      const bookCandidateChecks: BookPageDisclosureCheck[] = [];
      const title =
        !realmPopulation &&
        !introductions &&
        !context.feedWindow &&
        !home &&
        !admitted.textField &&
        !admitted.collectionDirectory &&
        admitted.kindCountLeaf === undefined
          ? bookTitleQuery(request.text, admitted.sort, admitted.filter)
          : undefined;
      const titleSource = title && registry.entries.find((entry) => entry.owner === 'semantic')?.source;
      const titleChecks: (() => Promise<boolean>)[] = [];
      // The Book tag clause deliberately nominates overflow rows. A stable false
      // consumes its raw rank; the native coverage still closes the whole page.
      const currentRows = (
        candidates: readonly DiscoveryEngineHit[],
        bookTerms?: DiscoveryEngineResult['bookTerms'],
        remaining?: number,
        observedExhausted?: boolean,
        retainLookahead?: (key: DiscoveryKey) => void,
        titleSubjects?: Map<DiscoveryEngineHit, IndexedSubject>,
      ) =>
        ownerRead(candidates.length, () =>
          currentDiscoveryCandidates(
            registry,
            about ? candidates.filter(({ key }) => key.owner === 'semantic') : candidates,
            admitted.filter,
            release,
            {
              ...currentContext,
              ...(matchEvidencePlan ? { matchEvidencePlan } : {}),
              ...(bookView && { allowDefiniteRelationNonmatches: true }),
              ...(bookTerms !== undefined &&
                currentContext.currentTextProjection === 'terms' && {
                  initialBookTerms: bookTerms,
                  ...(bookView &&
                    config.bookCandidateChecksForPage && {
                      retainBookCandidateClose: (check: BookPageDisclosureCheck) => bookCandidateChecks.push(check),
                    }),
                  ...(bookView &&
                    remaining !== undefined && {
                      bookPage: {
                        remaining,
                        seen,
                        ...(bookTerms &&
                          hits.length === 0 &&
                          config.readBookPageSummaries &&
                          retainLookahead && {
                            readSummaries: config.readBookPageSummaries,
                            exhausted: observedExhausted === true,
                            retainLookahead,
                          }),
                      },
                    }),
                  ...(bookView &&
                    admitted.text &&
                    config.currentBookTextMatches && {
                      currentBookTextBatch: (subjects: readonly IndexedSubject[]) =>
                        config.currentBookTextMatches!(
                          terminal?.physicalTarget ?? queried.consumer.physicalTarget,
                          subjects,
                          admitted.text!,
                        ),
                    }),
                }),
              ...(config.observeSubjectRefusal && { observeSubjectRefusal: config.observeSubjectRefusal }),
            },
            config.disclosure,
            titleSubjects,
          ),
        );
      // Content checks current Subject candidates only, after Search has applied the reader's
      // independent disclosure, filter and realm. Keep the original current map for Search FINAL.
      async function eligibleSubjects(
        current: ReadonlyMap<DiscoveryEngineHit, DiscoveryUnionHit>,
        stage: 'candidates' | 'publish',
      ) {
        if (!introductions) return;
        if (about) {
          // A soft condition can admit only an already disclosed hard match. Use the
          // same native evidence and disclosure as the hard filter, including at close.
          const matches =
            alternative && current.size
              ? await currentDiscoveryCandidates(
                  registry,
                  [...current.keys()],
                  alternative,
                  release,
                  {
                    ...context,
                    allowDefiniteRelationNonmatches: true,
                    ...(alternativeConcept && { conceptFilter: alternativeConcept }),
                  },
                  config.disclosure,
                )
              : undefined;
          const ids = new Set<string>();
          for (const { key } of matches?.values() ?? []) if (key.owner === 'semantic') ids.add(key.id);
          return about.select([...current.values()], ids, stage);
        }
        const ids = new Set<string>();
        for (const { key } of current.values()) if (key.owner === 'semantic') ids.add(key.id);
        return ids.size ? context.feedIntroductions!.select([...ids]) : ids;
      }
      const checkTitleSubjects = async (rows: readonly DiscoveryEngineHit[]) => {
        const subjects = new Map<DiscoveryEngineHit, IndexedSubject>();
        if (rows.length)
          await currentDiscoveryCandidates(
            registry,
            rows,
            admitted.filter,
            release,
            currentContext,
            config.disclosure,
            subjects,
          );
        return subjects;
      };
      const selectRows = async (
        candidates: readonly DiscoveryEngineHit[],
        observedExhausted: boolean,
        bookTerms?: DiscoveryEngineResult['bookTerms'],
      ) => {
        const remaining = admitted.limit - hits.length;
        let lookahead: DiscoveryEngineHit | undefined;
        const titleSubjects = titleSource ? new Map<DiscoveryEngineHit, IndexedSubject>() : undefined;
        const current = await currentRows(
          candidates,
          bookTerms,
          remaining,
          observedExhausted,
          (key) => {
            lookahead = candidates.find((candidate) => candidate.key === key);
            if (!lookahead) throw ready();
          },
          titleSubjects,
        );
        const grouped =
          title && titleSource && titleSubjects && currentContext.currentTextMatches
            ? await groupedBookEditions({
                source: titleSource,
                release,
                title,
                match: currentContext.currentTextMatches,
                subjects: titleSubjects,
                async more(ids) {
                  if (terminal || !coverage.titleWorkCandidates) return new Map();
                  const nominees = await coverage.titleWorkCandidates(ids).catch((error: unknown) => {
                    const { reason } = coverage.failure(error);
                    if (request.cursor && (reason === 'observation_lost' || reason === 'incarnation_changed'))
                      throw new ProblemError('search_restart_required');
                    throw ready();
                  });
                  return checkTitleSubjects(
                    nominees.filter((candidate): candidate is DiscoveryEngineHit => 'key' in candidate),
                  );
                },
                recheck: checkTitleSubjects,
                closing: titleChecks,
              })
            : undefined;
        // A prior private activity may suppress a discovery. Consult that
        // bounded set only after ordinary current disclosure, never as authority.
        const recent = context.feedWindow?.recentObjects;
        const subjects = await eligibleSubjects(current, 'candidates');
        const selected = selectCurrentPredicatePage(candidates, current, {
          identity: (_candidate, hit) => {
            if (!hit) return;
            const { key } = hit;
            if (key.owner === 'semantic' && grouped?.has(key.id)) return;
            if (key.owner === 'semantic' && subjects && !subjects.has(key.id)) return;
            if (key.owner !== 'semantic' && introductions && introductions.scope !== 'mixed') return;
            const object = `${key.owner}:${key.id}`;
            if (!recent?.has(object)) return predicateIdentity(key);
            prior.add(object);
            return;
          },
          limit: remaining,
          exhausted: observedExhausted,
          seen,
          ...(lookahead !== undefined && { lookahead }),
        });
        hits.push(...selected.hits);
        const selectedHits = new Set(selected.hits);
        for (const [raw, hit] of current) if (selectedHits.has(hit)) selectedRaw.set(selectedIdentity(hit.key), raw);
        for (const [kind, count] of kindWitnessCounts(selected.witnesses))
          witnesses.set(kind, (witnesses.get(kind) ?? 0) + count);
        return { selected, current };
      };
      let last: Extract<DiscoveryConsumerQuery, { status: 'queried' }> | undefined;
      let feedFirst: DiscoveryEngineHit['sort'] | undefined;
      let feedNext: DiscoveryEngineHit['sort'] | undefined;
      let consumed = 0;
      let examined = 0;
      let exhausted = false;
      let retained = false;
      let failed = false;
      try {
        if (kindPhysical !== undefined && kindPhysical !== canonicalize(terminalBook?.consumer ?? queried.consumer))
          throw new ProblemError('search_restart_required');
        if (admitted.collectionDirectory) {
          const identities: string[] = [];
          const identitySeen = new Set<string>();
          const scanBound = COLLECTION_DIRECTORY_SCAN_BOUND;
          let refillDirectory = refill;
          for (;;) {
            const batch = await coverage.queryDiscovery(queried, refillDirectory);
            if (batch.status !== 'queried') {
              retained = batch.status === 'preparing';
              if (retained && repair) await config.prepare?.(repair);
              if (
                batch.status === 'unavailable' &&
                (batch.reason === 'incarnation_changed' || batch.reason === 'observation_lost') &&
                request.cursor
              )
                throw new ProblemError('search_restart_required');
              throw ready();
            }
            last = batch;
            queried = batch.queried;
            const { window, result } = batch;
            if (
              !Number.isSafeInteger(window.examined) ||
              window.examined < 0 ||
              typeof window.exhausted !== 'boolean' ||
              window.positions.length !== result.hits.length
            )
              throw ready();
            examined += window.examined;
            if (examined > scanBound) throw ready();
            for (const candidate of result.hits) {
              if (candidate.key.kind !== 'collection' || identitySeen.has(candidate.key.id)) continue;
              identitySeen.add(candidate.key.id);
              identities.push(candidate.key.id);
            }
            await coverage.consume(batch.execution, window.examined, window.exhausted);
            consumed = window.examined;
            exhausted = window.exhausted;
            if (exhausted) break;
            const remaining = scanBound - examined;
            if (remaining < 1) throw ready();
            refillDirectory = {
              execution: batch.execution,
              consumed: window.examined,
              size: Math.min(200, remaining),
            };
          }
          if (!last || !exhausted) throw ready();
          const adapter = registry.getOwnerAdapter?.('collection');
          if (!adapter || adapter.kind !== 'collection' || !registry.getOwnerAdapter) throw ready();
          const paged = await executeCollectionDirectory({
            identities,
            readCurrent: adapter.readCurrent,
            async revalidate(summaries, context) {
              const revalidated = await disclosure.revalidateOwnerCurrentSummaries(
                { readCurrent: (kind, ids, context) => registry.getOwnerAdapter!(kind).readCurrent(ids, context) },
                [...summaries].map(([id, value]) => ({ candidate: id, kind: 'collection' as const, id, value })),
                context,
              );
              const current = new Map<string, DiscoveryOwnerMetadataSummary<'collection'>>();
              for (const entry of revalidated) {
                if (entry) current.set(entry.id, entry.value as DiscoveryOwnerMetadataSummary<'collection'>);
              }
              return current;
            },
            selection: admitted.collectionDirectory,
            context: currentContext,
            after: directoryAfter,
            limit: admitted.limit,
          });
          for (const hit of projectCollectionDirectoryPage(paged)) {
            hits.push(hit);
            witnesses.set(hit.key.kind, (witnesses.get(hit.key.kind) ?? 0) + 1);
          }
          directoryNextAfter = paged.nextAfter;
          exhausted = paged.exhausted;
        }
        if (terminal) {
          // Freshness is presentation evidence for this physical window.
          // Current native disclosure still closes the projected page.
          if (terminalBook)
            observeBookFreshness(terminalBook, () => config.terminalAsOf!(terminalBook, !terminalBook.hits.length));
          if (resumeBook)
            for (const { key } of terminal.hits.slice(0, resumeBook.consumed)) seen.add(predicateIdentity(key));
          const { selected, current } = await selectRows(terminal.hits, true, terminalBook?.bookTerms);
          consumed = selected.consumed;
          exhausted = consumed === terminal.hits.length;
          if (!terminalBook) {
            if (!exhausted || !selected.exhausted) throw ready();
            finalCurrent = async () => isDeepStrictEqual(current, await currentRows(terminal.hits));
          }
          if ((!exhausted && hits.length !== admitted.limit) || (resumeBook && consumed <= resumeBook.consumed))
            throw ready();
        }
        if (home) {
          const scanBound = taggedWorkRawBound(false, undefined, admitted.limit);
          const original: Array<{
            rows: readonly DiscoveryEngineHit[];
            current: Awaited<ReturnType<typeof currentRows>>;
          }> = [];
          for (let round = 0; round < 3 && examined < scanBound; round++) {
            const size = Math.min(200, scanBound - examined, 2 * (admitted.limit - hits.length) + 1);
            const rows = await home.read(homeAfter, size);
            if (rows.length > size) throw ready();
            examined += rows.length;
            const { selected, current } = await selectRows(rows, rows.length < size);
            original.push({ rows, current });
            if (selected.consumed > 0) {
              feedFirst ??= rows[0]!.sort;
              homeAfter = rows[selected.consumed - 1]!.sort;
            }
            exhausted = rows.length < size && selected.consumed === rows.length;
            if (exhausted || hits.length === admitted.limit) break;
          }
          // Home can advance a sparse window when a selected Post is no longer readable.
          if (!exhausted && ((!introductions && hits.length !== admitted.limit) || !homeAfter)) throw ready();
          finalCurrent = async () => {
            for (const { rows, current } of original)
              if (!isDeepStrictEqual(current, await currentRows(rows))) return false;
            return true;
          };
        }
        let preparedTraversal = !terminal && !home && queried.snapshot.kind === 'prepared';
        let feedPrefix = false;
        scan: while (!terminal && !home) {
          const scanBound = Math.min(
            taggedWorkRawBound(preparedTraversal, taggedWork, admitted.limit),
            context.feedWindow?.candidateLimit ?? Infinity,
          );
          for (let round = 0; !admitted.collectionDirectory && round < 3; round++) {
            const batch = await (bookView &&
            !refill &&
            !preparedTraversal &&
            round === 0 &&
            coverage.queryBookFirstWindow
              ? coverage.queryBookFirstWindow(queried)
              : coverage.queryDiscovery(queried, refill, shelf));
            if (batch.status !== 'queried') {
              retained = batch.status === 'preparing';
              if (retained && repair) await config.prepare?.(repair);
              if (
                batch.status === 'unavailable' &&
                (batch.reason === 'incarnation_changed' || batch.reason === 'observation_lost') &&
                request.cursor
              )
                throw new ProblemError('search_restart_required');
              throw ready();
            }
            last = batch;
            queried = batch.queried;
            preparedTraversal = queried.snapshot.kind === 'prepared';
            const { window, result } = batch;
            if (
              !Number.isSafeInteger(window.examined) ||
              window.examined < 0 ||
              typeof window.exhausted !== 'boolean' ||
              window.positions.length !== result.hits.length ||
              window.positions.some(
                (position, index) =>
                  !Number.isSafeInteger(position) ||
                  position < 0 ||
                  position >= window.examined ||
                  (index > 0 && position <= window.positions[index - 1]!),
              )
            )
              throw ready();
            examined += window.examined;
            if (examined > scanBound) throw ready();
            if (bookView && !bookFreshness && queried.snapshot.kind === 'pit') {
              // Presentation evidence can run during current owner work.
              // FINAL still authorizes the exact ranked window after projection.
              const ranked = queried;
              observeBookFreshness(ranked.consumer, () =>
                config.asOf(ranked, window.exhausted && !result.hits.length && !hits.length),
              );
            }
            const inRealm = new Set<string>();
            if (realmPopulation) {
              const subjects = result.hits.filter((candidate) => candidate.key.owner === 'semantic');
              for (let offset = 0; offset < subjects.length; offset += 160) {
                const batch = subjects.slice(offset, offset + 160);
                const members = await realmPopulation.contains(batch.map((candidate) => candidate.key.id));
                for (let index = 0; index < batch.length; index++) {
                  const candidate = batch[index]!;
                  if (members[index]) inRealm.add(`${candidate.key.owner}:${candidate.key.kind}:${candidate.key.id}`);
                }
              }
            }
            const selectedCandidates = realmPopulation
              ? result.hits.filter((candidate) =>
                  inRealm.has(`${candidate.key.owner}:${candidate.key.kind}:${candidate.key.id}`),
                )
              : result.hits;
            const { selected } = await selectRows(
              selectedCandidates,
              window.exhausted,
              selectedCandidates === result.hits ? result.bookTerms : undefined,
            );
            // Realm qualification can leave gaps between the selected and raw positions.
            const lastUsed = selectedCandidates[selected.consumed - 1];
            consumed =
              !lastUsed || selected.consumed === selectedCandidates.length
                ? window.examined
                : window.positions[result.hits.indexOf(lastUsed)]! + 1;
            if (opening?.onFirst && consumed) feedFirst ??= result.hits[0]?.sort;
            if (context.feedWindow && consumed && result.hits.length) {
              // A Realm can reject the entire window, including the last raw candidate.
              // Keep the encrypted frontier in raw order, stopping before any unconsumed hit.
              const through = consumed === window.examined ? result.hits.at(-1) : lastUsed;
              if (through) feedNext = through.sort;
            }
            exhausted = consumed === window.examined && window.exhausted;
            // A private duplicate or a declined placement still consumes its raw position.
            // Keep only the authorized prefix when a bounded Feed window can advance.
            feedPrefix =
              (introductions
                ? consumed > 0 && (!context.feedWindow || !!feedNext)
                : !!feedNext && prior.size > 0 && prior.size + hits.length >= admitted.limit) &&
              (round === 2 || examined === scanBound);
            const complete = exhausted || hits.length === admitted.limit || feedPrefix;
            await coverage.consume(batch.execution, consumed, complete);
            if (complete) break;
            const remaining = scanBound - examined;
            const size = taggedWorkEngineWindow({
              prepared: preparedTraversal,
              remainingHits: admitted.limit - hits.length,
              remainingRaw: remaining,
            });
            if (size < 1) break;
            refill = {
              execution: batch.execution,
              consumed,
              size,
            };
          }
          if (!last || (!exhausted && hits.length < admitted.limit)) {
            if (taggedWork && !request.cursor && !admitted.collectionDirectory && !preparedTraversal) {
              // Sparse direct output cannot publish a useful cursor. Retire its observation,
              // then materialize this same admitted predicate, source and canonical order.
              await coverage.dispose();
              bookCandidateChecks.length = 0;
              if (observationOpened) {
                await config.consumer.closeObservation(queried, nativeContext);
                observationOpened = false;
              }
              coverage = openPublicFilterCoveragePage(config.consumer, nativeContext);
              const prepared = await coverage.capture(nativePlan, 'prepared');
              if (prepared.status === 'preparing') {
                await prepare(prepared.repair);
                throw ready();
              }
              if (prepared.status !== 'captured') throw ready();
              queried = prepared.queried;
              observationOpened = true;
              repair = prepared.repair;
              preparedTraversal = true;
              refill = undefined;
              hits.length = 0;
              selectedRaw.clear();
              seen.clear();
              witnesses.clear();
              last = undefined;
              consumed = 0;
              examined = 0;
              exhausted = false;
              continue scan;
            }
          }
          break scan;
        }
        if (!terminal && !home && !feedPrefix && (!last || (!exhausted && hits.length < admitted.limit))) {
          // Advance actual finite preparation, never publish an empty cursor chain.
          if (repair) {
            await prepare(repair);
            retained = true;
          }
          throw ready();
        }
        const continuation = request.cursor !== undefined || kindAfter !== '';
        let kindWitnesses = continuation ? new Map<string, number>() : new Map(witnesses);
        let kindExhausted = exhausted && !continuation;
        let aggregateProof = false;
        if (admitted.kindCountLeaf !== undefined && !continuation) {
          // Whole-predicate kind counts need their own executed population. A disclosed
          // hit sample cannot certify that total; failure leaves chips unavailable.
          kindWitnesses = new Map();
          kindExhausted = false;
          const countCoverage = openPublicFilterCoveragePage(config.consumer, nativeContext);
          let countQueried: PublicFilterQueriedObservation | undefined;
          let countFailed = false;
          try {
            const countSize = Math.min(200, taggedScanBound);
            const countSort = admitted.text ? 'relevance' : 'name';
            const countPlan = compileDiscoveryCapture(
              {
                representation: 'discovery-v1',
                comparator: 'mixed-public-v1',
                filterDocument: admitted.countFilter,
                text: admitted.text,
                sort: countSort,
                size: countSize,
                pageSize: admitted.limit,
                ...(typeof request.text !== 'string' || admitted.textField !== undefined
                  ? {}
                  : { boost: request.text }),
                ...(admitted.textField === undefined
                  ? {}
                  : { textField: admitted.textField, creditQualifiers: admitted.creditQualifiers ?? [] }),
              },
              registry,
              release,
            );
            const captured = await countCoverage.capture(countPlan, 'pit');
            if (captured.status === 'preparing') {
              await prepare(captured.repair);
              throw ready();
            }
            if (captured.status !== 'captured') throw ready();
            countQueried = captured.queried;
            const countBatch = await countCoverage.queryDiscovery(countQueried);
            if (countBatch.status !== 'queried') {
              if (countBatch.status === 'preparing') {
                await prepare(captured.repair);
              }
              throw ready();
            }
            countQueried = countBatch.queried;
            const { window, result } = countBatch;
            if (
              !Number.isSafeInteger(window.examined) ||
              window.examined < 0 ||
              window.examined > countSize ||
              typeof window.exhausted !== 'boolean' ||
              window.positions.length !== result.hits.length ||
              window.positions.some(
                (position, index) =>
                  !Number.isSafeInteger(position) ||
                  position < 0 ||
                  position >= window.examined ||
                  (index > 0 && position <= window.positions[index - 1]!),
              )
            )
              throw ready();

            const inRealm = new Set<string>();
            if (realmPopulation) {
              const subjects = result.hits.filter((candidate) => candidate.key.owner === 'semantic');
              for (let offset = 0; offset < subjects.length; offset += 160) {
                const batch = subjects.slice(offset, offset + 160);
                const members = await realmPopulation.contains(batch.map((candidate) => candidate.key.id));
                for (let index = 0; index < batch.length; index++) {
                  const candidate = batch[index]!;
                  if (members[index]) inRealm.add(`${candidate.key.owner}:${candidate.key.kind}:${candidate.key.id}`);
                }
              }
            }
            const selected = realmPopulation
              ? result.hits.filter((candidate) =>
                  inRealm.has(`${candidate.key.owner}:${candidate.key.kind}:${candidate.key.id}`),
                )
              : result.hits;
            const current = await currentDiscoveryCandidates(
              registry,
              selected,
              admitted.countFilter,
              release,
              {
                ...currentContext,
                ...(matchEvidencePlan ? { matchEvidencePlan } : {}),
              },
              config.disclosure,
            );
            const subjects: { id: string; type: string }[] = [];
            for (const candidate of selected) {
              const hit = current.get(candidate);
              if (!hit) continue;
              subjects.push({ id: hit.key.id, type: hit.key.kind });
            }
            const kindCounts = proveCurrentKindCounts({
              subjects,
              directory: kindDirectory.map((entry) => entry.kind),
              complete: false,
            });
            for (const [kind, evidence] of kindCounts) if ('value' in evidence) kindWitnesses.set(kind, evidence.value);
            kindExhausted = window.exhausted;
            await countCoverage.consume(countBatch.execution, window.examined, true);
            await countCoverage.finish();
            aggregateProof = window.exhausted;
          } catch (error) {
            countFailed = true;
            if (
              (error instanceof ProblemError || error instanceof SearchOperationError) &&
              error.code === 'search_restart_required'
            )
              throw error;
            kindWitnesses = new Map();
            kindExhausted = false;
            aggregateProof = false;
          } finally {
            await countCoverage.dispose();
            if (countQueried) {
              try {
                await config.consumer.closeObservation(countQueried, nativeContext);
              } catch (error) {
                if (!countFailed) throw error;
              }
            }
          }
        }
        const execution = last;
        let stockRank: BookRankWindowCursor | undefined;
        const bookExhausted =
          bookView &&
          exhausted &&
          !request.kindPage?.cursor &&
          queried?.snapshot.kind === 'pit' &&
          coverage.closeExhausted !== undefined;
        const closed = home
          ? {
              async finish() {
                if (!finalCurrent || !(await finalCurrent())) throw ready();
                await home.finish();
              },
            }
          : terminalBook
            ? { finish: terminalBook.finishBook }
            : terminal && 'finish' in terminal
              ? {
                  async finish() {
                    if (!finalCurrent || !(await finalCurrent()) || !(await terminal.finish())) throw ready();
                  },
                }
              : bookExhausted
                ? { finish: () => coverage.finish(undefined, 'close-exhausted') }
                : bookView && !exhausted && queried.snapshot.kind === 'pit'
                  ? { finish: () => coverage.finish(undefined, 'keep-cursor') }
                  : coverage;
        config.bookCandidateChecksForPage?.(bookCandidateChecks);
        const page = await disclosure.finishDiscoveryDisclosure(closed, async () => {
          await realmPopulation?.finish();
          const entries = kindDirectory;
          if (kindAfter && !entries.some((entry) => entry.kind === kindAfter)) throw invalid('/kindPage/cursor');
          const remaining = entries.filter((entry) => entry.kind > kindAfter);
          const selected = remaining.slice(0, admitted.kindLimit);
          // Kind chips use this execution's current witnesses. Continuations stay
          // unavailable; exact totals need exhausted aggregate proof.
          const values = projectKindDirectoryCounts(registry, selected, {
            continuation,
            exhausted: kindExhausted,
            aggregateProof,
            witnesses: kindWitnesses,
          });
          const omitted = omittedObservation ? await omittedObservation : knownOmissions;
          const registryDigest = () => (checkedRegistryDigest ??= digestRegistry(omitted));
          const physical = terminal ?? queried?.consumer;
          if (
            bookFreshness &&
            (bookFreshness.physicalTarget !== physical?.physicalTarget ||
              bookFreshness.incarnation !== physical?.incarnation)
          )
            throw new ProblemError('search_restart_required');
          const empty = exhausted && !hits.length;
          const currentObservation = home
            ? new Date(home.cutAt).toISOString()
            : await (bookFreshness?.observed ??
                (terminal ? config.terminalAsOf!(terminal, empty) : config.asOf(queried, empty)));
          // The receiving listener still needs its current native observation.
          // A complete public pair can only finish the original signed cut.
          if (bookPublication && (!terminalBook || !exhausted)) throw new ProblemError('search_restart_required');
          const observed = bookPublication ?? currentObservation;
          if (about && hits.length) {
            // Content reads happen outside the Search owner snapshot. Reopen the selected
            // Subjects before closing their exact placements. A withdrawal consumes its slot.
            const raw = hits.map((hit) => selectedRaw.get(selectedIdentity(hit.key))!);
            const current = await currentRows(raw);
            const confirmed = await eligibleSubjects(current, 'publish');
            hits.length = 0;
            for (const candidate of raw) {
              const hit = current.get(candidate);
              if (hit?.key.owner === 'semantic' && confirmed?.has(hit.key.id)) hits.push(hit);
            }
          }
          const projected: DiscoveryPage = {
            hits: boundMatchEvidencePage(
              hits.map((hit) => ({
                ...hit,
                matchEvidence:
                  hit.matchEvidence ??
                  (hit.summary.kind === 'subject' ? { state: 'absent' as const } : { state: 'unsupported' as const }),
              })),
            ),
            kinds: { values, next: null, omitted: [...omitted] },
            applicability: discoveryFilterApplicability(registry, selectedKindsForApplicability(admitted.filter)),
            next: null,
            ...(typeof observed === 'string'
              ? { as_of: observed, freshness: { state: 'unavailable' as const } }
              : observed),
          };
          // Owner replies and metadata must pass the actual transport contract before any token is signed.
          admitDiscoveryPage(projected);
          const bookCursor = exhausted
            ? undefined
            : terminalBook
              ? terminalBook.retain(consumed)
              : config.stockBookRank && bookView && !request.cursor && execution
                ? (stockRank = coverage.retainStockRank?.(execution.execution, consumed))
                : undefined;
          const bookState = (cursor: BookRankWindowCursor): import('./cursor.ts').DiscoveryCursorState => ({
            release: digest,
            registry: registryDigest(),
            queried: cursor.queried,
            after: [],
            retained: {
              kind: 'complete-book-window',
              execution: cursor.execution,
              consumed: cursor.consumed,
            },
          });
          const bookNext = (cursor: BookRankWindowCursor) =>
            encodeDiscoveryCursor(config.keys, binding, bookState(cursor), now);
          if (context.feedWindow && !exhausted && !feedNext) throw ready();
          // A mixed Feed may consume only a prefix. Retain native ordered keys,
          // never a visible row count or the end of an unconsumed selection.
          context.feedWindow?.onPositions?.(
            projected.hits.map(({ key }) => {
              const candidate = selectedRaw.get(selectedIdentity(key));
              if (!candidate) throw ready();
              return JSON.stringify([feedRelease, registryDigest(), candidate.sort]);
            }),
          );
          if (opening?.onFirst && !feedAfter && feedFirst) {
            // Reopen at the original first identifier, including that item. The two
            // nonempty tie-breakers sort strictly after empty strings, even for a
            // descending identifier. Newer arrivals cannot push this window away.
            const start = [...feedFirst.slice(0, -2), '', ''];
            opening.onFirst(JSON.stringify([feedRelease, registryDigest(), start]));
          }
          projected.next = exhausted
            ? null
            : context.feedWindow
              ? JSON.stringify([feedRelease, registryDigest(), feedNext])
              : home
                ? await home.cursor(homeAfter!)
                : bookCursor
                  ? await bookNext(bookCursor)
                  : await encodeDiscoveryCursor(
                      config.keys,
                      binding,
                      admitted.collectionDirectory
                        ? {
                            release: digest,
                            registry: registryDigest(),
                            queried,
                            after: directoryNextAfter!,
                          }
                        : {
                            release: digest,
                            registry: registryDigest(),
                            queried,
                            after: [],
                            retained: { execution: execution!.execution, consumed },
                            ...(repair ? { repair } : {}),
                          },
                      now,
                    );
          const kindsNext = () =>
            home || remaining.length <= selected.length
              ? null
              : encodeSearchCursor(
                  config.keys,
                  kindBinding,
                  {
                    generation: terminal && 'generation' in terminal ? terminal.generation : 1,
                    after: [
                      digest,
                      registryDigest(),
                      selected.at(-1)!.kind,
                      ...(terminal && 'directory' in terminal
                        ? ['terminal-mixed-v1', terminal.directory]
                        : [canonicalize(terminalBook?.consumer ?? queried.consumer)!]),
                    ],
                  },
                  now,
                );
          projected.kinds.next = await kindsNext();
          if (returning && terminalBook) {
            returning.retainCursors(async () => ({
              next: bookCursor ? await bookNext(bookCursor) : null,
              kindsNext: await kindsNext(),
            }));
          }
          if (stockRank && context.bookStockRank?.kind === 'open') {
            const rank = stockRank;
            if (execution && execution.window.exhausted && execution.window.examined === execution.result.hits.length) {
              context.bookDisclosure?.session?.start(rank, execution.result.hits, binding, bookState(rank), now);
            }
            context.bookStockRank.share?.retainCursors(async () => ({
              next: await bookNext(rank),
              kindsNext: await kindsNext(),
            }));
          }
          // The two cursor encoders enforce the same nonempty Search token bound as the page schema.
          await retain(projected, {
            primary: (keys) =>
              ownerRead(keys.length, () =>
                currentDiscoveryPrimaryCandidates(registry, keys, admitted.filter, release, currentContext),
              ),
            async selected(keys) {
              const inputs = keys.map((key) => selectedRaw.get(selectedIdentity(key)));
              const raw = [...new Set(inputs.flatMap((candidate) => (candidate ? [candidate] : [])))];
              const current = await ownerRead(raw.length, () =>
                currentDiscoveryCandidates(registry, raw, admitted.filter, release, currentContext, config.disclosure),
              );
              // Reopen Search disclosure here. Content closes the exact selected placement after this
              // read, so a withdrawn introduction consumes its position without rewinding other hits.
              return inputs.map((candidate, index) => {
                const hit = candidate && current.get(candidate);
                return hit && selectedIdentity(hit.key) === selectedIdentity(keys[index]!) ? hit : undefined;
              });
            },
          });
          for (const check of titleChecks) if (!(await check())) throw new ProblemError('search_restart_required');
          return projected;
        });
        if (stockRank && context.bookStockRank?.kind === 'open') {
          const { queried, execution } = stockRank;
          context.bookStockRank.retained({ queried, execution });
        }
        if (page.next !== null && (stockRank || terminalBook)) context.bookDisclosure?.continued?.(page.next);
        retained = page.next !== null && !admitted.collectionDirectory && !context.feedWindow;
        return page;
      } catch (error) {
        failed = true;
        throw error;
      } finally {
        if (
          !failed &&
          exhausted &&
          !terminal &&
          observationOpened &&
          queried.snapshot.kind === 'pit' &&
          (bookView ||
            (!retained &&
              !request.cursor &&
              !kindCursor &&
              !context.feedWindow &&
              !introductions &&
              !admitted.collectionDirectory &&
              coverage.ownsAssetPit?.(queried))) &&
          coverage.closeExhausted
        ) {
          await coverage.closeExhausted();
        } else {
          await coverage.dispose();
          if (!retained && observationOpened && (!failed || coverage.mayCloseObservationOnFailure?.() !== false)) {
            try {
              await config.consumer.closeObservation(queried, nativeContext);
            } catch (error) {
              // Cleanup of a lost physical observation must not replace its restart/readiness error.
              if (!failed) throw error;
            }
          }
        }
      }
    } finally {
      try {
        await coverage.dispose();
      } finally {
        await Promise.allSettled([omittedObservation, bookFreshness?.observed]);
      }
    }
  };
  return async (...args) => {
    try {
      return await execute(...args);
    } catch (error) {
      if (error instanceof ProblemError || error instanceof SearchOperationError) throw error;
      if (error instanceof CollectionDiscoveryReadinessError) throw error;
      // Owner source/native decoder failures are readiness for the whole response, never absence.
      throw ready();
    }
  };
}

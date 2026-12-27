import { isDeepStrictEqual } from 'node:util';
import { relationFacetProperty, type DiscoveryFilterDocument, type FilterRelease } from '@rezics/filter';
import type { AccessClient } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  openingBookTermContentClose,
  openingBookTermKeywordPage,
  openingBookTermRelease,
} from '../semantic/search-candidate-page.ts';
import type { BookPageSummaries } from '../semantic/summaries.ts';
import { validateAccountSnapshot } from './account-discovery.ts';
import {
  MAX_ACCOUNT_DISCOVERY_BATCH,
  type DiscoveryReadContext,
  type DiscoveryRegistry,
  type DiscoveryOwnerRegistry,
  type DiscoveryOwnerKey,
  type IndexedAccount,
  type DiscoveryEngineHit,
  type DiscoveryEngineResult,
  type DiscoveryKey,
  type DiscoveryUnionKey,
  type DiscoveryUnionHit,
  type DiscoveryRegistration,
  type AccountSnapshot,
  type AccountDiscoverySource,
} from './discovery.ts';
import type { DiscoveryCandidate } from './discovery-query.ts';
import { ownerDisclosurePorts, type DiscoveryOwnerCandidate } from './discovery-hydration.ts';
import { discloseOwnerHits, type SearchDisclosureApplication } from './disclosure-application.ts';
import { currentRelationProperties } from './current-filter-plan.ts';
import { currentDiscoveryFilter } from './discovery-filter.ts';
import type { ConceptFilterExecution } from './concept-browse-statements.ts';
import { checkHits, type BookKeywordClose } from './disclosure/check.ts';
import { SearchUnavailableError } from './opensearch.ts';
import type { BookPageDisclosureCheck } from './public-filter-coverage-page.ts';
import {
  matchesSourceAnchorPosition,
  REQUEST_SOURCE_KEYS,
  validateRequestSourceAnchors,
  validateRequestSourceSnapshot,
} from './request-source-snapshot.ts';
import { admitDiscoveryHit } from './discovery-http.ts';
import type {
  BookSourcePosition,
  BookSourcePositions,
  IndexedSubject,
  RetainedBookKeywordPage,
  RelationFacetMatch,
  SubjectAnchorSnapshot,
  SubjectSnapshot,
  SubjectSource,
} from './source.ts';
import { projectCharacterPersonContexts } from './character-person.ts';
import { publicAliases } from './document-names.ts';
import { chooseTexts, projectHit } from './hits.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import { projectMatchEvidence } from './match-evidence.ts';
import type { CreditSearchWitness } from './credit-search.ts';
import { creditMatchView, verifyCreditedHit } from './credit-hit.ts';
import { createCurrentSourceReader } from './disclosure/current-source.ts';
import { bookFilterPredicate, bookShelfFacet } from './book-filter-predicate.ts';
import { predicateIdentity } from './current-predicate.ts';

function unavailable(): never {
  throw new SearchUnavailableError('Current discovery owner evidence is unavailable or malformed');
}
function requireCurrentOwner(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  key: DiscoveryUnionKey,
): void {
  if (key.owner === 'semantic' || key.owner === 'accounts') {
    const owner = String(registry.get(key.kind).owner);
    if (owner !== String(key.owner)) unavailable();
    registry.key(key);
    return;
  }
  const slot = registry.ownerAdapters?.[key.kind];
  if (
    !slot ||
    slot.readiness !== 'ready' ||
    slot.adapter.owner !== key.owner ||
    slot.adapter.kind !== key.kind ||
    !registry.ownerKey
  )
    unavailable();
  registry.ownerKey(key as DiscoveryOwnerKey);
}
function partitioned<T extends { id: string }>(values: readonly T[]): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const value of values) {
    const route = routeOf(value.id);
    if (route === null) unavailable();
    const partition = partitionOf(route);
    const group = groups.get(partition) ?? [];
    if (!groups.has(partition)) groups.set(partition, group);
    group.push(value);
  }
  return groups;
}

const HOME_READ_CONCURRENCY = 4;
type AdmitHomeRead = <T>(read: () => Promise<T>) => Promise<T>;

export async function readCandidateHomes<T extends { id: string }, Result>(
  keys: readonly T[],
  read: (partition: number, keys: readonly T[]) => Promise<Result>,
  admit: AdmitHomeRead = (work) => work(),
): Promise<Result[]> {
  const homes = [...partitioned(keys)];
  const results: Result[] = [];
  for (let offset = 0; offset < homes.length; offset += HOME_READ_CONCURRENCY) {
    const group = homes.slice(offset, offset + HOME_READ_CONCURRENCY);
    const settled = await Promise.allSettled(group.map(([partition, keys]) => admit(() => read(partition, keys))));
    for (const result of settled) {
      if (result.status === 'rejected') throw result.reason;
      results.push(result.value);
    }
  }
  return results;
}

function typePredicate(filter: DiscoveryFilterDocument): boolean {
  if ('and' in filter) return filter.and.every(typePredicate);
  if ('or' in filter) return filter.or.every(typePredicate);
  if ('not' in filter) return typePredicate(filter.not);
  return 'kind' in filter || 'type' in filter;
}

async function readSubjectHome(
  source: SubjectSource,
  partition: number,
  ids: readonly string[],
  terms?: ReadonlyMap<number, SubjectSnapshot> | null,
) {
  const rows = new Map<string, IndexedSubject>();
  let position: bigint | undefined;
  for (let offset = 0; offset < ids.length; offset += REQUEST_SOURCE_KEYS) {
    const chunk = ids.slice(offset, offset + REQUEST_SOURCE_KEYS);
    const snapshot = terms ? terms.get(partition) : await source.read(partition, chunk);
    if (!snapshot) unavailable();
    for (const [id, row] of validateRequestSourceSnapshot(snapshot, partition, chunk)) rows.set(id, row);
    if (position !== undefined && snapshot.position !== position) unavailable();
    position = snapshot.position;
  }
  if (position === undefined) unavailable();
  return { position, rows };
}

async function readSubjectTerms(
  source: SubjectSource,
  keys: readonly Pick<DiscoveryKey, 'id' | 'kind'>[],
  filter: DiscoveryFilterDocument | undefined,
  release: FilterRelease,
  context: DiscoveryReadContext & { conceptFilter?: ConceptFilterExecution },
  admit: AdmitHomeRead = (work) => work(),
) {
  if (!keys.length || context.textField || (context.textQuery && context.currentTextProjection !== 'terms'))
    return null;
  let read = source.readCandidateTerms?.bind(source);
  let book = false;
  if (filter && !typePredicate(filter)) {
    if (
      context.conceptFilter ||
      !bookFilterPredicate(filter) ||
      !relationFacetProperty(release, 'schema:keywords') ||
      relationFacetProperty(release, 'schema:wordCount') ||
      !keys.every(({ kind }) => kind === 'schema:Book' || release.types[kind]?.bases?.includes('schema:Book'))
    )
      return null;
    read = source.readBookFilterCandidates?.bind(source);
    book = keys.every(({ kind }) => kind === 'schema:Book');
  }
  if (!read) return null;
  const ids = [...new Set(keys.map(({ id }) => id))];
  if (ids.length > REQUEST_SOURCE_KEYS) return null;
  const terms = await admit(() => read(ids, context.deadline));
  if (terms && terms.size !== partitioned(keys).size) unavailable();
  return terms && { terms, book };
}

export async function readCandidateAccounts(
  source: AccountDiscoverySource,
  keys: readonly { id: string }[],
  invalidSnapshot: () => never = unavailable,
  admit: AdmitHomeRead = (work) => work(),
) {
  const validate = (value: unknown, partition: number, ids: readonly string[]) => {
    try {
      return { ids, snapshot: validateAccountSnapshot(value, partition, ids, 0n) };
    } catch {
      return invalidSnapshot();
    }
  };
  const readHome = async (partition: number, group: readonly { id: string }[]) => {
    const snapshots = [];
    const ids = [...new Set(group.map(({ id }) => id))];
    for (let offset = 0; offset < ids.length; offset += MAX_ACCOUNT_DISCOVERY_BATCH) {
      const requested = ids.slice(offset, offset + MAX_ACCOUNT_DISCOVERY_BATCH);
      const snapshot = await source.read(partition, requested);
      snapshots.push(validate(snapshot, partition, requested));
    }
    return snapshots;
  };
  if (!source.readHomes) return (await readCandidateHomes(keys, readHome, admit)).flat();
  const readHomes = source.readHomes.bind(source);
  const groups = [...partitioned(keys)].flatMap(([partition, group]) => {
    const ids = [...new Set(group.map(({ id }) => id))];
    return Array.from({ length: Math.ceil(ids.length / MAX_ACCOUNT_DISCOVERY_BATCH) }, (_, index) => ({
      partition,
      ids: ids.slice(index * MAX_ACCOUNT_DISCOVERY_BATCH, (index + 1) * MAX_ACCOUNT_DISCOVERY_BATCH),
    }));
  });
  const snapshots = [];
  for (let offset = 0; offset < groups.length;) {
    const batch: typeof groups = [];
    let count = 0;
    while (offset < groups.length && batch.length < 16) {
      const group = groups[offset]!;
      if (count + group.ids.length > MAX_ACCOUNT_DISCOVERY_BATCH) break;
      batch.push(group);
      count += group.ids.length;
      offset++;
    }
    const current = await admit(() => readHomes(batch));
    if (!Array.isArray(current) || current.length !== batch.length) invalidSnapshot();
    snapshots.push(...batch.map(({ partition, ids }, index) => validate(current[index], partition, ids)));
  }
  return snapshots;
}

/** Require a positional owner result for every key, including explicit native negatives. */
async function completeSummaries<T>(
  ids: readonly string[],
  hydrate: (ids: readonly string[]) => Promise<ReadonlyMap<string, T | null>>,
  nativeNegatives = false,
): Promise<Map<string, T>> {
  const unique = [...new Set(ids)];
  const current = new Map<string, T>();
  for (let offset = 0; offset < unique.length; offset += 100) {
    const chunk = unique.slice(offset, offset + 100);
    const requested = new Set(chunk);
    const observed = await hydrate(chunk);
    if (!observed || typeof observed[Symbol.iterator] !== 'function') unavailable();
    for (const [id, summary] of observed) {
      if (!requested.delete(id)) unavailable();
      if (summary === null && nativeNegatives) continue;
      if (summary == null) unavailable();
      // Do not retain mutable owner objects across subsequent reads or final publication.
      current.set(id, structuredClone(summary));
    }
    if (requested.size) unavailable();
  }
  return current;
}

/** One bounded positional owner batch for original primary keys, including duplicate positions.
 * The initial native snapshots supply their own revisions; an attached summary or engine hit
 * cannot supply one. Reuse those exact snapshots in the ordinary current/disclosure checker,
 * rather than observing the owners a second time to reconstruct synthetic engine candidates.
 */
export async function currentDiscoveryPrimaryCandidates(
  registry: DiscoveryRegistry,
  keys: readonly DiscoveryKey[],
  filter: DiscoveryFilterDocument | undefined,
  release: FilterRelease,
  context: DiscoveryReadContext & { conceptFilter?: ConceptFilterExecution },
): Promise<readonly boolean[]> {
  if (!Array.isArray(keys) || keys.length > 160) unavailable();
  const saved = keys.map((key) => registry.key({ ...key }));
  for (const key of saved) requireCurrentOwner(registry, key);
  const subjects = new Map<number, SubjectSnapshot>();
  const accounts = new Map<number, AccountSnapshot>();
  const candidates: DiscoveryEngineHit[] = [];
  const byIdentity = new Map<string, DiscoveryEngineHit>();
  const identity = (key: DiscoveryKey) => `${key.owner}:${key.kind}:${key.route}:${key.id}`;
  for (const owner of ['semantic', 'accounts'] as const) {
    const selected = saved.filter((key) => key.owner === owner);
    if (!selected.length) continue;
    const entry = registry.entries.find((value) => value.owner === owner);
    if (!entry) unavailable();
    const termObservation =
      entry.owner === 'semantic' ? await readSubjectTerms(entry.source, selected, filter, release, context) : null;
    for (const [partition, group] of partitioned(selected)) {
      const ids = [...new Set(group.map(({ id }) => id))];
      if (entry.owner === 'semantic') {
        const { position, rows: current } = await readSubjectHome(entry.source, partition, ids, termObservation?.terms);
        subjects.set(partition, { partition, position, subjects: [...current.values()] });
        for (const key of group) {
          const row = current.get(key.id);
          if (!row || row.type !== key.kind || byIdentity.has(identity(key))) continue;
          const candidate = {
            key,
            index: '',
            sourcePosition: position.toString(),
            revision: String(row.securityRevision),
            matched: [],
            sort: [],
          };
          candidates.push(candidate);
          byIdentity.set(identity(key), candidate);
        }
      } else {
        const rows: IndexedAccount[] = [];
        let position: bigint | undefined;
        for (let offset = 0; offset < ids.length; offset += 100) {
          const chunk = ids.slice(offset, offset + 100);
          const snapshot = await entry.source.read(partition, chunk);
          if (
            snapshot.partition !== partition ||
            typeof snapshot.position !== 'bigint' ||
            snapshot.position < 0n ||
            !Array.isArray(snapshot.accounts) ||
            snapshot.accounts.length > chunk.length ||
            (position !== undefined && position !== snapshot.position)
          )
            unavailable();
          const seen = new Set<string>();
          for (const row of snapshot.accounts) {
            if (!chunk.includes(row.id) || seen.has(row.id) || typeof row.revision !== 'bigint' || row.revision < 0n)
              unavailable();
            seen.add(row.id);
            rows.push(row);
          }
          position = snapshot.position;
        }
        const snapshot = { partition, position: position!, accounts: rows };
        accounts.set(partition, snapshot);
        for (const key of group) {
          const row = rows.find((value) => value.id === key.id);
          if (!row || byIdentity.has(identity(key))) continue;
          const candidate = {
            key,
            index: '',
            sourcePosition: snapshot.position.toString(),
            revision: row.revision.toString(),
            matched: [],
            sort: [],
          };
          candidates.push(candidate);
          byIdentity.set(identity(key), candidate);
        }
      }
    }
  }
  const entries: DiscoveryRegistration[] = registry.entries.map((entry) =>
    entry.owner === 'semantic'
      ? {
          ...entry,
          source: {
            ...entry.source,
            count: entry.source.count.bind(entry.source),
            // read() owns the initial primary snapshot; its next read must reach the live source.
            readCandidateTerms: async () => null,
            readBookFilterCandidates: async () => null,
            ...(entry.source.matchRelationFacets
              ? { matchRelationFacets: entry.source.matchRelationFacets.bind(entry.source) }
              : {}),
            read: createCurrentSourceReader({
              current: entry.source.read.bind(entry.source),
              initial(partition, ids) {
                const snapshot = subjects.get(partition);
                if (!snapshot || ids.some((id) => !saved.some((key) => key.owner === 'semantic' && key.id === id)))
                  unavailable();
                return { ...snapshot, subjects: snapshot.subjects.filter((row) => ids.includes(row.id)) };
              },
            }),
          },
        }
      : {
          ...entry,
          source: {
            count: entry.source.count.bind(entry.source),
            page: entry.source.page.bind(entry.source),
            read: createCurrentSourceReader({
              current: entry.source.read.bind(entry.source),
              initial(partition, ids) {
                const snapshot = accounts.get(partition);
                if (!snapshot || ids.some((id) => !saved.some((key) => key.owner === 'accounts' && key.id === id)))
                  unavailable();
                return { ...snapshot, accounts: snapshot.accounts.filter((row) => ids.includes(row.id)) };
              },
            }),
          },
        },
  );
  const retained: DiscoveryRegistry = {
    entries,
    key: registry.key.bind(registry),
    get(kind) {
      const entry = entries.find((value) => value.kind === kind);
      if (!entry) unavailable();
      return entry;
    },
  };
  const current = await currentDiscoveryCandidates(retained, candidates, filter, release, context);
  return Object.freeze(
    saved.map((key) => {
      const candidate = byIdentity.get(identity(key));
      return candidate !== undefined && current.has(candidate);
    }),
  );
}

export type DiscoverySubjectRefusal =
  | 'relation_unproven'
  | 'text_unproven'
  | 'subject_home_position_changed'
  | 'subject_anchor_changed'
  | 'subject_values_changed';

export type SubjectHomePositionObservation = Readonly<{
  partition: number;
  openingPosition: string;
  original?: Readonly<{ epoch: number; position: string }>;
  closing: Readonly<{ epoch?: number; position: string; bookUnchangedSince?: string }>;
}>;

/** Membership/summary checking only. Whole-query exclusion/order safety must bracket this operation
 * through the canonical native Source and consumer; returned candidates alone never certify a page.
 */
export type BookPageSummaryReader = (
  ids: readonly string[],
  selection: Readonly<{
    limit: number;
    exhausted: boolean;
    openingTerms?: NonNullable<DiscoveryEngineResult['bookTerms']>;
  }>,
  context: DiscoveryReadContext,
) => Promise<BookPageSummaries & { retainCandidateClose?(check: BookPageDisclosureCheck): void }>;

type CurrentCandidateContext = DiscoveryReadContext & {
  conceptFilter?: ConceptFilterExecution;
  allowDefiniteRelationNonmatches?: true;
  initialBookTerms?: DiscoveryEngineResult['bookTerms'];
  /** The retained Book page needs its next usable hit to set the consumed raw boundary. */
  bookPage?: Readonly<{
    remaining: number;
    seen: ReadonlySet<string>;
    exhausted?: boolean;
    readSummaries?: BookPageSummaryReader;
    retainLookahead?: (key: DiscoveryKey) => void;
  }>;
  retainBookCandidateClose?(check: BookPageDisclosureCheck): void;
  currentBookTextBatch?: (subjects: readonly IndexedSubject[]) => Promise<readonly RelationFacetMatch[]>;
  observeSubjectRefusal?(reason: DiscoverySubjectRefusal, home?: SubjectHomePositionObservation): void;
};

type CurrentCandidateInput<Candidate extends DiscoveryCandidate | DiscoveryEngineHit> = Readonly<{
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>;
  candidates: readonly Candidate[];
  filter: DiscoveryFilterDocument | undefined;
  release: FilterRelease;
  context: CurrentCandidateContext;
  disclosure: Pick<SearchDisclosureApplication, 'checkHits' | 'discloseOwnerHits'>;
  admitHomeRead: AdmitHomeRead;
  titleSubjects?: Map<Candidate, IndexedSubject>;
}>;

export async function currentDiscoveryCandidates<Candidate extends DiscoveryCandidate | DiscoveryEngineHit>(
  registry: DiscoveryRegistry & Partial<DiscoveryOwnerRegistry>,
  candidates: readonly Candidate[],
  filter: DiscoveryFilterDocument | undefined,
  release: FilterRelease,
  context: CurrentCandidateContext,
  disclosure: Pick<SearchDisclosureApplication, 'checkHits' | 'discloseOwnerHits'> = { checkHits, discloseOwnerHits },
  titleSubjects?: Map<Candidate, IndexedSubject>,
): Promise<Map<Candidate, DiscoveryUnionHit>> {
  if (candidates.length > 200) unavailable();
  for (const candidate of candidates) {
    requireCurrentOwner(registry, candidate.key);
    if (
      'revision' in candidate &&
      (!/^(0|[1-9][0-9]{0,18})$/.test(candidate.revision) ||
        BigInt(candidate.revision) > 9_223_372_036_854_775_807n ||
        !/^(0|[1-9][0-9]{0,18})$/.test(candidate.sourcePosition))
    )
      unavailable();
  }
  const activeHomes = new Set<Promise<void>>();
  const admitHomeRead: AdmitHomeRead = async (read) => {
    while (activeHomes.size >= HOME_READ_CONCURRENCY) await Promise.race(activeHomes);
    const work = Promise.resolve().then(read);
    const settled = work.then(
      () => {},
      () => {},
    );
    activeHomes.add(settled);
    try {
      return await work;
    } finally {
      activeHomes.delete(settled);
    }
  };
  const ownerResults = await Promise.allSettled(
    [readCurrentSubjects, readCurrentAccounts, readCurrentMetadata].map(async (read) => {
      const result = new Map<Candidate, DiscoveryUnionHit>();
      await read(
        {
          registry,
          candidates,
          filter,
          release,
          context,
          disclosure,
          admitHomeRead,
          ...(titleSubjects && { titleSubjects }),
        },
        result,
      );
      return result;
    }),
  );
  const passed = new Map<Candidate, DiscoveryUnionHit>();
  for (const result of ownerResults) {
    if (result.status === 'rejected') throw result.reason;
    for (const [candidate, hit] of result.value) passed.set(candidate, hit);
  }
  return passed;
}

async function readCurrentSubjects<Candidate extends DiscoveryCandidate | DiscoveryEngineHit>(
  input: CurrentCandidateInput<Candidate>,
  passed: Map<Candidate, DiscoveryUnionHit>,
) {
  const { registry, candidates, filter, release, context, disclosure } = input;
  const languages = context.languages ?? ['en'];
  // One Subject row-kind read per partition/chunk, shared across every configured catalogue kind.
  // If the current text producer is absent, do not publish its indexed Subject candidates.
  // Keep checking independent owners so a mixed public query can still return their current rows.
  const semantic = candidates.filter(
    (candidate) =>
      candidate.key.owner === 'semantic' &&
      (context.textQuery === undefined ||
        context.textField === 'credited_creator' ||
        context.currentTextMatches !== undefined),
  );
  const snapshots = new Map<number, SubjectSnapshot>();
  const source = registry.entries.find((entry) => entry.owner === 'semantic')?.source;
  if (semantic.length && !source) unavailable();
  // Credited text is verified per candidate against the producer; the engine's nominations are never proof.
  const creditEvidence = new Map(
    candidates.map((candidate) => [candidate.key.id, candidate.creditEvidence ?? []] as const),
  );
  const creditWitnesses = new Map<string, CreditSearchWitness>();
  let creditChanged = false;
  const creditedText = async (subject: IndexedSubject): Promise<boolean> => {
    const check = await verifyCreditedHit(source?.creditSearch, subject.id, creditEvidence.get(subject.id) ?? []);
    if (check.state === 'changed') creditChanged = true;
    if (check.state === 'unavailable') unavailable();
    if (check.state !== 'current') return false;
    creditWitnesses.set(subject.id, check.witness);
    return true;
  };
  if (source) {
    const keys = semantic.map(({ key }) => key);
    const observeRelationRelease = context.observeRelationRelease;
    const fallback =
      context.initialBookTerms === undefined
        ? await readSubjectTerms(source, keys, filter, release, context, input.admitHomeRead)
        : null;
    const terms = context.initialBookTerms ?? fallback?.terms;
    const openingRelationRelease =
      context.initialBookTerms && observeRelationRelease
        ? openingBookTermRelease(context.initialBookTerms, observeRelationRelease, context.deadline)
        : undefined;
    const closeContent =
      context.initialBookTerms && observeRelationRelease
        ? openingBookTermContentClose(context.initialBookTerms, observeRelationRelease, context.deadline)
        : undefined;
    function requireCurrentContent(current: boolean) {
      if (current) return;
      context.observeSubjectRefusal?.('subject_values_changed');
      throw new SearchOperationError('search_restart_required');
    }
    if (context.initialBookTerms && terms?.size !== partitioned(keys).size) unavailable();
    // The stock Book reader also supplies a native opening cut. Its close still
    // reads current anchors and requires the same epoch-bound continuity proof.
    const bookTerms =
      context.initialBookTerms ??
      (fallback?.book && source.readAnchors && context.allowDefiniteRelationNonmatches ? fallback.terms : undefined);
    const bookPositions = new Map<number, BookSourcePosition>();
    for (const [partition, { epoch, position }] of bookTerms ?? [])
      if (epoch !== undefined) bookPositions.set(partition, { epoch, position });
    await readCandidateHomes(
      semantic.map((candidate) => ({ id: candidate.key.id, candidate })),
      async (partition, group) => {
        const ids = [...new Set(group.map(({ id }) => id))];
        const { position, rows } = await readSubjectHome(source, partition, ids, terms);
        if (context.initialBookTerms && rows.size !== ids.length) unavailable();
        if (group.some(({ candidate }) => 'sourcePosition' in candidate && BigInt(candidate.sourcePosition) > position))
          unavailable();
        snapshots.set(partition, { partition, position, subjects: [...rows.values()] });
      },
      input.admitHomeRead,
    );
    const prepareBookKeywords = source.prepareBookKeywords;
    let nativeBookKeywords: RetainedBookKeywordPage | undefined;
    const initialSource = (): SubjectSource => ({
      count: source.count.bind(source),
      ...(terms && source.readAnchors
        ? {
            readAnchors: (ids: readonly string[], _deadline?: number, positions?: BookSourcePositions) =>
              source.readAnchors!(ids, context.deadline, positions),
          }
        : {}),
      ...(source.prepareRelationFacets ? { prepareRelationFacets: source.prepareRelationFacets.bind(source) } : {}),
      ...(prepareBookKeywords && {
        async prepareBookKeywords(ids, values, deadline, options) {
          const opening =
            options?.provisional && context.initialBookTerms && observeRelationRelease
              ? openingBookTermKeywordPage(
                  context.initialBookTerms,
                  observeRelationRelease,
                  prepareBookKeywords,
                  ids,
                  values,
                  deadline,
                )
              : undefined;
          if (opening) {
            nativeBookKeywords = opening;
            return opening;
          }
          return prepareBookKeywords.call(source, ids, values, deadline, options);
        },
      }),
      ...(source.matchRelationFacets ? { matchRelationFacets: source.matchRelationFacets.bind(source) } : {}),
      read: createCurrentSourceReader({
        current: source.read.bind(source),
        initial(partition, ids) {
          const snapshot = snapshots.get(partition);
          if (!snapshot) unavailable();
          return { ...snapshot, subjects: snapshot.subjects.filter((subject) => ids.includes(subject.id)) };
        },
      }),
    });
    const admitted: Candidate[] = [];
    const checks: { currentFilter: Exclude<ReturnType<typeof currentDiscoveryFilter>, false>; group: Candidate[] }[] =
      [];
    for (const entry of registry.entries) {
      if (entry.owner !== 'semantic') continue;
      const group = semantic.filter(({ key }) => key.kind === entry.kind);
      if (!group.length) continue;
      const currentFilter = filter ? currentDiscoveryFilter(filter, registry, entry.kind, release) : true;
      if (currentFilter === false) continue;
      // Once specialization has proved a kind's predicate, the shared Subject owner checks
      // exactly the same remaining visibility, revision and lexical conditions for every kind.
      // Keep native statement/credit work within its original per-kind proof and resource bounds.
      if (currentFilter === true && context.textField !== 'credited_creator') admitted.push(...group);
      else checks.push({ currentFilter, group });
    }
    if (admitted.length) checks.push({ currentFilter: true, group: admitted });
    const semanticEntry = registry.entries.find((entry) => entry.owner === 'semantic');
    const hasNativeNegatives = semanticEntry?.hydrateCurrent !== undefined;
    // Specialization drops the type clause. Recognize the exact shelf on the original tree.
    const shelf = !context.textQuery && !context.conceptFilter ? bookShelfFacet(filter) : undefined;
    const page = context.initialBookTerms && hasNativeNegatives ? context.bookPage : undefined;
    const mayDeferUnproven =
      page &&
      context.allowDefiniteRelationNonmatches &&
      !context.conceptFilter &&
      checks.length === 1 &&
      semantic.length === candidates.length &&
      semantic.every(({ key }) => key.kind === 'schema:Book');
    type PredicateRefusal = Extract<DiscoverySubjectRefusal, 'relation_unproven' | 'text_unproven'>;
    function refusePredicate(reason: PredicateRefusal): never {
      context.observeSubjectRefusal?.(reason);
      throw new SearchOperationError('index_not_ready');
    }
    let deferred: { candidate: Candidate; reason: PredicateRefusal } | undefined;
    let closeKeyword: BookKeywordClose | undefined;
    const retainBookClose = mayDeferUnproven && page.readSummaries && page.retainLookahead;
    const canRetainAllAnchors =
      retainBookClose &&
      source.readAnchors &&
      source.readBookAnchorsOnSnapshot &&
      bookPositions.size === snapshots.size &&
      semantic.length <= REQUEST_SOURCE_KEYS;
    const checkedSubjects = new Map<Candidate, IndexedSubject>();
    for (const { currentFilter, group } of checks) {
      const hits = group.map((candidate) => {
        const revision =
          'document' in candidate && candidate.document.owner === 'semantic'
            ? candidate.document.security_revision
            : 'revision' in candidate
              ? Number(candidate.revision)
              : NaN;
        if (!Number.isSafeInteger(revision) || revision < 0) unavailable();
        return {
          candidate,
          id: candidate.key.id,
          partition: partitionOf(candidate.key.route),
          securityRevision: revision,
          matched: [],
        };
      });
      const checked = await disclosure.checkHits(initialSource(), hits, new Map(), {
        ...(currentFilter === true ? {} : { filter: currentFilter }),
        ...(context.textField === 'credited_creator'
          ? { currentText: creditedText }
          : context.textQuery === undefined
            ? {}
            : {
                currentText: (subject: IndexedSubject) => context.currentTextMatches!(subject, context.textQuery!),
              }),
        relationProperties: currentRelationProperties(currentFilter, release),
        ...(context.currentBookTextBatch && { currentTextBatch: context.currentBookTextBatch }),
        ...(mayDeferUnproven && { includeUnprovenCandidates: true }),
        ...((context.allowDefiniteRelationNonmatches ||
          (shelf &&
            relationFacetProperty(release, shelf.property) &&
            group.every(({ key }) => key.kind === 'schema:Book'))) && {
          allowDefiniteRelationNonmatches: true,
          candidateTermsDeadline: context.deadline,
        }),
        ...(bookPositions.size && { bookSourcePositions: bookPositions }),
        ...(context.spoilerThreshold === undefined ? {} : { spoilerThreshold: context.spoilerThreshold }),
        ...(observeRelationRelease && { observeRelationRelease }),
        ...(openingRelationRelease && { openingRelationRelease }),
        ...(retainBookClose && { retainBookKeywordClose: true }),
        ...(canRetainAllAnchors && {
          retainBookCandidateAnchors: (keywords) => keywords === nativeBookKeywords,
        }),
        ...(context.conceptFilter ? { conceptFilter: context.conceptFilter } : {}),
      });
      closeKeyword = checked.bookKeywordClose ?? closeKeyword;
      // A changed credit cut retires this window; unavailable proof removes its candidate, never a positive match.
      if (creditChanged) throw new SearchOperationError('search_restart_required');
      if (checked.relationRejected || checked.textRejected) {
        const reason = checked.relationRejected ? 'relation_unproven' : 'text_unproven';
        const first = mayDeferUnproven && hits.find((hit) => checked.unprovenCandidates?.has(hit));
        if (!first || checked.passed.length === 0) refusePredicate(reason);
        deferred = { candidate: first.candidate, reason };
      }
      for (const { hit, subject } of checked.passed)
        if (subject.type === hit.candidate.key.kind) checkedSubjects.set(hit.candidate, subject);
    }
    const selectedSemantic = semantic.filter((candidate) => checkedSubjects.has(candidate));
    if (deferred && !selectedSemantic.length) refusePredicate(deferred.reason);
    const retainedCandidateAnchors = closeKeyword?.originalAnchors === true;
    const anchorKeys = (retainedCandidateAnchors ? semantic : selectedSemantic).map(({ key }) => key);
    const anchorIds = [...new Set(anchorKeys.map(({ id }) => id))];
    const homes = partitioned(anchorKeys);
    const closingBookPositions = new Map([...bookPositions].filter(([partition]) => homes.has(partition)));
    const validateClose = async (
      finalAnchors: ReadonlyMap<number, SubjectAnchorSnapshot> | undefined,
      batched: boolean,
      observedAgain?: ReadonlyMap<number, SubjectSnapshot> | 'native-content-checked' | null,
    ) => {
      if (batched && finalAnchors?.size !== homes.size) unavailable();
      await readCandidateHomes(
        anchorKeys,
        async (partition, group) => {
          const ids = [...new Set(group.map(({ id }) => id))];
          const anchors = finalAnchors?.get(partition);
          if (batched && !anchors) unavailable();
          const { position, rows: currentRows } = anchors
            ? { position: anchors.position, rows: validateRequestSourceAnchors(anchors, partition, ids) }
            : await readSubjectHome(source, partition, ids);
          const baseline = snapshots.get(partition)!;
          const original = bookPositions.get(partition);
          const previousRows = new Map(baseline.subjects.map((subject) => [subject.id, subject]));
          const checkedOnSnapshot = observedAgain === 'native-content-checked';
          const fresh = checkedOnSnapshot ? undefined : observedAgain?.get(partition);
          const confirmedAtClose =
            original &&
            original.position === baseline.position &&
            anchors?.bookLocatorScheduledSince === original.position &&
            anchors.position > original.position &&
            anchors.epoch === original.epoch &&
            (checkedOnSnapshot ||
              (fresh &&
                fresh.position === anchors.position &&
                fresh.epoch === anchors.epoch &&
                isDeepStrictEqual(
                  validateRequestSourceSnapshot(fresh, partition, [...previousRows.keys()]),
                  previousRows,
                )));
          if (!confirmedAtClose && !matchesSourceAnchorPosition(anchors ?? { position }, baseline.position, original)) {
            context.observeSubjectRefusal?.('subject_home_position_changed', {
              partition,
              openingPosition: baseline.position.toString(),
              ...(original && { original: { epoch: original.epoch, position: original.position.toString() } }),
              closing: {
                position: position.toString(),
                ...(anchors?.epoch !== undefined && { epoch: anchors.epoch }),
                ...(anchors?.bookUnchangedSince !== undefined && {
                  bookUnchangedSince: anchors.bookUnchangedSince.toString(),
                }),
              },
            });
            throw new SearchOperationError('search_restart_required');
          }
          for (const id of ids) {
            const previous = previousRows.get(id);
            const current = currentRows.get(id);
            if (
              !previous ||
              !current ||
              current.visibility !== (retainedCandidateAnchors ? previous.visibility : 'visible') ||
              current.redirect !== (retainedCandidateAnchors ? previous.redirect : null) ||
              current.securityRevision !== previous.securityRevision ||
              current.type !== previous.type
            ) {
              context.observeSubjectRefusal?.('subject_anchor_changed');
              throw new SearchOperationError('search_restart_required');
            }
          }
        },
        input.admitHomeRead,
      );
    };
    let anchorsOnPage = false;
    let contentOnPage = false;
    const readCloseAnchors = source.readBookAnchorsOnSnapshot?.bind(source);
    const closeAnchors =
      readCloseAnchors &&
      anchorIds.length <= REQUEST_SOURCE_KEYS &&
      closingBookPositions.size === homes.size &&
      anchorKeys.every(({ kind }) => kind === 'schema:Book')
        ? (client: AccessClient) => readCloseAnchors(client, anchorIds, context.deadline, closingBookPositions)
        : undefined;
    function retainCandidateClose(install: (check: BookPageDisclosureCheck) => void) {
      const keyword = closeKeyword;
      install(async (client, confirmOriginalAnchors, activation, identityClose) => {
        let anchorsClosed = false;
        let contentChecked = false;
        const verifyOnSnapshot = async (current?: ReadonlyMap<number, SubjectAnchorSnapshot>) => {
          if (!closeAnchors) return;
          const observed = current ?? (await closeAnchors(client));
          if (closeContent && [...observed.values()].some((row) => row.bookLocatorScheduledSince !== undefined)) {
            // Compare the complete original native packet, including negatives, on
            // the same FINAL snapshot. A schedule cannot stand in for this read.
            requireCurrentContent(await closeContent.onSnapshot(client, activation));
            contentChecked = true;
          }
          await validateClose(observed, true, contentChecked ? 'native-content-checked' : undefined);
        };
        const closing = closeAnchors && keyword?.originalAnchors ? closeContent?.closingPacket?.() : undefined;
        const anchors =
          closeAnchors && keyword?.originalAnchors
            ? {
                originals: anchorIds,
                positions: closingBookPositions,
                ...(closing && { content: closing.content }),
                async verify(current?: ReadonlyMap<number, SubjectAnchorSnapshot>) {
                  await verifyOnSnapshot(current);
                  anchorsClosed = true;
                },
              }
            : undefined;
        if (!anchors) await verifyOnSnapshot();
        const keywordCurrent = await keyword?.onSnapshot(client, anchors, activation, identityClose);
        if (anchors && !anchorsClosed) await anchors.verify();
        if (keyword && keywordCurrent !== true) refusePredicate('relation_unproven');
        if (closeContent && !contentChecked)
          requireCurrentContent(await (closing ?? closeContent).onSnapshot(client, activation));
        if (anchorsClosed && context.initialBookTerms) confirmOriginalAnchors?.(context.initialBookTerms, anchorIds);
      });
      closeKeyword = undefined;
      anchorsOnPage = closeAnchors !== undefined;
      contentOnPage = true;
    }
    if (selectedSemantic.length && semanticEntry) {
      // All catalogue registrations share one native hydrator, independent of selected kind count.
      const hydrate = (ids: readonly string[]) =>
        semanticEntry.hydrateCurrent ? semanticEntry.hydrateCurrent(ids, context) : semanticEntry.hydrate(ids, context);
      // A candidate-local refusal can stay unread only beyond a currently usable
      // lookahead. Selection stops before that lookahead, so neither is consumed.
      const cardCandidates = deferred
        ? semantic.slice(0, semantic.indexOf(deferred.candidate)).filter((candidate) => checkedSubjects.has(candidate))
        : selectedSemantic;
      const ids = page
        ? [
            ...new Set(
              cardCandidates.filter(({ key }) => !page.seen.has(predicateIdentity(key))).map(({ key }) => key.id),
            ),
          ]
        : cardCandidates.map(({ key }) => key.id);
      const throughLookahead = page ? page.remaining + 1 : ids.length;
      if (deferred && ids.length < throughLookahead) refusePredicate(deferred.reason);
      const first = ids.slice(0, throughLookahead);
      const exhausted = page?.exhausted === true && first.length === ids.length;
      const readSummaries = page?.readSummaries;
      const opening =
        readSummaries &&
        page.retainLookahead &&
        !deferred &&
        first.length <= 100 &&
        (exhausted || first.length === throughLookahead)
          ? await readSummaries(
              first,
              {
                limit: page.remaining,
                exhausted,
                ...(closeAnchors &&
                  closeContent &&
                  context.initialBookTerms && { openingTerms: context.initialBookTerms }),
              },
              context,
            )
          : undefined;
      let summaries = await completeSummaries(
        first,
        opening ? async () => opening.summaries : hydrate,
        hasNativeNegatives,
      );
      const lookahead = opening?.lookahead;
      if (lookahead !== undefined) {
        const candidate = cardCandidates.find(({ key }) => key.id === lookahead);
        if (
          !page?.retainLookahead ||
          !candidate ||
          candidate.key.owner !== 'semantic' ||
          candidate.key.kind !== 'schema:Book' ||
          lookahead !== first[page.remaining] ||
          summaries.has(lookahead) ||
          summaries.size !== page.remaining
        )
          unavailable();
        page.retainLookahead(candidate.key);
      }
      // A native negative can move the first usable lookahead into the suffix.
      // Read the eligible prefix together so its summaries share the ordinary owner observation.
      if (lookahead === undefined && ids.length > throughLookahead && summaries.size < throughLookahead)
        summaries = await completeSummaries(ids, hydrate, hasNativeNegatives);
      if (deferred && summaries.size < throughLookahead) refusePredicate(deferred.reason);
      for (const candidate of cardCandidates) {
        const summary = summaries.get(candidate.key.id);
        const subject = checkedSubjects.get(candidate);
        if (!summary || !subject) continue;
        const labels = Object.fromEntries(
          Object.entries(
            chooseTexts(
              subject.labels,
              languages,
              subject.statements.find(({ property }) => property === 'schema:inLanguage')?.value,
            ),
          ).sort(([first], [second]) => first.localeCompare(second)),
        );
        const aliases = publicAliases(subject);
        const selectedLabel = Object.entries(labels)[0];
        const contexts =
          context.observeRelationRelease === undefined
            ? null
            : await projectCharacterPersonContexts(source, subject, filter, {
                languages,
                ...(context.spoilerThreshold === undefined ? {} : { spoilerThreshold: context.spoilerThreshold }),
                observeRelationRelease: context.observeRelationRelease,
              });
        const descriptions = context.descriptions
          ? projectHit(subject, { descriptions: true, languages }).descriptions
          : undefined;
        if (
          context.observeRelationRelease !== undefined &&
          (subject.type === 'schema:Person' || subject.type === 'schema:Character') &&
          contexts === null
        )
          throw new SearchOperationError('search_restart_required');
        const listPresentation = (
          release.types[subject.type] as
            | ((typeof release.types)[string] & {
                listPresentation?: { imageAspect: 'portrait' | 'landscape' | 'square'; keyFacts: readonly string[] };
              })
            | undefined
        )?.listPresentation;
        const hit = {
          key: candidate.key,
          summary: {
            kind: 'subject' as const,
            value: {
              ...summary,
              label: selectedLabel ? { language: selectedLabel[0], value: selectedLabel[1] } : null,
            },
          },
          labels,
          ...(Object.keys(aliases).length ? { aliases } : {}),
          ...(descriptions === undefined ? {} : { descriptions }),
          ...(listPresentation
            ? {
                listPresentation: {
                  imageAspect: listPresentation.imageAspect,
                  keyFacts: [...listPresentation.keyFacts],
                },
              }
            : {}),
          ...(contexts === null ? {} : { contexts }),
          matchEvidence: projectMatchEvidence(subject, candidate.engineEvidence, context.matchEvidencePlan),
          ...(creditWitnesses.has(subject.id)
            ? { creditMatch: creditMatchView(creditWitnesses.get(subject.id)!) }
            : {}),
        };
        admitDiscoveryHit(hit);
        passed.set(candidate, hit);
        input.titleSubjects?.set(candidate, subject);
      }
      const installPreparedClose = opening?.retainCandidateClose;
      if (installPreparedClose && closeAnchors)
        retainCandidateClose((check) => installPreparedClose.call(opening, check));
    }
    // Stock cards, empty responses, and refills still close their raw predicates
    // on the mounted native page, independent of how presentation was obtained.
    const installPageClose = context.retainBookCandidateClose;
    if (!contentOnPage && closeContent && installPageClose) retainCandidateClose(installPageClose);
    if (!anchorsOnPage && anchorKeys.length) {
      const readAnchors = anchorIds.length <= REQUEST_SOURCE_KEYS ? source.readAnchors?.bind(source) : undefined;
      const finalAnchors = readAnchors
        ? await input.admitHomeRead(() =>
            readAnchors(anchorIds, context.deadline, closingBookPositions.size ? closingBookPositions : undefined),
          )
        : undefined;
      // An open locator is not a receipt. On the ordinary Book path, take one fresh
      // predicate observation for the affected homes, including rejected candidates.
      // The mounted path keeps its own closing snapshot and never opens a second read.
      const readBooks = source.readBookFilterCandidates?.bind(source);
      const scheduled =
        bookTerms && context.allowDefiniteRelationNonmatches && finalAnchors && readBooks
          ? keys.filter(({ id }) => finalAnchors.get(partitionOf(routeOf(id)!))?.bookLocatorScheduledSince !== undefined)
          : [];
      const observedAgain =
        readBooks && scheduled.length
          ? await input.admitHomeRead(() => readBooks([...new Set(scheduled.map(({ id }) => id))], context.deadline))
          : undefined;
      await validateClose(finalAnchors, readAnchors !== undefined, observedAgain);
    }
    if (!contentOnPage && closeContent) requireCurrentContent(await closeContent.now());
    if (closeKeyword && !(await closeKeyword.now())) refusePredicate('relation_unproven');
  }
}

async function readCurrentAccounts<Candidate extends DiscoveryCandidate | DiscoveryEngineHit>(
  input: CurrentCandidateInput<Candidate>,
  passed: Map<Candidate, DiscoveryUnionHit>,
) {
  const { registry, candidates, filter, release, context } = input;
  const accounts = candidates.filter(({ key }) => key.owner === 'accounts');
  if (accounts.length) {
    const entry = registry.get('account');
    if (entry.owner !== 'accounts') unavailable();
    if (!filter || currentDiscoveryFilter(filter, registry, entry.kind, release) === true) {
      const selectedAccounts = new Map<Candidate, IndexedAccount>();
      // Admit every native Account chunk before hydration; a later invalid chunk must not publish a prefix.
      const candidatesById = new Map<string, Candidate[]>();
      for (const candidate of accounts) {
        const { id } = candidate.key;
        const group = candidatesById.get(id) ?? [];
        if (!candidatesById.has(id)) candidatesById.set(id, group);
        group.push(candidate);
      }
      for (const { ids, snapshot } of await readCandidateAccounts(
        entry.source,
        accounts.map(({ key }) => key),
        unavailable,
        input.admitHomeRead,
      )) {
        const current = new Map(snapshot.accounts.map((row) => [row.id, row]));
        for (const id of ids) {
          for (const candidate of candidatesById.get(id)!) {
            if ('sourcePosition' in candidate && BigInt(candidate.sourcePosition) > snapshot.position) unavailable();
            const row = current.get(id);
            if (!row || partitionOf(candidate.key.route) !== snapshot.partition) continue;
            const matches =
              'revision' in candidate
                ? row.revision.toString() === candidate.revision
                : candidate.document.owner === 'accounts' &&
                  row.revision.toString() === candidate.document.revision &&
                  row.handle === candidate.document.handle &&
                  row.displayName === candidate.document.display_name &&
                  row.accountKind === candidate.document.account_kind;
            if (matches) selectedAccounts.set(candidate, row);
          }
        }
      }
      const selected = [...selectedAccounts.keys()];
      const summaries = await completeSummaries(
        selected.map(({ key }) => key.id),
        (ids) => entry.hydrate(ids, context),
      );
      const current = await readCandidateAccounts(
        entry.source,
        selected.map(({ key }) => key),
        () => {
          throw new SearchOperationError('search_restart_required');
        },
        input.admitHomeRead,
      );
      const finalRows = new Map(
        current.flatMap(({ snapshot }) => snapshot.accounts.map((row) => [row.id, row] as const)),
      );
      for (const [candidate, before] of selectedAccounts) {
        const after = finalRows.get(before.id);
        if (!after) selectedAccounts.delete(candidate);
        else if (
          after.revision !== before.revision ||
          after.handle !== before.handle ||
          after.displayName !== before.displayName ||
          after.accountKind !== before.accountKind
        )
          throw new SearchOperationError('search_restart_required');
      }
      for (const candidate of selected) {
        const row = selectedAccounts.get(candidate);
        if (!row) continue;
        const summary = summaries.get(candidate.key.id);
        const hit = {
          key: candidate.key as DiscoveryKey,
          summary: { kind: 'account' as const, value: summary },
          matchEvidence: { state: 'unsupported' as const },
        };
        admitDiscoveryHit(hit);
        if (
          !summary ||
          summary.handle !== row.handle ||
          summary.displayName !== row.displayName ||
          summary.accountKind !== row.accountKind
        )
          unavailable();
        passed.set(candidate, hit);
      }
    }
  }
}

async function readCurrentMetadata<Candidate extends DiscoveryCandidate | DiscoveryEngineHit>(
  input: CurrentCandidateInput<Candidate>,
  passed: Map<Candidate, DiscoveryUnionHit>,
) {
  const { registry, candidates, filter, release, context, disclosure } = input;
  const owners = candidates.filter(
    ({ key }) =>
      key.owner === 'commerce' ||
      (key.owner === 'content' && (key.kind === 'review' || key.kind === 'realm' || key.kind === 'template')),
  );
  const ownerCandidates: DiscoveryOwnerCandidate[] = [];
  const ownerOriginals: Candidate[] = [];
  for (const candidate of owners) {
    const specialized = filter ? currentDiscoveryFilter(filter, registry, candidate.key.kind, release) : true;
    if (specialized !== true) continue;
    const document = 'document' in candidate ? candidate.document : undefined;
    let revision: string | undefined;
    let sourcePosition: string | undefined;
    let sourceVersion: string | null | undefined;
    if ('revision' in candidate) {
      revision = candidate.revision;
      sourcePosition = candidate.sourcePosition;
      sourceVersion = candidate.sourceVersion;
    } else if (document && (document.owner === 'commerce' || document.owner === 'content')) {
      revision = document.revision;
      sourcePosition = document.source_position;
      sourceVersion = document.source_version;
    }
    if (typeof revision !== 'string' || typeof sourcePosition !== 'string') unavailable();
    ownerCandidates.push({
      key: candidate.key as DiscoveryOwnerKey,
      revision,
      sourcePosition,
      ...(sourceVersion === undefined ? {} : { sourceVersion }),
    });
    ownerOriginals.push(candidate);
  }
  if (ownerCandidates.length) {
    if (!registry.ownerAdapters || !registry.ownerKey || !registry.getOwnerAdapter) unavailable();
    const ownerHits = await disclosure.discloseOwnerHits(
      ownerDisclosurePorts(registry as DiscoveryRegistry & DiscoveryOwnerRegistry),
      ownerCandidates,
      context,
    );
    for (let index = 0; index < ownerHits.length; index++) {
      const ownerHit = ownerHits[index];
      if (!ownerHit) continue;
      const hit = { ...ownerHit, matchEvidence: { state: 'unsupported' as const } };
      admitDiscoveryHit(hit);
      passed.set(ownerOriginals[index]!, hit);
    }
  }
}

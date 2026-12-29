import { isDeepStrictEqual } from 'node:util';
import {
  FilterError,
  parseFilter,
  readBookCharacterSearch,
  type FilterDocument,
  type FilterQualifier,
  type SpoilerThreshold,
  type FilterRelease,
} from '@rezics/filter';
import {
  anyCurrentMatch,
  compileCurrentFilter,
  currentClauseKey,
  type CurrentRelationRelease,
} from '../current-filter-plan.ts';
import { bookFilterPredicate } from '../book-filter-predicate.ts';
import { routeOf } from '../../route/route.ts';
import {
  CONCEPT_STATEMENT_PREFIX_LIMITS,
  matchNativeConceptFilter,
  type ConceptFilterExecution,
} from '../concept-browse-statements.ts';
import {
  currentStatementEvidence,
  holdsCurrentStatements,
  holdsCurrentType,
  type CurrentLeafMatch,
} from '../current-leaf.ts';
import { RequestSourceLifetime } from '../request-source-lifetime.ts';
import {
  matchesSourceAnchorPosition,
  REQUEST_SOURCE_KEYS,
  validateRequestSourceAnchors,
  validateRequestSourceSnapshot,
} from '../request-source-snapshot.ts';
import {
  subjectPartition,
  type BookSourcePositions,
  type IndexedSubject,
  type SubjectAnchor,
  type SubjectAnchorSnapshot,
  type RelationFacetMatch,
  type RelationFacetProbe,
  type SubjectSource,
  type RetainedBookKeywordPage,
  type RetainedRelationFacetPage,
} from '../source.ts';
import { MAX_RELATION_FACET_PROBES } from '../subject-candidates.ts';
import { SearchOperationError } from '../operation-outcomes.ts';
import type { Hit, FactClause } from './admission.ts';
export type { Hit, FactClause } from './admission.ts';

const sortedValues = (values: readonly string[]) => [...new Set(values)].sort();

/** An inverse edge from a selected work to the candidate Character or Person. */
export type InverseRelationFacetProbe = {
  subject: string;
  source: string;
  property: string;
  qualifiers?: readonly FilterQualifier[];
  spoilerThreshold?: SpoilerThreshold;
};

export type BookKeywordClose = Readonly<{
  now(): Promise<boolean>;
  onSnapshot: NonNullable<RetainedBookKeywordPage['revalidateOnSnapshot']>;
  originalAnchors?: true;
}>;

/** No release permission survives foreign disclosure I/O. Missing/replaced releases withhold the window. */
export async function withCurrentRelationRelease<T>(
  observe: () => Promise<CurrentRelationRelease | null>,
  work: (release: FilterRelease, pin: CurrentRelationRelease) => Promise<T>,
  unavailable: T,
): Promise<T> {
  const before = await observe();
  if (!before) return unavailable;
  const result = await work(before.release, before);
  const after = await observe();
  return after?.digest === before.digest && after.head === before.head ? result : unavailable;
}

function inverseProbe(probe: RelationFacetProbe): InverseRelationFacetProbe {
  return {
    subject: probe.subject,
    source: probe.value,
    property: probe.property,
    ...(probe.qualifiers ? { qualifiers: probe.qualifiers } : {}),
    ...(probe.spoilerThreshold === undefined ? {} : { spoilerThreshold: probe.spoilerThreshold }),
  };
}

function validateInverseProbe(partition: number, probe: InverseRelationFacetProbe) {
  try {
    if (
      !probe ||
      Object.keys(probe).some(
        (key) => !['subject', 'source', 'property', 'qualifiers', 'spoilerThreshold'].includes(key),
      ) ||
      (probe.spoilerThreshold !== undefined && ![0, 1, 2].includes(probe.spoilerThreshold)) ||
      subjectPartition(probe.subject) !== partition
    )
      throw new TypeError('Invalid inverse relation probe');
    subjectPartition(probe.source);
    parseFilter({
      statement: {
        property: probe.property,
        in: [probe.subject],
        ...(probe.qualifiers === undefined ? {} : { qualifiers: probe.qualifiers }),
      },
    });
  } catch (error) {
    if (error instanceof FilterError || error instanceof TypeError)
      throw new TypeError('Invalid inverse relation probe');
    throw error;
  }
}

/**
 * Execute inverse membership through the existing selected-value seek and same-statement matcher.
 * The selected source ids bound work independently of actor degree. No inbound sample, pooled
 * qualifiers, or second Boolean interpreter is introduced. This step is a witness search;
 * an undisclosed or exhausted forward window cannot certify an inverse negative.
 */
export async function matchInverseRelationFacets(
  source: SubjectSource,
  partition: number,
  probes: readonly InverseRelationFacetProbe[],
  observe: () => Promise<CurrentRelationRelease | null>,
): Promise<RelationFacetMatch[]> {
  const results = await matchStableInverseWindow(source, partition, probes, observe);
  return results ?? probes.map(() => 'not_proven');
}

/** A retired cut cannot supply an empty context list with a definitive end marker. */
export async function matchStableInverseWindow(
  source: SubjectSource,
  partition: number,
  probes: readonly InverseRelationFacetProbe[],
  observe: () => Promise<CurrentRelationRelease | null>,
): Promise<RelationFacetMatch[] | null> {
  if (
    !Number.isInteger(partition) ||
    partition < 0 ||
    partition >= 4096 ||
    !Array.isArray(probes) ||
    probes.length > MAX_RELATION_FACET_PROBES
  )
    throw new TypeError('Invalid inverse relation probe page');
  for (const probe of probes) validateInverseProbe(partition, probe);
  if (!probes.length) return [];
  return withCurrentRelationRelease(observe, () => matchInverseWindow(source, partition, probes), null);
}

async function matchInverseWindow(
  source: SubjectSource,
  partition: number,
  probes: readonly InverseRelationFacetProbe[],
): Promise<RelationFacetMatch[] | null> {
  if (!source.matchRelationFacets) return probes.map(() => 'not_proven');
  const ids = [...new Set(probes.map((probe) => probe.subject))];
  const before = await source.read(partition, ids);
  const subjects = validateRequestSourceSnapshot(before, partition, ids);
  const allowed = new Set(
    [...subjects.values()]
      .filter((subject) => subject.visibility === 'visible' && subject.redirect === null)
      .map((subject) => subject.id),
  );
  const results: RelationFacetMatch[] = probes.map(() => 'not_proven');
  const groups = new Map<number, Map<string, { probe: RelationFacetProbe; indices: number[] }>>();
  for (const [index, probe] of probes.entries()) {
    if (!allowed.has(probe.subject)) continue;
    const home = subjectPartition(probe.source);
    const group = groups.get(home) ?? new Map();
    const forward: RelationFacetProbe = {
      subject: probe.source,
      property: probe.property,
      value: probe.subject,
      ...(probe.qualifiers === undefined ? {} : { qualifiers: probe.qualifiers }),
      ...(probe.spoilerThreshold === undefined ? {} : { spoilerThreshold: probe.spoilerThreshold }),
    };
    const key = JSON.stringify(forward);
    const point = group.get(key) ?? { probe: forward, indices: [] };
    point.indices.push(index);
    group.set(key, point);
    groups.set(home, group);
  }
  for (const [home, group] of groups) {
    const points = [...group.values()];
    const matches = await source.matchRelationFacets(
      home,
      points.map((point) => point.probe),
    );
    if (!Array.isArray(matches) || matches.length !== points.length)
      throw new Error('Malformed relation facet probe results');
    for (const [index, point] of points.entries()) {
      const match = matches[index];
      if (!Object.hasOwn(matches, index) || (match !== true && match !== false && match !== 'not_proven'))
        throw new Error('Malformed relation facet probe results');
      for (const position of point.indices) results[position] = match === true ? true : 'not_proven';
    }
  }
  // Foreign source/tuple checks can race a reduction on the result anchor. Reanchor the whole
  // window; even a partition change unrelated to these ids conservatively retires this step.
  if (results.includes(true)) {
    const after = await source.read(partition, ids);
    const current = validateRequestSourceSnapshot(after, partition, ids);
    for (const [index, probe] of probes.entries()) {
      if (results[index] !== true) continue;
      const previous = subjects.get(probe.subject)!;
      const subject = current.get(probe.subject);
      if (
        before.position !== after.position ||
        (before.epoch !== undefined && before.epoch !== after.epoch) ||
        !subject ||
        subject.visibility !== 'visible' ||
        subject.redirect !== null ||
        subject.type !== previous.type ||
        subject.securityRevision !== previous.securityRevision
      )
        return null;
    }
  }
  return results;
}

/** Recheck candidates against current anchor snapshots; any failed read rejects the whole page. */
export async function checkHits<NativeHit extends Hit>(
  source: SubjectSource,
  hits: readonly NativeHit[],
  clauses: ReadonlyMap<string, FactClause>,
  options?: {
    concurrency?: number;
    filter?: FilterDocument;
    relationProperties?: readonly string[];
    spoilerThreshold?: SpoilerThreshold;
    observeRelationRelease?: () => Promise<CurrentRelationRelease | null>;
    openingRelationRelease?: CurrentRelationRelease;
    conceptFilter?: ConceptFilterExecution;
    /** Return aligned three-valued matches for bounded internal preparation. */
    includeOutcomes?: boolean;
    /** Identify individual unresolved candidates after the shared observations close. */
    includeUnprovenCandidates?: true;
    /** A prefix window needs only names and scalar Book terms, but cannot consume a rejected live relation. */
    bookPrefix?: true;
    /** A Book window can consume an authoritatively false predicate. */
    allowDefiniteRelationNonmatches?: true;
    /** Resolve both polarities over a complete intrinsic keyword window. */
    requireLiveKeyword?: true;
    /** A changed opening invalidates a prepared result, including its end marker. */
    requireStablePage?: true;
    /** Re-evaluate a stale indexed text hint against the current native Subject projection. */
    currentText?: (subject: IndexedSubject) => Promise<RelationFacetMatch>;
    /** Admit the current text of a qualified window in bounded physical analyzer groups. */
    currentTextBatch?: (subjects: readonly IndexedSubject[]) => Promise<readonly RelationFacetMatch[]>;
    /** The caller's text and presentation use only the catalogue term projection. */
    candidateTermsDeadline?: number;
    bookCharacterDeadline?: number;
    bookSourcePositions?: BookSourcePositions;
    retainBookKeywordClose?: true;
    /** The page will close all original candidates on its native ranked snapshot, or before ordinary consumption. */
    retainBookCandidateAnchors?: (keywords: RetainedBookKeywordPage) => boolean;
  },
): Promise<{
  passed: { hit: NativeHit; subject: IndexedSubject }[];
  dropped: number;
  /** Aligned current predicate results for internal preparation consumers; false is definitive. */
  outcomes?: readonly RelationFacetMatch[];
  unprovenCandidates?: ReadonlySet<NativeHit>;
  relationRejected?: true;
  /** An eligible candidate has undecidable text; it cannot certify counts or a consumed continuation. */
  textRejected?: true;
  bookKeywordClose?: BookKeywordClose;
}> {
  const requestedConcurrency = options?.concurrency ?? 8;
  if (!Number.isSafeInteger(requestedConcurrency) || requestedConcurrency < 1)
    throw new RangeError('Concurrency must be a positive safe integer');
  const concurrency = Math.min(requestedConcurrency, 8);

  const plan = options?.filter === undefined ? undefined : compileCurrentFilter(options.filter);
  const hasInverse = [...(plan?.leaves ?? clauses.values())].some(
    (clause) => clause.facet === 'statement' && 'values' in clause && clause.inverse,
  );
  if (hasInverse && (!plan || !options?.observeRelationRelease))
    throw new Error('Inverse disclosure requires the current filter plan and runtime release observer');
  const observeRelease = options?.observeRelationRelease;
  const releaseBefore = observeRelease ? (options?.openingRelationRelease ?? (await observeRelease())) : undefined;
  if (observeRelease && !releaseBefore)
    return {
      passed: [],
      dropped: hits.length,
      ...(options?.includeOutcomes ? { outcomes: hits.map(() => 'not_proven' as const) } : {}),
      relationRejected: true,
    };
  const relationProperties = new Set(options?.relationProperties);
  const keywordLeaves = plan?.leaves.filter(
    (clause) => clause.facet === 'statement' && clause.property === 'schema:keywords',
  );
  const keywordLeaf = keywordLeaves?.length === 1 ? keywordLeaves[0] : undefined;
  const bookDeadline = options?.candidateTermsDeadline;
  const prefixReader =
    options?.bookPrefix &&
    source.prepareBookKeywords &&
    source.readAnchors &&
    !relationProperties.has('schema:wordCount') &&
    source.readBookFilterCandidates?.bind(source);
  const keywordValues =
    options &&
    bookDeadline !== undefined &&
    (options.allowDefiniteRelationNonmatches || prefixReader) &&
    !options.conceptFilter &&
    options.spoilerThreshold === undefined &&
    options.filter &&
    bookFilterPredicate(options.filter) &&
    relationProperties.has('schema:keywords') &&
    hits.length <= REQUEST_SOURCE_KEYS &&
    keywordLeaf?.facet === 'statement' &&
    'values' in keywordLeaf &&
    !keywordLeaf.qualifiers &&
    keywordLeaf.values.length <= 64 &&
    new Set(keywordLeaf.values).size === keywordLeaf.values.length &&
    keywordLeaf.values.every((value) => routeOf(value) !== null)
      ? keywordLeaf.values
      : undefined;
  let relationRejected = false;
  let sourceChanged = false;
  let textRejected = false;
  const operands = plan?.leaves.map((clause) =>
    clause.facet === 'statement' && 'values' in clause ? sortedValues(clause.values) : undefined,
  );
  const hints = new Map<string, number>();
  if (plan) {
    for (const [name, clause] of clauses) {
      const index = plan.indices.get(currentClauseKey(clause));
      if (index !== undefined) hints.set(name, index);
    }
  }

  const groups = new Map<number, { ids: Set<string>; candidates: { hit: NativeHit; index: number }[] }>();
  for (const [index, hit] of hits.entries()) {
    let partition: number;
    try {
      partition = subjectPartition(hit.id);
    } catch {
      // An untrusted index id without an anchor cannot be disclosed.
      continue;
    }
    if (hit.partition !== partition) continue;
    let group = groups.get(partition);
    if (!group) {
      group = { ids: new Set(), candidates: [] };
      groups.set(partition, group);
    }
    group.ids.add(hit.id);
    group.candidates.push({ hit, index });
  }

  const checked: ({ hit: NativeHit; subject: IndexedSubject } | undefined)[] = new Array(hits.length);
  const outcomes: RelationFacetMatch[] | undefined = options?.includeOutcomes
    ? hits.map(() => 'not_proven')
    : undefined;
  const unprovenCandidates = options?.includeUnprovenCandidates ? new Set<NativeHit>() : undefined;
  type CurrentTextCandidate = { hit: NativeHit; subject: IndexedSubject; index: number };
  const textCandidates: CurrentTextCandidate[] = [];
  const recordText = ({ hit, subject, index }: CurrentTextCandidate, match: RelationFacetMatch) => {
    textRejected ||= match === 'not_proven';
    if (match === 'not_proven') unprovenCandidates?.add(hit);
    if (outcomes) outcomes[index] = match;
    if (match === true) checked[index] = { hit, subject };
  };
  const checkCurrentText = async (candidate: CurrentTextCandidate) => {
    if (options?.currentTextBatch) textCandidates.push(candidate);
    else recordText(candidate, options?.currentText ? await options.currentText(candidate.subject) : true);
  };
  const partitions = [...groups];
  const termIds = [...groups.values()].flatMap(({ ids }) => [...ids]);
  // Prefix order proves only text candidacy. Read the whole bounded window
  // together and separately prove the current relation for every eligible Book.
  const prefixTerms =
    prefixReader && keywordValues?.length === 1 && termIds.length ? await prefixReader(termIds, bookDeadline) : null;
  const characterTerms =
    options?.bookCharacterDeadline !== undefined &&
    source.readBookCharacterCandidates &&
    termIds.length > 0 &&
    termIds.length <= REQUEST_SOURCE_KEYS &&
    !options.conceptFilter &&
    readBookCharacterSearch(options.filter)
      ? await source.readBookCharacterCandidates(termIds, options.bookCharacterDeadline)
      : null;
  let termSnapshots =
    options?.candidateTermsDeadline !== undefined &&
    source.readCandidateTerms &&
    termIds.length > 0 &&
    termIds.length <= REQUEST_SOURCE_KEYS &&
    !options.conceptFilter &&
    [...(plan?.leaves ?? clauses.values())].every((clause) => clause.facet === 'type')
      ? await source.readCandidateTerms(termIds, options.candidateTermsDeadline)
      : (characterTerms ?? prefixTerms);
  if (termSnapshots) {
    if (termSnapshots.size !== groups.size) throw new Error('Incomplete catalogue candidate page');
    for (const [partition, { ids }] of groups)
      validateRequestSourceSnapshot(termSnapshots.get(partition), partition, [...ids]);
    if (
      prefixTerms &&
      [...prefixTerms.values()].some(
        (page) => page.epoch === undefined || page.subjects.some(({ type }) => type !== 'schema:Book'),
      )
    )
      termSnapshots = null;
  }
  const prefixPage = prefixTerms !== null && termSnapshots !== null;
  const bookKeywordValues = options?.allowDefiniteRelationNonmatches || prefixPage ? keywordValues : undefined;
  const bookKeywords = source.prepareBookKeywords && bookKeywordValues ? sortedValues(bookKeywordValues) : undefined;
  const lifetime = new RequestSourceLifetime();
  type Point = { probe: RelationFacetProbe; inverse?: true; result?: RelationFacetMatch };
  const pagePoints: Point[] = [];
  const bookSubjects = new Set<string>();
  let recheckBookAnchors = options?.bookCharacterDeadline !== undefined;
  let bookCandidateAnchorsRetained = false;
  const bookMatches = new Map<string, RelationFacetMatch>();
  const relationAnchors = new Map<
    number,
    Pick<SubjectAnchorSnapshot, 'position' | 'epoch' | 'bookUnchangedSince'> & {
      subjects: ReadonlyMap<string, SubjectAnchor & { statements?: IndexedSubject['statements'] }>;
    }
  >();
  // Retain the opening epoch from the actual predicate read. The native anchor
  // reader can then prove the complete intervening suffix for this Book set.
  const openings = new Map<number, { epoch: number; position: bigint }>();
  let anchorPositions = options?.bookSourcePositions;
  const dispatches: (() => Promise<void>)[] = [];
  let retained: RetainedRelationFacetPage | undefined;
  let next = 0;
  async function worker(): Promise<void> {
    while (!lifetime.stopped) {
      const entry = partitions[next++];
      if (!entry) return;
      const [partition, group] = entry;
      const ids = [...group.ids];
      const subjects = new Map<string, IndexedSubject>();
      const positions = new Map<string, bigint>();
      const epochs = hasInverse ? new Map<string, number>() : undefined;
      for (let offset = 0; offset < ids.length; offset += REQUEST_SOURCE_KEYS) {
        if (lifetime.stopped) return;
        const chunk = ids.slice(offset, offset + REQUEST_SOURCE_KEYS);
        const read = await lifetime.start(async () => {
          const snapshot = termSnapshots?.get(partition) ?? (await source.read(partition, chunk));
          const subjects = validateRequestSourceSnapshot(snapshot, partition, chunk);
          if (
            snapshot.epoch !== undefined &&
            (prefixPage ||
              ((options?.requireStablePage || options?.requireLiveKeyword) &&
                termIds.length <= REQUEST_SOURCE_KEYS &&
                chunk.every((id) => {
                  const type = subjects.get(id)?.type;
                  return type === 'schema:Book' || (options?.requireStablePage && type === 'schema:Recipe');
                })))
          )
            openings.set(partition, { epoch: snapshot.epoch, position: snapshot.position });
          return { position: snapshot.position, epoch: snapshot.epoch, subjects };
        });
        if (!read.ok) return;
        for (const id of chunk) {
          positions.set(id, read.value.position);
          if (read.value.epoch !== undefined) epochs?.set(id, read.value.epoch);
        }
        for (const [id, subject] of read.value.subjects) subjects.set(id, subject);
      }
      const points = new Map<string, Point>();
      const evaluations = new Map<string, () => Promise<{ match: RelationFacetMatch; relationRejected: boolean }>>();
      const eligible: { hit: NativeHit; subject: IndexedSubject; index: number }[] = [];
      for (const { hit, index } of group.candidates) {
        const subject = subjects.get(hit.id);
        if (
          !subject ||
          subject.visibility !== 'visible' ||
          subject.redirect !== null ||
          subject.securityRevision !== hit.securityRevision
        ) {
          if (outcomes) outcomes[index] = false;
          continue;
        }
        if (plan) {
          eligible.push({ hit, subject, index });
          if (evaluations.has(subject.id)) continue;
          const bookScalars =
            bookKeywordValues && subject.type === 'schema:Book'
              ? plan.leaves.map((clause): CurrentLeafMatch =>
                  clause === keywordLeaf
                    ? 'not_proven'
                    : clause.facet === 'type'
                      ? holdsCurrentType(subject.type, clause)
                      : currentStatementEvidence(subject.statements, clause),
                )
              : undefined;
          // A definite scalar failure decides this conjunction before any keyword reads.
          if (bookScalars && options?.allowDefiniteRelationNonmatches && plan.evaluate(bookScalars) === false) {
            recheckBookAnchors = true;
            evaluations.set(subject.id, async () => ({ match: false, relationRejected: false }));
            continue;
          }
          if (bookScalars && bookKeywords) {
            recheckBookAnchors = true;
            bookSubjects.add(subject.id);
            evaluations.set(subject.id, async () => {
              const match = plan.evaluate(
                bookScalars.map((value, index) =>
                  plan.leaves[index] === keywordLeaf ? (bookMatches.get(subject.id) ?? 'not_proven') : value,
                ),
              );
              return {
                match,
                relationRejected:
                  match === 'not_proven' || (match === false && !options?.allowDefiniteRelationNonmatches),
              };
            });
            continue;
          }
          // Hints determine work order only. Every leaf, including unreported negative leaves,
          // is resolved from current facts before evaluating the original boolean expression.
          const order = new Set<number>();
          for (const name of hit.matched) {
            const leaf = hints.get(name);
            if (leaf !== undefined) order.add(leaf);
          }
          for (const leaf of plan.leaves.keys()) order.add(leaf);
          const values: (CurrentLeafMatch | Point[])[] = new Array(plan.leaves.length);
          for (const leaf of order) {
            const clause = plan.leaves[leaf]!;
            if (bookScalars && clause !== keywordLeaf) {
              values[leaf] = bookScalars[leaf]!;
              continue;
            }
            if (clause.facet === 'statement' && 'values' in clause && clause.concept) {
              values[leaf] = 'not_proven';
              continue;
            }
            const overflow = clause.facet === 'statement' && subject.relationFacetOverflow?.includes(clause.property);
            const live =
              clause.facet === 'statement' &&
              relationProperties.has(clause.property) &&
              (plan.positive.has(leaf) ||
                (options?.requireLiveKeyword && clause.property === 'schema:keywords') ||
                !!clause.qualifiers?.length ||
                options?.spoilerThreshold !== undefined);
            const inverse = clause.facet === 'statement' && 'values' in clause && clause.inverse;
            if (clause.facet !== 'statement' || !('values' in clause) || !(overflow || live || inverse)) {
              values[leaf] =
                clause.facet === 'type'
                  ? holdsCurrentType(subject.type, clause)
                  : currentStatementEvidence(subject.statements, clause);
              continue;
            }
            values[leaf] = operands![leaf]!.map((value) => {
              const probe: RelationFacetProbe = {
                subject: subject.id,
                property: clause.property,
                value,
                ...(clause.qualifiers ? { qualifiers: clause.qualifiers } : {}),
                ...(options?.spoilerThreshold === undefined ? {} : { spoilerThreshold: options.spoilerThreshold }),
                // No active selection of this value also proves absence under a
                // spoiler limit. A withheld positive still needs its full witness.
                ...(options?.allowDefiniteRelationNonmatches &&
                  subject.type === 'schema:Book' &&
                  (clause.property === 'schema:keywords' || clause.property === 'schema:genre') &&
                  (plan.positive.has(leaf) || options.requireLiveKeyword) &&
                  !inverse &&
                  !clause.qualifiers && { proveAbsence: true }),
              };
              const key = JSON.stringify([inverse === true, probe]);
              let point = points.get(key);
              if (!point) {
                if (inverse && source.prepareRelationFacets) validateInverseProbe(partition, inverseProbe(probe));
                point = { probe, ...(inverse ? { inverse: true } : {}) };
                points.set(key, point);
              }
              return point;
            });
          }
          evaluations.set(subject.id, async () => {
            const resolved = values.map((value) =>
              Array.isArray(value) ? anyCurrentMatch(value.map((point) => point.result!)) : value,
            );
            const conceptLeaves = plan.leaves.some(
              (clause) => clause.facet === 'statement' && 'values' in clause && clause.concept,
            );
            if (conceptLeaves) {
              if (!options?.conceptFilter) return { match: 'not_proven', relationRejected: true };
              const current = await matchNativeConceptFilter(
                options.conceptFilter.reader,
                partition,
                {
                  subject: subject.id,
                  filter: options.filter!,
                  ...(options.spoilerThreshold === undefined ? {} : { spoilerThreshold: options.spoilerThreshold }),
                },
                options.conceptFilter.resolveCut,
                CONCEPT_STATEMENT_PREFIX_LIMITS,
                ({ leaf }) => {
                  if (leaf.kind !== 'catalogue') return null;
                  const index = plan.indices.get(currentClauseKey(leaf.clause));
                  if (index === undefined) return null;
                  const value = values[index];
                  if (value === undefined) return null;
                  const match = Array.isArray(value)
                    ? anyCurrentMatch(
                        value.map((point) => {
                          if (point.result === undefined) throw new TypeError('Relation evidence was not resolved');
                          return point.result;
                        }),
                      )
                    : value;
                  return {
                    read: async () => ({
                      status: 'current' as const,
                      match,
                      revalidate: async () => 'current' as const,
                    }),
                  };
                },
              );
              if (current.status === 'restart') throw new SearchOperationError('search_restart_required');
              if (current.status !== 'current') return { match: 'not_proven', relationRejected: true };
              return { match: current.match, relationRejected: current.match === 'not_proven' };
            }
            // Bounded uncertainty remains unknown through negation and cannot disclose a hit.
            const match = plan.evaluate(resolved);
            return {
              match,
              // Live rejection invalidates the indexed candidate total. Qualified negatives
              // also need this: bounded uncertainty cannot certify final exhaustion.
              relationRejected:
                match !== true &&
                ((options?.requireLiveKeyword && match === 'not_proven') ||
                  values.some((value, leaf) => {
                    const clause = plan.leaves[leaf]!;
                    if (value === 'not_proven') return true;
                    if (match === false && options?.allowDefiniteRelationNonmatches) return false;
                    const sensitive =
                      plan.positive.has(leaf) ||
                      (clause.facet === 'statement' &&
                        (!!clause.qualifiers?.length ||
                          options?.spoilerThreshold !== undefined ||
                          ('values' in clause && clause.inverse === true)));
                    return Array.isArray(value) && sensitive;
                  })),
            };
          });
          continue;
        }
        if (
          !hit.matched.every((name) => {
            const clause = clauses.get(name);
            return (
              clause === undefined ||
              (clause.facet === 'type'
                ? holdsCurrentType(subject.type, clause)
                : holdsCurrentStatements(subject.statements, clause) === true)
            );
          })
        )
          continue;
        await checkCurrentText({ hit, subject, index });
      }
      const pending = [...points.values()];
      pagePoints.push(...pending);
      dispatches.push(async () => {
        if (!retained)
          for (const inverse of [false, true]) {
            const selected = pending.filter((point) => !!point.inverse === inverse);
            for (let offset = 0; offset < selected.length; offset += MAX_RELATION_FACET_PROBES) {
              if (lifetime.stopped) return;
              const batch = selected.slice(offset, offset + MAX_RELATION_FACET_PROBES);
              const probe = await lifetime.start(() => {
                if (inverse) {
                  if (!options?.observeRelationRelease)
                    throw new Error('Inverse disclosure requires a runtime release observer');
                  return matchInverseRelationFacets(
                    source,
                    partition,
                    batch.map(({ probe }) => inverseProbe(probe)),
                    options.observeRelationRelease,
                  );
                }
                if (!source.matchRelationFacets) throw new Error('Relation disclosure requires relation facet probes');
                return source.matchRelationFacets(
                  partition,
                  batch.map((point) => point.probe),
                );
              });
              if (!probe.ok) return;
              const results = probe.value;
              if (!Array.isArray(results) || results.length !== batch.length)
                throw new Error('Malformed relation facet probe results');
              for (const [index, point] of batch.entries()) {
                const result = results[index];
                if (!Object.hasOwn(results, index) || (result !== true && result !== false && result !== 'not_proven'))
                  throw new Error('Malformed relation facet probe results');
                point.result = result;
              }
            }
          }
        const outcomesBySubject = new Map<string, { match: RelationFacetMatch; relationRejected: boolean }>();
        for (const [id, evaluate] of evaluations) outcomesBySubject.set(id, await evaluate());
        // Reanchor identity, disclosure and facts after retained concept membership work.
        const retired = new Set<string>();
        if (pagePoints.length || (recheckBookAnchors && !bookCandidateAnchorsRetained) || options?.conceptFilter) {
          for (let offset = 0; offset < ids.length; offset += REQUEST_SOURCE_KEYS) {
            const chunk = ids.slice(offset, offset + REQUEST_SOURCE_KEYS);
            const read = await lifetime.start(async () => {
              const anchors = relationAnchors.get(partition);
              if (anchors) return anchors;
              const snapshot = await source.read(partition, chunk);
              return {
                position: snapshot.position,
                ...(snapshot.epoch === undefined ? {} : { epoch: snapshot.epoch }),
                subjects: validateRequestSourceSnapshot(snapshot, partition, chunk),
              };
            });
            if (!read.ok) return;
            const closing = relationAnchors.get(partition);
            const opening = closing && !hasInverse ? anchorPositions?.get(partition) : undefined;
            // A pending locator is never a completed delivery. A prepared catalogue
            // can instead take one full, fresh observation at the closing position.
            // Every subject, including the rejected rows, must still agree. The
            // retained relation owner and the page's privacy FINAL still run below.
            let observedAgain = false;
            if (
              options?.requireStablePage &&
              anchorPositions === openings &&
              opening &&
              closing &&
              closing.epoch === opening.epoch &&
              closing.position > opening.position &&
              closing.bookUnchangedSince !== opening.position
            ) {
              const current = await lifetime.start(async () => {
                const snapshot = await source.read(partition, chunk);
                return (
                  snapshot.epoch === closing.epoch &&
                  snapshot.position === closing.position &&
                  isDeepStrictEqual(subjects, validateRequestSourceSnapshot(snapshot, partition, chunk))
                );
              });
              if (!current.ok) return;
              observedAgain = current.value;
            }
            for (const id of chunk) {
              const before = subjects.get(id);
              const after = read.value.subjects.get(id);
              if (
                (prefixPage && read.value.position !== positions.get(id)) ||
                (!observedAgain && !matchesSourceAnchorPosition(read.value, positions.get(id), opening)) ||
                (epochs?.has(id) && epochs.get(id) !== read.value.epoch) ||
                after?.visibility !== before?.visibility ||
                after?.redirect !== before?.redirect ||
                after?.type !== before?.type ||
                after?.securityRevision !== before?.securityRevision ||
                (options?.conceptFilter && JSON.stringify(after?.statements) !== JSON.stringify(before?.statements))
              )
                retired.add(id);
            }
          }
        }
        sourceChanged ||= retired.size > 0;
        for (const { hit, subject, index } of eligible) {
          if (retired.has(subject.id)) {
            relationRejected = true;
            if (outcomes) outcomes[index] = 'not_proven';
            continue;
          }
          const result = outcomesBySubject.get(subject.id)!;
          if (result.match === true) await checkCurrentText({ hit, subject, index });
          else if (outcomes) outcomes[index] = result.match;
          relationRejected ||= result.relationRejected;
          if (result.relationRejected) unprovenCandidates?.add(hit);
        }
      });
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, groups.size) }, async () => {
      try {
        await worker();
      } catch (error) {
        lifetime.fail(error);
      }
    }),
  );
  lifetime.throwIfFailed();
  const bookIds = [...bookSubjects];
  const bookPage =
    bookKeywords && bookIds.length
      ? await source.prepareBookKeywords!(
          bookIds,
          bookKeywords,
          bookDeadline!,
          options?.currentTextBatch ? { provisional: true } : undefined,
        )
      : undefined;
  if (bookPage) {
    if (
      !Array.isArray(bookPage.matches) ||
      bookPage.matches.length !== bookIds.length ||
      bookIds.some((_, index) => ![true, false, 'not_proven'].includes(bookPage.matches[index]!))
    )
      throw new Error('Malformed Book keyword results');
    for (const [index, id] of bookIds.entries()) bookMatches.set(id, bookPage.matches[index]!);
  }
  if (source.prepareRelationFacets && pagePoints.length) {
    // The opening candidate reads and the closing home checks enclose this entire
    // witness set. Share only identical physical tuples. Direction still controls
    // what a negative can prove in the original Boolean expression.
    const forward: RelationFacetProbe[] = [];
    const byTuple = hasInverse ? new Map<string, number>() : undefined;
    const indices = pagePoints.map(({ probe, inverse }) => {
      const tuple = inverse ? { ...probe, subject: probe.value, value: probe.subject } : probe;
      if (!byTuple) return forward.push(tuple) - 1;
      const key = JSON.stringify(tuple);
      const existing = byTuple.get(key);
      if (existing !== undefined) return existing;
      byTuple.set(key, forward.length);
      return forward.push(tuple) - 1;
    });
    retained = await source.prepareRelationFacets(forward);
    const values = await retained.match();
    if (
      !Array.isArray(values) ||
      values.length !== forward.length ||
      forward.some((_, index) => !Object.hasOwn(values, index)) ||
      values.some((value) => value !== true && value !== false && value !== 'not_proven')
    )
      throw new Error('Malformed relation facet probe results');
    for (const [index, point] of pagePoints.entries()) {
      const value = values[indices[index]!]!;
      point.result = point.inverse && value !== true ? 'not_proven' : value;
    }
  }
  bookCandidateAnchorsRetained = Boolean(
    options?.retainBookKeywordClose &&
    options.openingRelationRelease &&
    recheckBookAnchors &&
    bookPage?.revalidateOnSnapshot &&
    !retained &&
    !pagePoints.length &&
    !options.conceptFilter &&
    !hasInverse &&
    options.retainBookCandidateAnchors?.(bookPage),
  );
  // Compare each original home and Subject after observing relation evidence.
  if (
    ((recheckBookAnchors && !bookCandidateAnchorsRetained) || retained) &&
    source.readAnchors &&
    !options?.conceptFilter &&
    termIds.length <= REQUEST_SOURCE_KEYS
  ) {
    if (hasInverse) anchorPositions = undefined;
    else if (!anchorPositions && openings.size === groups.size) anchorPositions = openings;
    const current = await source.readAnchors(
      termIds,
      options?.bookCharacterDeadline ?? options?.candidateTermsDeadline,
      anchorPositions,
    );
    if (current.size !== groups.size) throw new Error('Incomplete relation candidate anchors');
    for (const [partition, group] of groups) {
      const snapshot = current.get(partition);
      const subjects = validateRequestSourceAnchors(snapshot, partition, [...group.ids]);
      relationAnchors.set(partition, { ...snapshot!, subjects });
    }
  }
  for (const dispatch of dispatches) await dispatch();
  lifetime.throwIfFailed();
  if (options?.currentTextBatch && textCandidates.length) {
    const matches = await options.currentTextBatch(textCandidates.map(({ subject }) => subject));
    if (!Array.isArray(matches) || matches.length !== textCandidates.length)
      throw new Error('Incomplete current text matches');
    for (const [index, candidate] of textCandidates.entries()) {
      const match = matches[index];
      if (match !== true && match !== false && match !== 'not_proven') throw new Error('Invalid current text match');
      recordText(candidate, match);
    }
  }
  const revalidateBookKeywords = () =>
    bookPage?.revalidateBeforeReleaseCheck && observeRelease && releaseBefore
      ? bookPage.revalidateBeforeReleaseCheck({ opening: releaseBefore, observe: observeRelease })
      : bookPage?.revalidate();
  const revalidateCurrent = async () => {
    if (bookPage && !(await revalidateBookKeywords())) return false;
    if (!observeRelease) return true;
    const active = await observeRelease();
    return active?.digest === releaseBefore!.digest && active.head === releaseBefore!.head;
  };
  const bookKeywordClose: BookKeywordClose | undefined =
    options?.retainBookKeywordClose &&
    options.openingRelationRelease &&
    bookPage?.revalidateOnSnapshot &&
    !retained &&
    (bookCandidateAnchorsRetained ||
      (!relationRejected && !textRejected && checked.some((entry) => entry !== undefined)))
      ? {
          now: revalidateCurrent,
          onSnapshot: bookPage.revalidateOnSnapshot,
          ...(bookCandidateAnchorsRetained && { originalAnchors: true }),
        }
      : undefined;
  if (
    sourceChanged ||
    (retained && !(await retained.revalidate())) ||
    (!bookKeywordClose && !(await revalidateCurrent()))
  ) {
    if (options?.requireStablePage) throw new SearchOperationError('index_not_ready');
    return {
      passed: [],
      dropped: hits.length,
      ...(outcomes ? { outcomes: hits.map(() => 'not_proven' as const) } : {}),
      relationRejected: true,
    };
  }
  const passed = checked.filter((entry) => entry !== undefined);
  return {
    passed,
    dropped: hits.length - passed.length,
    ...(outcomes ? { outcomes } : {}),
    ...(unprovenCandidates?.size ? { unprovenCandidates } : {}),
    ...(relationRejected ? { relationRejected: true } : {}),
    ...(textRejected ? { textRejected: true } : {}),
    ...(bookKeywordClose ? { bookKeywordClose } : {}),
  };
}

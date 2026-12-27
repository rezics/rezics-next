import { relationFacetProperty, type FilterDocument, type FilterRelease } from '@rezics/filter';
import { SEARCH_GLOBAL_CONTEXT as GLOBAL_CONTEXT } from './global-context.ts';
import { ProblemError } from '../http/problem-error.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { routeOf } from '../route/route.ts';
import type { Access, Actor } from '../request/access.ts';
import type { SearchCursorBinding, SearchSortValue } from './cursor.ts';
import { checkHits, type FactClause } from './disclosure/check.ts';
import { compileFilter } from './filter.ts';
import type { SearchHit } from './query.ts';
import { decodeRatingCursor, encodeRatingCursor, type RatingCursorContext, type RatingPhase } from './rating-cursor.ts';
import type { PublicRatingFigure } from './rating-source.ts';
import { validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import { subjectPartition, type SubjectSource } from './source.ts';
import type { parseText } from './text.ts';
import { collectUsefulPage, type SearchFrontier } from './useful-page.ts';

export type RealmRatingContext = RatingCursorContext & {
  realm: { authority: string; revision: string };
  generation: number;
  asOf: string;
  /** Opaque current native observations bound into the signed continuation scope. */
  questionIdentity: string;
  questionRevision: number;
  questionProvenance: string;
  observation: string;
  priorGeneration: string;
  canonicalGeneration: string;
  publicationGeneration: string;
  meaningDigest: string | null;
  searchGeneration: number;
  priorActive: boolean;
  priorUpdating: boolean;
};
export type RealmRatingQuery = {
  principal: string;
  populationId: string;
  release: FilterRelease | undefined;
  meaningDigest: string | undefined;
  text: ReturnType<typeof parseText> | undefined;
  filter: FilterDocument | undefined;
  deadline: number;
  /** Live HTTP token/actor authority, not recovered from the principal or cursor. */
  authority?: { access: Access; actor: Actor };
};
export type RealmRatingHit = SearchHit & {
  ratingPhase: RatingPhase;
  /** Figure-home snapshot, including proven absence; independent of canonical Subject-home positions. */
  position: bigint;
  threshold: 5 | 10;
  figure: PublicRatingFigure | null;
  /** Consumed canonical row which already appeared in the scored phase. */
  suppressed?: true;
};

/** A repeat probe reads exactly one raw head. A blocked probe never establishes EOF. */
export type RealmCanonicalRequest = SearchFrontier & { size: number; repeatOnly?: true };
export type RealmCanonicalTail = 'open' | 'blocked' | 'exhausted';

/** Content-owned native seam. No default provider is fabricated from Global/indexed figures.
 * observe checks current Context read AND ban authority for this principal, even for empty queries.
 * HTTP supplies the live Access/Actor; standalone compositions own equivalent native authority.
 * A provider unable to evaluate that authority rejects instead of inferring a grant from the principal.
 * authority changes on every relevant access transition, revision on every canonical population,
 * figure revision, prior eligibility or meaning change (including null -> eligible -> null).
 * read seeks the COMPLETE canonical predicate in native scored-descending/unscored order, with
 * name_sort missing-last and ID ties. It must preserve catalogue text/analyzer/Boolean semantics,
 * not filter or sort a fetched prefix. Both phases use the same frozen same-population prior.
 * Each read owns one bounded native seek; absent/denied/partial evidence rejects, never empty EOF.
 */
export interface RealmRatingSource {
  observe(query: RealmRatingQuery): Promise<RealmRatingContext>;
  /** Bounded rating-index pages keyed by their subject-home partition. Search owns their merge. */
  readScoredFrontiers(
    query: RealmRatingQuery,
    context: RealmRatingContext,
    request: SearchFrontier & { size: number },
  ): Promise<{
    context: RealmRatingContext;
    partitions: readonly Readonly<{ partition: number; hits: readonly RealmRatingHit[] }>[];
  }>;
  /** Current Search name_sort walk. It must prove every candidate's rating eligibility natively. */
  readUnscored(
    query: RealmRatingQuery,
    context: RealmRatingContext,
    request: RealmCanonicalRequest,
  ): Promise<{
    context: RealmRatingContext;
    hits: RealmRatingHit[];
    /** Only a raw canonical reader can attest continuity and complete empty seeks. */
    tail?: RealmCanonicalTail;
  }>;
}

const notReady = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
const restart = () => new ProblemError('search_restart_required');

async function native<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (error instanceof ProblemError) throw error;
    throw notReady();
  }
}

function validateContext(value: RealmRatingContext, populationId: string): RealmRatingContext {
  if (
    !value ||
    value.questionId !== STANDARD_QUESTION_ID ||
    value.populationId !== populationId ||
    populationId === GLOBAL_CONTEXT.id ||
    routeOf(populationId) === null ||
    !(value.priorEpoch === null || (Number.isSafeInteger(value.priorEpoch) && value.priorEpoch > 0)) ||
    !value.realm ||
    ![value.realm.authority, value.realm.revision].every(
      (part) => typeof part === 'string' && part.length > 0 && part.length <= 256,
    ) ||
    !Number.isSafeInteger(value.generation) ||
    value.generation < 1 ||
    typeof value.asOf !== 'string' ||
    !Number.isFinite(Date.parse(value.asOf)) ||
    typeof value.questionIdentity !== 'string' ||
    value.questionIdentity.length < 1 ||
    value.questionIdentity.length > 256 ||
    !Number.isSafeInteger(value.questionRevision) ||
    value.questionRevision < 1 ||
    typeof value.questionProvenance !== 'string' ||
    value.questionProvenance.length < 1 ||
    value.questionProvenance.length > 256 ||
    typeof value.observation !== 'string' ||
    value.observation.length < 1 ||
    value.observation.length > 256 ||
    typeof value.priorGeneration !== 'string' ||
    !/^[0-9]+$/.test(value.priorGeneration) ||
    typeof value.canonicalGeneration !== 'string' ||
    value.canonicalGeneration.length < 1 ||
    value.canonicalGeneration.length > 256 ||
    typeof value.publicationGeneration !== 'string' ||
    value.publicationGeneration.length < 1 ||
    value.publicationGeneration.length > 256 ||
    !(value.meaningDigest === null || (typeof value.meaningDigest === 'string' && value.meaningDigest.length <= 256)) ||
    !Number.isSafeInteger(value.searchGeneration) ||
    value.searchGeneration < 1 ||
    typeof value.priorActive !== 'boolean' ||
    typeof value.priorUpdating !== 'boolean' ||
    (!value.priorActive && value.priorUpdating) ||
    value.priorActive !== (value.priorEpoch !== null) ||
    value.generation !== value.searchGeneration
  )
    throw notReady();
  return structuredClone(value);
}

function sameContext(left: RealmRatingContext, right: RealmRatingContext): boolean {
  return (
    left.questionId === right.questionId &&
    left.populationId === right.populationId &&
    left.priorEpoch === right.priorEpoch &&
    left.generation === right.generation &&
    left.questionIdentity === right.questionIdentity &&
    left.questionRevision === right.questionRevision &&
    left.questionProvenance === right.questionProvenance &&
    left.observation === right.observation &&
    left.priorGeneration === right.priorGeneration &&
    left.canonicalGeneration === right.canonicalGeneration &&
    left.publicationGeneration === right.publicationGeneration &&
    left.meaningDigest === right.meaningDigest &&
    left.searchGeneration === right.searchGeneration &&
    left.priorActive === right.priorActive &&
    left.priorUpdating === right.priorUpdating &&
    left.realm.authority === right.realm.authority &&
    left.realm.revision === right.realm.revision
  );
}

/** Separately bound native adapter: never relax or route Realm figures through the Global validator. */
export function normalizeRealmRatingHit(hit: RealmRatingHit, context: RealmRatingContext): void {
  if (
    !hit ||
    subjectPartition(hit.id) !== hit.partition ||
    typeof hit.position !== 'bigint' ||
    hit.position < 0n ||
    (hit.threshold !== 5 && hit.threshold !== 10)
  )
    throw notReady();
  const figure = hit.figure;
  if (hit.suppressed !== undefined && (hit.suppressed !== true || (hit.ratingPhase === 'unscored' && figure !== null)))
    throw notReady();
  if (figure !== null) {
    if (
      !figure ||
      Object.keys(figure).sort().join(',') !==
        'asOf,count,mean,populationId,priorEpoch,questionId,revision,score,subjectId' ||
      figure.subjectId !== hit.id ||
      figure.questionId !== context.questionId ||
      figure.populationId !== context.populationId ||
      !Number.isSafeInteger(figure.count) ||
      figure.count < 0 ||
      ![figure.mean, figure.score].every(
        (value) => value === null || (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10),
      ) ||
      typeof figure.revision !== 'string' ||
      !/^[1-9][0-9]{0,18}$/.test(figure.revision) ||
      BigInt(figure.revision) > 9_223_372_036_854_775_807n ||
      typeof figure.asOf !== 'string' ||
      !Number.isFinite(Date.parse(figure.asOf)) ||
      !(figure.priorEpoch === null || (Number.isSafeInteger(figure.priorEpoch) && figure.priorEpoch > 0)) ||
      (figure.count < hit.threshold && (figure.mean !== null || figure.score !== null)) ||
      figure.count < hit.threshold ||
      (figure.score !== null && (figure.mean === null || figure.priorEpoch === null)) ||
      (figure.count >= hit.threshold && figure.mean === null)
    )
      throw notReady();
  }
  const scored =
    figure !== null && context.priorEpoch !== null && figure.priorEpoch === context.priorEpoch && figure.score !== null;
  const expectedPhase = scored ? 'scored' : 'unscored';
  const tuple = hit.sort;
  const name = tuple?.[scored ? 1 : 0];
  if (
    hit.ratingPhase !== expectedPhase ||
    !Array.isArray(tuple) ||
    tuple.length !== (scored ? 3 : 2) ||
    tuple.at(-1) !== hit.id ||
    (scored && tuple[0] !== figure!.score) ||
    !(name === null || (typeof name === 'string' && name.length <= 512 && name.isWellFormed()))
  )
    throw notReady();
}

function compare(left: SearchFrontier, right: SearchFrontier): number {
  if (left.ratingPhase !== right.ratingPhase) return left.ratingPhase === 'scored' ? -1 : 1;
  const a = left.after!;
  const b = right.after!;
  if (left.ratingPhase === 'scored' && a[0] !== b[0]) return (b[0] as number) - (a[0] as number);
  const nameIndex = left.ratingPhase === 'scored' ? 1 : 0;
  const leftName = a[nameIndex];
  const rightName = b[nameIndex];
  if (leftName !== rightName) {
    if (leftName === null) return 1;
    if (rightName === null) return -1;
    return Buffer.compare(Buffer.from(leftName as string), Buffer.from(rightName as string));
  }
  return Buffer.compare(Buffer.from(a.at(-1) as string), Buffer.from(b.at(-1) as string));
}

function validateReadPageContext(value: RealmRatingContext, context: RealmRatingContext, populationId: string) {
  const observed = validateContext(value, populationId);
  if (!sameContext(context, observed)) throw restart();
  return observed;
}

function orderPartitionPages(
  partitions: readonly {
    partition: number;
    hits: readonly RealmRatingHit[];
  }[],
  request: SearchFrontier & { size: number },
  context: RealmRatingContext,
): RealmRatingHit[] {
  const seenPartitions = new Set<number>();
  const hits: RealmRatingHit[] = [];
  for (const page of partitions) {
    if (
      !page ||
      !Number.isInteger(page.partition) ||
      page.partition < 0 ||
      page.partition > 4095 ||
      seenPartitions.has(page.partition) ||
      !Array.isArray(page.hits) ||
      page.hits.length > request.size
    )
      throw notReady();
    seenPartitions.add(page.partition);
    let previous: SearchFrontier | undefined = request.ratingPhase === 'scored' ? request : undefined;
    for (const hit of page.hits) {
      normalizeRealmRatingHit(hit, context);
      if (hit.ratingPhase !== 'scored' || hit.partition !== page.partition) throw notReady();
      const current = { after: hit.sort, ratingPhase: hit.ratingPhase };
      if (previous && compare(previous, current) >= 0) throw notReady();
      previous = current;
      hits.push(hit);
    }
  }
  hits.sort((a, b) => compare({ after: a.sort, ratingPhase: 'scored' }, { after: b.sort, ratingPhase: 'scored' }));
  const ids = new Set<string>();
  for (const hit of hits) {
    if (ids.has(hit.id)) throw notReady();
    ids.add(hit.id);
  }
  return hits.slice(0, request.size);
}

type CanonicalWindow = { hits: RealmRatingHit[]; tail: RealmCanonicalTail | undefined };

/** A full page can spend only its remaining rounds. Never use a refilled or
 * prefetched head as proof that the intervening canonical rows were repeats. */
async function filledFrontier(
  window: CanonicalWindow,
  lastId: string,
  rounds: number,
  ratings: RealmRatingSource,
  query: RealmRatingQuery,
  context: RealmRatingContext,
): Promise<SearchFrontier | null> {
  const index = window.hits.findIndex((hit) => !hit.suppressed && hit.id === lastId);
  if (index < 0) throw notReady();
  const last = window.hits[index]!;
  let consumed: SearchFrontier = { ratingPhase: last.ratingPhase, after: last.sort };
  if (window.tail === 'blocked') return consumed;
  for (const hit of window.hits.slice(index + 1)) {
    if (hit.ratingPhase !== 'unscored' || !hit.suppressed) return consumed;
    consumed = { ratingPhase: 'unscored', after: hit.sort };
  }
  if (window.tail === 'exhausted') return null;
  if (window.tail !== 'open' || !context.priorActive || consumed.ratingPhase !== 'unscored') return consumed;

  for (; rounds < 3; rounds++) {
    if (Date.now() >= query.deadline) throw new ProblemError('deadline_exceeded');
    const page = await ratings.readUnscored(query, context, { ...consumed, size: 1, repeatOnly: true });
    validateReadPageContext(page.context, context, query.populationId);
    if (!Array.isArray(page.hits) || page.hits.length > 1) throw notReady();
    if (page.tail === 'exhausted' && !page.hits.length) return null;
    const head = page.hits[0];
    if (page.tail !== 'open' || !head) break;
    normalizeRealmRatingHit(head, context);
    if (head.ratingPhase !== 'unscored' || !head.suppressed) break;
    const next: SearchFrontier = { ratingPhase: 'unscored', after: head.sort };
    if (compare(consumed, next) >= 0) throw notReady();
    consumed = next;
  }
  return consumed;
}

export async function readRealmRatingOrder(options: {
  ratings: RealmRatingSource | undefined;
  source: SubjectSource;
  query: RealmRatingQuery;
  cursors: KeyRing;
  binding: SearchCursorBinding;
  cursor?: string;
  limit: number;
  now: number;
}) {
  const { ratings, query } = options;
  if (!ratings) throw notReady();
  const context = validateContext(await native(() => ratings.observe(query)), query.populationId);
  let frontier: SearchFrontier | undefined;
  if (options.cursor !== undefined) {
    const decoded = await decodeRatingCursor(options.cursors, options.binding, context, options.cursor, options.now);
    if (!decoded.ok) {
      if (decoded.reason !== 'invalid') throw restart();
      throw new ProblemError('invalid_request', {
        errors: [{ pointer: '/cursor', code: 'invalid_format' }],
      });
    }
    if (decoded.generation !== context.generation) throw restart();
    frontier = { after: decoded.after, ratingPhase: decoded.phase };
  }
  const compiled = query.filter
    ? await native(async () => compileFilter(query.filter!, { prefix: 'f', relationOverflow: true }))
    : undefined;
  const clauses = new Map<string, FactClause>(compiled?.leaves.map((leaf) => [leaf.name, leaf]));
  const relationProperties = query.release
    ? [
        ...new Set(
          compiled?.leaves.flatMap((leaf) =>
            leaf.facet === 'statement' && relationFacetProperty(query.release!, leaf.property) ? [leaf.property] : [],
          ),
        ),
      ]
    : [];
  const source: SubjectSource = {
    ...options.source,
    async read(partition, ids) {
      const snapshot = await options.source.read(partition, ids);
      validateRequestSourceSnapshot(snapshot, partition, ids);
      return snapshot;
    },
    count: options.source.count.bind(options.source),
    ...(options.source.matchRelationFacets
      ? {
          matchRelationFacets: options.source.matchRelationFacets.bind(options.source),
        }
      : {}),
  };
  const window: CanonicalWindow = { hits: [], tail: undefined };
  const page = await native(() =>
    collectUsefulPage({
      limit: options.limit,
      ...(frontier ? { frontier } : {}),
      read: async (request) => {
        if (Date.now() >= query.deadline) throw new ProblemError('deadline_exceeded');
        window.tail = undefined;
        let hits: RealmRatingHit[] = [];
        if (request.ratingPhase !== 'unscored' && context.priorEpoch !== null) {
          const page = await ratings.readScoredFrontiers(query, context, request);
          validateReadPageContext(page.context, context, query.populationId);
          if (!Array.isArray(page.partitions)) throw notReady();
          hits = orderPartitionPages(page.partitions, request, context);
        }
        if (request.ratingPhase === 'unscored' || hits.length < request.size) {
          const page = await ratings.readUnscored(query, context, {
            ...(request.ratingPhase === 'unscored' && request.after !== undefined
              ? { after: request.after, ratingPhase: 'unscored' as const }
              : {}),
            size: request.size - hits.length,
          });
          validateReadPageContext(page.context, context, query.populationId);
          if (!Array.isArray(page.hits) || page.hits.length > request.size - hits.length) throw notReady();
          // Each seek proves one partition of the order. A valid scored tuple is
          // still invalid evidence for the unscored complement.
          if (page.hits.some((hit) => hit.ratingPhase !== 'unscored')) throw notReady();
          hits = [...hits, ...page.hits];
          window.tail = page.tail;
        }
        const positions = new Map<number, bigint>();
        let previous: SearchFrontier | undefined = request.after ? request : undefined;
        const ids = new Map<string, RatingPhase>();
        for (const hit of hits) {
          normalizeRealmRatingHit(hit, context);
          const current = { after: hit.sort, ratingPhase: hit.ratingPhase };
          const priorPhase = ids.get(hit.id);
          const duplicatePhase = priorPhase === 'scored' && hit.ratingPhase === 'unscored' && hit.suppressed === true;
          if ((previous && compare(previous, current) >= 0) || (priorPhase !== undefined && !duplicatePhase))
            throw notReady();
          if (positions.has(hit.partition) && positions.get(hit.partition) !== hit.position) throw notReady();
          positions.set(hit.partition, hit.position);
          ids.set(hit.id, hit.ratingPhase);
          previous = current;
        }
        window.hits = hits;
        return { hits };
      },
      check: async (hits) => {
        const checked = await checkHits(
          source,
          hits,
          clauses,
          query.filter ? { filter: query.filter, relationProperties } : undefined,
        );
        if (window.tail && checked.dropped) window.tail = 'blocked';
        return new Map(
          checked.passed
            .filter(({ hit }) => !(hit as RealmRatingHit).suppressed)
            .map(({ hit, subject }) => [hit as SearchHit, subject]),
        );
      },
      canonicalId: (subject) => subject.id,
    }),
  );
  if (page.status === 'preparing') throw notReady();
  let consumed: SearchFrontier | null = page.status === 'exhausted' ? null : page.frontier;
  if (page.status === 'filled' && window.tail) {
    consumed = await native(() => filledFrontier(window, page.values.at(-1)!.id, page.rounds, ratings, query, context));
  }
  const next =
    consumed === null
      ? null
      : await encodeRatingCursor(
          options.cursors,
          options.binding,
          context,
          {
            generation: context.generation,
            phase: consumed.ratingPhase!,
            after: consumed.after as SearchSortValue[],
          },
          options.now,
        );
  return {
    subjects: page.values,
    next,
    as_of: context.asOf,
    async finalize() {
      const current = validateContext(await native(() => ratings.observe(query)), query.populationId);
      if (!sameContext(context, current)) throw restart();
    },
  };
}

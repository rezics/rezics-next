import canonicalize from 'canonicalize';
import { admitFilter, parseFilter } from '@rezics/filter';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { ProblemError } from '../http/problem-error.ts';
import {
  createRealmRankOrderSource,
  withRealmRankPage,
  type LocalRankPage,
  type CatalogueObservation,
  type RealmRankScoredCanonicalKey,
} from '../rating/realm-rank.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import { snapshotReadActor } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { subjectGenerations } from './indices.ts';
import type { OpenSearch, SearchRequestOptions } from './opensearch.ts';
import { SearchOperationError } from './operation-outcomes.ts';
import {
  createRealmRatingScoredReader,
  discloseRealmRatingWindow,
  readRealmRatingCanonical,
  readRealmRatingRelease,
} from './realm-rating-native-read.ts';
import type { RealmRatingContext, RealmRatingHit, RealmRatingQuery, RealmRatingSource } from './realm-rating-order.ts';
import type { SubjectSource } from './source.ts';
import type { SearchFrontier } from './useful-page.ts';

type Dependencies = {
  pool: Pool;
  search: OpenSearch;
  prefix: string;
  tokens: KeyRing;
  /** The same configured, fenced current Subject source supplied to readRealmRatingOrder.
   * Predicate-free traversal can defer facts to that outer reader. Predicate execution
   * requires this source; constructing an unfenced source from just Pool is unsafe.
   */
  source?: SubjectSource;
};

const MAX_SEEKS = 6 * 4096 + 600;
const MAX_ROWS = 51 * 4096 + 9600;
const notReady = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });

function remaining(query: RealmRatingQuery): number {
  const milliseconds = query.deadline - Date.now();
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) throw new ProblemError('deadline_exceeded');
  return Math.max(1, Math.floor(milliseconds));
}

/** Keep physical Search calls on the same deadline as native Pool checkout and cleanup. */
function requestSearch(search: OpenSearch, query: RealmRatingQuery): OpenSearch {
  return {
    ...search,
    async request<T>(
      method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
      path: string,
      body?: unknown,
      options?: SearchRequestOptions,
    ) {
      const timeoutMs = Math.min(options?.timeoutMs ?? Infinity, remaining(query));
      const result = await search.request<T>(method, path, body, { ...options, timeoutMs });
      remaining(query);
      return result;
    },
  };
}

function pageEvidence({ read: _read, ...evidence }: LocalRankPage) {
  return evidence;
}

function contextOf(
  observed: CatalogueObservation | LocalRankPage,
  query: RealmRatingQuery,
  generation: number,
  meaning: { digest: string; head: number } | null,
): RealmRatingContext {
  const meaningDigest = query.meaningDigest ?? null;
  const compact = 'read' in observed;
  const observation = canonicalize([
    compact ? 'local-page' : observed.placement ? 'local' : 'routed',
    compact ? pageEvidence(observed) : observed,
    generation,
    meaning,
    query.principal,
    query.text ?? null,
    query.filter ?? null,
  ]);
  if (observation === undefined) throw notReady();
  return {
    questionId: STANDARD_QUESTION_ID,
    populationId: observed.populationId,
    priorEpoch: observed.priorEpoch,
    realm: { authority: observed.realmAuthority, revision: observed.realmRevision },
    generation,
    searchGeneration: generation,
    asOf: new Date().toISOString(),
    questionIdentity: observed.questionIdentity,
    questionRevision: observed.questionRevision,
    questionProvenance: observed.questionProvenance,
    priorGeneration: observed.priorGeneration,
    canonicalGeneration: observed.canonicalPopulation.generation,
    publicationGeneration: observed.publicationGeneration,
    priorActive: observed.priorActive,
    priorUpdating: observed.priorUpdating,
    meaningDigest,
    observation: createHash('sha256').update(observation).digest('hex'),
  };
}

function assertContext(expected: RealmRatingContext, current: RealmRatingContext): void {
  const { asOf: _expectedTime, ...before } = expected;
  const { asOf: _currentTime, ...after } = current;
  if (!isDeepStrictEqual(before, after)) throw new ProblemError('search_restart_required');
}

function scoredRequest(request: SearchFrontier & { size: number }): RealmRankScoredCanonicalKey | null {
  if (
    !Number.isInteger(request.size) ||
    request.size < 1 ||
    request.size > 200 ||
    (request.ratingPhase !== undefined && request.ratingPhase !== 'scored')
  )
    throw notReady();
  if (request.after === undefined) return null;
  const [score, name, id] = request.after;
  if (
    request.ratingPhase !== 'scored' ||
    request.after.length !== 3 ||
    typeof score !== 'number' ||
    !Number.isFinite(score) ||
    score < 0 ||
    score > 10 ||
    !(name === null || (typeof name === 'string' && name.length <= 512 && name.isWellFormed())) ||
    typeof id !== 'string' ||
    routeOf(id) === null
  )
    throw notReady();
  const stored = String(score);
  if (!/^(?:[0-9](?:\.[0-9]{1,4})?|10(?:\.0{1,4})?)$/.test(stored)) throw notReady();
  return { score: stored, name, subjectId: id };
}

/** Live request authority is mandatory; native observations never constitute a cached grant. */
export function createRealmRatingNativeSource(deps: Dependencies): RealmRatingSource {
  return createSource(deps);
}

/** Run only the installed Search processors. An unavailable topology declines
 * before reading candidates. Once local work starts a failure is final. */
export async function withNativeRealmPage<T>(
  deps: Dependencies & { clock: (() => Date) | undefined },
  query: RealmRatingQuery,
  work: (source: RealmRatingSource) => Promise<T>,
): Promise<T> {
  remaining(query);
  const authority = query.authority;
  if (!authority || !deps.source) throw notReady();
  const actor = snapshotReadActor(authority.actor);
  if (query.principal !== (actor.kind === 'anonymous' ? 'anonymous' : `account:${actor.accountId}`)) throw notReady();
  const { access } = authority;
  const { pool, tokens, clock } = deps;
  const owner = { pool, tokens, access, ...(clock && { clock }) };
  let privateFailure: unknown;
  try {
    const outcome = await withRealmRankPage(owner, actor, query.populationId, query.deadline, async (page) => {
      const scoped = { query, page, native: createRealmRankOrderSource(owner), live: true };
      try {
        return await work(createSource(deps, scoped));
      } catch (error) {
        privateFailure = error;
        throw error;
      } finally {
        scoped.live = false;
      }
    });
    if (outcome.local) return outcome.result;
  } catch (error) {
    if (error === privateFailure || error instanceof ProblemError) throw error;
    remaining(query);
    throw notReady();
  }
  // The compact attempt already paid the standard admission and observed no
  // local placement. Continue at the same routed capture as catalogue.observe.
  return work(createSource(deps, undefined, query));
}

type ScopedPage = {
  query: RealmRatingQuery;
  page: LocalRankPage;
  native: ReturnType<typeof createRealmRankOrderSource>;
  live: boolean;
};

function createSource(deps: Dependencies, scoped?: ScopedPage, routedOpening?: RealmRatingQuery): RealmRatingSource {
  // Request-local work only. No native observations, candidates or grants survive a read.
  // The outer collector has at most three rounds. Reserve raw frontier work too,
  // including empty seeks and unused candidates; useful hits cannot refund it.
  const budgets = new WeakMap<
    RealmRatingQuery,
    {
      observation: string;
      scored: number;
      unscored: number;
      seeks: number;
      rows: number;
      candidates: number;
      candidateLimit: number;
    }
  >();
  const work = (query: RealmRatingQuery, context: RealmRatingContext, phase: 'scored' | 'unscored', size: number) => {
    if (!Number.isInteger(size) || size < 1 || size > 200) throw notReady();
    let budget = budgets.get(query);
    if (!budget) {
      budget = {
        observation: context.observation,
        scored: 0,
        unscored: 0,
        seeks: 0,
        rows: 0,
        candidates: 0,
        // The first collector window is min(200, 2*usefulSize+1).
        candidateLimit: Math.min(600, 3 * size),
      };
      budgets.set(query, budget);
    }
    if (budget.observation !== context.observation) throw new ProblemError('search_restart_required');
    if (++budget[phase] > 3) throw notReady();
    const root = budget;
    return {
      canProbe(homes: number) {
        // A one-head probe reserves one row and one seek per occupied home.
        return (
          deps.source !== undefined &&
          root.candidates < root.candidateLimit &&
          root.seeks + homes <= MAX_SEEKS &&
          root.rows + homes <= MAX_ROWS
        );
      },
      reserve(rows: number) {
        remaining(query);
        if (++root.seeks > MAX_SEEKS || (root.rows += rows) > MAX_ROWS) throw notReady();
      },
      window(size: number) {
        const available = Math.min(size, root.candidateLimit - root.candidates);
        if (available < 1) throw notReady();
        return available;
      },
      consume(rows: number) {
        if ((root.candidates += rows) > root.candidateLimit) throw notReady();
      },
    };
  };
  const observe = async (query: RealmRatingQuery) => {
    remaining(query);
    const authority = query.authority;
    if (!authority) throw notReady();
    const principal = authority.actor.kind === 'anonymous' ? 'anonymous' : `account:${authority.actor.accountId}`;
    if (query.principal !== principal) throw notReady();
    if (scoped && (!scoped.live || query !== scoped.query)) throw notReady();
    const native =
      scoped?.native ?? createRealmRankOrderSource({ pool: deps.pool, access: authority.access, tokens: deps.tokens });
    const selected = { realmId: query.populationId, questionId: STANDARD_QUESTION_ID };
    let observed: CatalogueObservation | LocalRankPage;
    if (scoped) observed = scoped.page;
    else if (routedOpening === query) {
      routedOpening = undefined;
      observed = {
        ...(await native.observe(authority.actor, selected, { deadline: query.deadline })),
        placement: null,
      };
    } else observed = await native.catalogue.observe(authority.actor, selected, { deadline: query.deadline });
    if (observed.populationId !== query.populationId || observed.question.id !== STANDARD_QUESTION_ID) throw notReady();
    let meaning: { digest: string; head: number } | null = null;
    if (query.release !== undefined || query.meaningDigest !== undefined || query.filter !== undefined) {
      const current = await readRealmRatingRelease(deps.pool, query.deadline);
      if (!current || !query.release || !query.meaningDigest) throw notReady();
      if (current.digest !== query.meaningDigest || !isDeepStrictEqual(current.release, query.release))
        throw new ProblemError('search_restart_required');
      meaning = { digest: current.digest, head: current.head };
      if (
        query.filter &&
        !isDeepStrictEqual(admitFilter(parseFilter(query.filter), query.release, { inverse: true }), query.filter)
      )
        throw notReady();
    }
    const { active } = await subjectGenerations(requestSearch(deps.search, query), deps.prefix);
    if (active === null) throw notReady();
    return { native, observed, context: contextOf(observed, query, active, meaning) };
  };
  const current = async (query: RealmRatingQuery, expected: RealmRatingContext) => {
    const value = await observe(query);
    assertContext(expected, value.context);
    return value;
  };
  const run = <T>(query: RealmRatingQuery, read: () => Promise<T>): Promise<T> =>
    withRequestDeadline(query.deadline, async () => {
      try {
        remaining(query);
        const result = await read();
        remaining(query);
        return result;
      } catch (error) {
        if (error instanceof ProblemError) throw error;
        if (error instanceof SearchOperationError && error.code === 'search_restart_required')
          throw new ProblemError('search_restart_required');
        remaining(query);
        throw notReady();
      }
    });
  const predicateReady = (query: RealmRatingQuery) => {
    if ((query.text !== undefined || query.filter !== undefined) && !deps.source) throw notReady();
  };
  return {
    observe: (query) =>
      run(query, async () => {
        const value = await observe(query);
        // The public observation brackets an outer page invocation. Internal
        // current() observations never renew its refill allowance or authority.
        if (!scoped) budgets.delete(query);
        return value.context;
      }),
    readScoredFrontiers: (query, context, request) =>
      run(query, async () => {
        const { native, observed } = await current(query, context);
        const after = scoredRequest(request);
        predicateReady(query);
        const budget = work(query, context, 'scored', request.size);
        const hits: RealmRatingHit[] = [];
        if (observed.priorActive) {
          const read = createRealmRatingScoredReader({
            native,
            observed,
            query,
            context,
            after,
            size: request.size,
            prefix: deps.prefix,
            reserve: budget.reserve,
          });
          while (hits.length < request.size) {
            const raw = await read(budget.window(request.size - hits.length));
            budget.consume(raw.length);
            if (raw.length === 0) break;
            hits.push(
              ...(await discloseRealmRatingWindow({
                pool: deps.pool,
                search: requestSearch(deps.search, query),
                source: deps.source,
                prefix: deps.prefix,
                query,
                context,
                observed,
                hits: raw,
              })),
            );
          }
        }
        const partitions = new Map<number, RealmRatingHit[]>();
        for (const hit of hits) {
          const partition = partitions.get(hit.partition) ?? [];
          partition.push(hit);
          partitions.set(hit.partition, partition);
        }
        const refreshed = await current(query, context);
        return {
          context: refreshed.context,
          partitions: [...partitions].map(([partition, hits]) => ({ partition, hits })),
        };
      }),
    readUnscored: (query, context, request) =>
      run(query, async () => {
        const { native, observed } = await current(query, context);
        predicateReady(query);
        const page = await readRealmRatingCanonical(
          {
            native,
            observed,
            query,
            context,
            prefix: deps.prefix,
            budget: work(query, context, 'unscored', request.size),
            disclose: (hits) =>
              discloseRealmRatingWindow({
                pool: deps.pool,
                search: requestSearch(deps.search, query),
                source: deps.source,
                prefix: deps.prefix,
                query,
                context,
                observed,
                hits,
              }),
          },
          request,
        );
        const refreshed = await current(query, context);
        return { context: refreshed.context, ...page };
      }),
  };
}

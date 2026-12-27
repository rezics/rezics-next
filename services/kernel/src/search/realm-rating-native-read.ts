import { relationFacetProperty } from '@rezics/filter';
import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type {
  CatalogueObservation,
  LocalRankPage,
  RealmRankOrderObservation,
  RealmRankOrderSource,
  RealmRankScoredCanonicalKey,
} from '../rating/realm-rank.ts';
import { accessCheck } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { checkHits, type FactClause } from './disclosure/check.ts';
import { createCurrentTextMatcher } from './disclosure/current-text.ts';
import { analyzeInstalledMany } from './engine-analysis.ts';
import { compileFilter } from './filter.ts';
import { subjectIndexName } from './indices.ts';
import { activeRelease, boundedActiveRelease } from './native-bindings.ts';
import type { OpenSearch } from './opensearch.ts';
import {
  normalizeRealmRatingHit,
  type RealmCanonicalRequest,
  type RealmCanonicalTail,
  type RealmRatingContext,
  type RealmRatingHit,
  type RealmRatingQuery,
} from './realm-rating-order.ts';
import { validateRequestSourceSnapshot } from './request-source-snapshot.ts';
import { subjectPartition, type IndexedSubject, type SubjectSource } from './source.ts';
import type { SearchFrontier } from './useful-page.ts';

const notReady = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
const restart = () => new ProblemError('search_restart_required');
const BATCH_SIZE = 16;
type NameKey = { name: string | null; id: string };
type NativePage = Awaited<ReturnType<RealmRankOrderSource['readCanonicalPartition']>>;
type ScoredPage = Awaited<ReturnType<RealmRankOrderSource['readScoredCanonicalPartition']>>;

/** Each release observation closes its local snapshot before any native owner work. */
export function readRealmRatingRelease(pool: Pool, deadline: number): ReturnType<typeof activeRelease> {
  return boundedActiveRelease(pool, deadline, () => new ProblemError('deadline_exceeded'));
}

function compareNames(left: NameKey, right: NameKey): number {
  if (left.name !== right.name) {
    if (left.name === null) return 1;
    if (right.name === null) return -1;
    return Buffer.compare(Buffer.from(left.name), Buffer.from(right.name));
  }
  return Buffer.compare(Buffer.from(left.id), Buffer.from(right.id));
}

function compareScored(left: RealmRankScoredCanonicalKey, right: RealmRankScoredCanonicalKey): number {
  return (
    Number(right.score) - Number(left.score) ||
    compareNames({ name: left.name, id: left.subjectId }, { name: right.name, id: right.subjectId })
  );
}

function scoredHit(
  candidate: ScoredPage['candidates'][number],
  page: ScoredPage,
  context: RealmRatingContext,
  index: string,
): RealmRatingHit {
  const { key } = candidate;
  if (
    !key ||
    typeof key.score !== 'string' ||
    !/^(?:[0-9](?:\.[0-9]{1,4})?|10(?:\.0{1,4})?)$/.test(key.score) ||
    Number(key.score) !== candidate.score ||
    key.name !== candidate.name ||
    key.subjectId !== candidate.subjectId ||
    subjectPartition(candidate.subjectId) !== page.partition ||
    !Number.isSafeInteger(candidate.securityRevision) ||
    candidate.securityRevision < 0 ||
    candidate.updating !== false
  )
    throw notReady();
  const hit: RealmRatingHit = {
    id: candidate.subjectId,
    index,
    partition: page.partition,
    securityRevision: candidate.securityRevision,
    matched: [],
    sort: [candidate.score, candidate.name, candidate.subjectId],
    ratingPhase: 'scored',
    position: page.position,
    threshold: 5,
    figure: {
      subjectId: candidate.subjectId,
      questionId: context.questionId,
      populationId: context.populationId,
      count: candidate.count,
      mean: candidate.mean,
      score: candidate.score,
      priorEpoch: candidate.priorEpoch,
      revision: candidate.revision,
      asOf: candidate.asOf,
    },
  };
  normalizeRealmRatingHit(hit, context);
  return hit;
}

type LocalPoint = Awaited<ReturnType<RealmRankOrderSource['catalogue']['read']>>['points'][number];

function localHit(
  point: LocalPoint,
  context: RealmRatingContext,
  index: string,
  phase: 'scored' | 'unscored',
): RealmRatingHit {
  if (
    point.updating ||
    (phase === 'scored') !== point.scored ||
    !Number.isSafeInteger(point.securityRevision) ||
    point.securityRevision < 0
  )
    throw notReady();
  const hit: RealmRatingHit = {
    id: point.subjectId,
    index,
    partition: point.partition,
    securityRevision: point.securityRevision,
    matched: [],
    sort: point.scored ? [point.figure!.score!, point.name, point.subjectId] : [point.name, point.subjectId],
    ratingPhase: phase,
    position: point.position,
    threshold: 5,
    figure:
      point.figure === null
        ? null
        : { ...point.figure, questionId: context.questionId, populationId: context.populationId },
  };
  normalizeRealmRatingHit(hit, context);
  return hit;
}

/**
 * Seek the complete local index, or retain one routed head per home through refills. The global
 * continuation is a comparison key, independent of the home being sought.
 * Every occupied canonical or scored home must prove its current coverage,
 * including empty reads. Only an empty native seek retires a frontier.
 */
export function createRealmRatingScoredReader(input: {
  native: Pick<RealmRankOrderSource, 'readScoredCanonicalHeads' | 'readScoredCanonicalPartition'> &
    Partial<Pick<RealmRankOrderSource, 'catalogue'>>;
  observed: CatalogueObservation | LocalRankPage;
  query: RealmRatingQuery;
  context: RealmRatingContext;
  after: RealmRankScoredCanonicalKey | null;
  size: number;
  prefix: string;
  reserve: (rows: number) => void;
}): (size: number) => Promise<RealmRatingHit[]> {
  const { native, observed, query, context } = input;
  if ('read' in observed || observed.placement) {
    const catalogue = native.catalogue;
    if (!catalogue) throw notReady();
    let after = input.after && { id: input.after.subjectId, name: input.after.name, score: input.after.score };
    const index = subjectIndexName(input.prefix, context.searchGeneration);
    return async (size) => {
      if (!Number.isInteger(size) || size < 1 || size > input.size) throw notReady();
      const request = { phase: 'scored', after, limit: size } as const;
      const { points } =
        'read' in observed
          ? await observed.read(request, input.reserve)
          : await catalogue.read(query.authority!.actor, request, observed, {
              deadline: query.deadline,
              reserve: input.reserve,
            });
      const last = points.at(-1);
      if (last) after = { id: last.subjectId, name: last.name, score: String(last.figure!.score) };
      return points.map((point) => localHit(point, context, index, 'scored'));
    };
  }
  const publications = new Map(observed.scoredHomes.map((home) => [home.partition, home]));
  const canonical = new Map(observed.canonicalPopulation.homes.map((home) => [home.partition, home]));
  const partitions = new Set([...canonical.keys(), ...publications.keys()]);
  if (
    publications.size !== observed.scoredHomes.length ||
    canonical.size !== observed.canonicalPopulation.homes.length ||
    partitions.size > 4096 ||
    !Number.isInteger(input.size) ||
    input.size < 1 ||
    input.size > 200
  )
    throw notReady();
  // One head per home preserves the existing inclusive seek/row allowance.
  const limit = 1;
  const index = subjectIndexName(input.prefix, context.searchGeneration);
  type Frontier = {
    partition: number;
    after: RealmRankScoredCanonicalKey | null;
    rows: { key: RealmRankScoredCanonicalKey; hit: RealmRatingHit }[];
    offset: number;
    exhausted: boolean;
  };
  const after = input.after === null ? null : { ...input.after };
  const frontiers: Frontier[] = [...partitions].map((partition) => {
    if (!Number.isInteger(partition) || partition < 0 || partition > 4095) throw notReady();
    return { partition, after, rows: [], offset: 0, exhausted: false };
  });
  const install = (frontier: Frontier, page: ScoredPage) => {
    if (!page || typeof page.position !== 'bigint' || page.position < 0n) throw notReady();
    const publication = publications.get(frontier.partition);
    const home = canonical.get(frontier.partition);
    if (
      page.partition !== frontier.partition ||
      page.generation !== (publication?.generation ?? '0') ||
      [publication, home].some(
        (expected) => expected && (page.epoch !== expected.epoch || page.position.toString() !== expected.position),
      )
    )
      throw restart();
    if (
      !Array.isArray(page.candidates) ||
      page.candidates.length > limit ||
      (page.candidates.length > 0 && (!publication || !home))
    )
      throw notReady();
    let previous = frontier.after;
    frontier.rows = page.candidates.map((candidate) => {
      const hit = scoredHit(candidate, page, context, index);
      // Preserve native decimal strings (including trailing zeros), names and IDs.
      // Neither displayed scores nor another partition's ID replace these keys.
      const key = { ...candidate.key };
      if (previous && compareScored(previous, key) >= 0) throw notReady();
      previous = key;
      return { key, hit };
    });
    frontier.after = previous;
    frontier.offset = 0;
    frontier.exhausted = page.candidates.length === 0;
  };
  const fill = async (frontier: Frontier) => {
    input.reserve(limit);
    const page = await native.readScoredCanonicalPartition(
      query.authority!.actor,
      {
        realmId: query.populationId,
        questionId: context.questionId,
        partition: frontier.partition,
        after: frontier.after,
        limit,
      },
      observed,
      { deadline: query.deadline },
    );
    install(frontier, page);
  };
  let opened = false;
  return async (size) => {
    if (!Number.isInteger(size) || size < 1 || size > input.size) throw notReady();
    if (!opened) {
      // Charge every home, including empty and retained-only seeks, before any native work.
      for (let i = 0; i < frontiers.length; i++) input.reserve(limit);
      const pages = await native.readScoredCanonicalHeads(
        query.authority!.actor,
        { realmId: query.populationId, questionId: context.questionId, after },
        observed,
        { deadline: query.deadline },
      );
      if (!Array.isArray(pages) || pages.length !== frontiers.length) throw notReady();
      frontiers.forEach((frontier, i) => install(frontier, pages[i]!));
      opened = true;
    }
    const hits: RealmRatingHit[] = [];
    while (hits.length < size) {
      let selected: Frontier | undefined;
      for (const frontier of frontiers) {
        if (frontier.exhausted) continue;
        if (frontier.offset === frontier.rows.length) await fill(frontier);
        if (frontier.exhausted) continue;
        const row = frontier.rows[frontier.offset]!;
        const current = selected?.rows[selected.offset];
        if (!current || compareScored(row.key, current.key) < 0) selected = frontier;
      }
      if (!selected) break;
      hits.push(selected.rows[selected.offset++]!.hit);
    }
    return hits;
  };
}

function realmRatingNameAfter(request: SearchFrontier & { size: number }): NameKey | null {
  if (!Number.isInteger(request.size) || request.size < 1 || request.size > 200) throw notReady();
  if (request.ratingPhase !== undefined && request.ratingPhase !== 'unscored') throw notReady();
  if (request.after === undefined) return null;
  const [name, id] = request.after;
  if (
    request.ratingPhase !== 'unscored' ||
    request.after.length !== 2 ||
    !(name === null || (typeof name === 'string' && name.length <= 512 && name.isWellFormed())) ||
    typeof id !== 'string' ||
    routeOf(id) === null
  )
    throw notReady();
  return { name, id };
}

function canonicalHit(
  candidate: NativePage['candidates'][number],
  page: NativePage,
  context: RealmRatingContext,
  index: string,
): RealmRatingHit {
  const { proof } = candidate;
  if (
    subjectPartition(candidate.id) !== page.partition ||
    !Number.isSafeInteger(candidate.securityRevision) ||
    candidate.securityRevision < 0 ||
    !proof ||
    proof.subjectId !== candidate.id ||
    proof.scored !== false ||
    proof.updating !== false ||
    (proof.figure !== null && proof.figure.score !== null)
  )
    throw notReady();
  const figure =
    proof.figure === null
      ? null
      : {
          ...proof.figure,
          questionId: context.questionId,
          populationId: context.populationId,
        };
  // Score zero is scored; an absent/below-threshold figure is never fabricated.
  const hit: RealmRatingHit = {
    id: candidate.id,
    index,
    partition: page.partition,
    securityRevision: candidate.securityRevision,
    matched: [],
    sort: [candidate.name, candidate.id],
    ratingPhase: 'unscored',
    position: page.position,
    threshold: 5,
    figure,
  };
  normalizeRealmRatingHit(hit, context);
  return hit;
}

type CanonicalReader = {
  native: RealmRankOrderSource;
  observed: CatalogueObservation | LocalRankPage;
  query: RealmRatingQuery;
  context: RealmRatingContext;
  prefix: string;
  budget: {
    reserve(rows: number): void;
    window(size: number): number;
    consume(rows: number): void;
    canProbe(homes: number): boolean;
  };
  disclose: (hits: RealmRatingHit[]) => Promise<RealmRatingHit[]>;
};

/**
 * On the routed path merge occupied homes, retaining at most 16 rows per home plus the
 * requested raw window. Initial seeks cost P*min(16,B) rows; each refill follows
 * a consumed buffer, never rescans a prefix. At most P+B seeks and 16P+16B
 * reserved rows per call, with P <= 4096 and B <= 200. Native reobservations add
 * O(P*(P+B)) frontier metadata work; the original deadline bounds that work too.
 * No short page proves EOF: only an empty native seek retires a home.
 */
async function canonicalWindow(input: CanonicalReader, request: RealmCanonicalRequest) {
  const { native, observed, query, context } = input;
  const after = realmRatingNameAfter(request);
  const limit = Math.min(BATCH_SIZE, request.size);
  const index = subjectIndexName(input.prefix, context.searchGeneration);
  if ('read' in observed || observed.placement) {
    // A sparse name probe can inspect up to B already scored rows. Keep the
    // whole requested survivor allowance available before attempting it.
    const size = request.size;
    const probe = !request.exhaustionOnly && input.budget.window(2 * size) === 2 * size;
    const window = { phase: 'unscored', after, limit: size, probe } as const;
    const raw =
      'read' in observed
        ? await observed.read(window, input.budget.reserve)
        : await native.catalogue.read(query.authority!.actor, window, observed, {
            deadline: query.deadline,
            reserve: input.budget.reserve,
          });
    input.budget.consume(raw.skipped);
    return { hits: raw.points.map((p) => localHit(p, context, index, 'unscored')), exhausted: raw.exhausted };
  }
  type Frontier = {
    home: RealmRankOrderObservation['canonicalPopulation']['homes'][number];
    after: NameKey | null;
    hits: RealmRatingHit[];
    offset: number;
    exhausted: boolean;
  };
  const frontiers: Frontier[] = [];
  const fill = async (frontier: Frontier) => {
    input.budget.reserve(limit);
    // The inactive prior has no scored prefix. Its raw canonical read still
    // requires a complete figure proof, including on an empty continuation.
    const read = context.priorActive ? native.readUnscoredCanonicalPartition : native.readCanonicalPartition;
    const page = await read(
      query.authority!.actor,
      {
        realmId: query.populationId,
        questionId: context.questionId,
        partition: frontier.home.partition,
        after: frontier.after,
        limit,
      },
      observed,
      { deadline: query.deadline },
    );
    if (
      page.partition !== frontier.home.partition ||
      page.epoch !== frontier.home.epoch ||
      page.position.toString() !== frontier.home.position
    )
      throw restart();
    if (!Array.isArray(page.candidates) || page.candidates.length > limit) throw notReady();
    let previous = frontier.after;
    frontier.hits = page.candidates.map((candidate) => {
      if (previous && compareNames(previous, candidate) >= 0) throw notReady();
      previous = { name: candidate.name, id: candidate.id };
      return canonicalHit(candidate, page, context, index);
    });
    frontier.after = previous;
    frontier.offset = 0;
    frontier.exhausted = page.candidates.length === 0;
  };
  for (const home of observed.canonicalPopulation.homes) {
    const frontier: Frontier = { home, after, hits: [], offset: 0, exhausted: false };
    await fill(frontier);
    frontiers.push(frontier);
  }
  const hits: RealmRatingHit[] = [];
  while (hits.length < request.size) {
    let selected: Frontier | undefined;
    for (const frontier of frontiers) {
      if (frontier.exhausted) continue;
      const hit = frontier.hits[frontier.offset]!;
      const current = selected?.hits[selected.offset];
      if (
        !current ||
        compareNames(
          { name: hit.sort[0] as string | null, id: hit.id },
          { name: current.sort[0] as string | null, id: current.id },
        ) < 0
      )
        selected = frontier;
    }
    if (!selected) return { hits, exhausted: true };
    hits.push(selected.hits[selected.offset++]!);
    if (hits.length < request.size && selected.offset === selected.hits.length) await fill(selected);
  }
  return { hits, exhausted: false };
}

/** Only contiguous disclosure can close a filled page. An exhaustion probe
 * stops before the first unscored head, even when that row might be denied. */
export async function readRealmRatingCanonical(
  input: CanonicalReader,
  request: RealmCanonicalRequest,
): Promise<{ hits: RealmRatingHit[]; tail: RealmCanonicalTail }> {
  const { budget } = input;
  const hits: RealmRatingHit[] = [];
  let frontier: SearchFrontier = request;
  let contiguous = true;
  if (request.exhaustionOnly) {
    if (request.size !== 1 || !input.context.priorActive) throw notReady();
    const population = input.observed.canonicalPopulation;
    if (!budget.canProbe('count' in population ? population.count : population.homes.length))
      return { hits, tail: 'blocked' };
  }
  while (hits.length < request.size) {
    const raw = await canonicalWindow(input, { ...frontier, size: budget.window(request.size - hits.length) });
    budget.consume(raw.hits.length);
    if (request.exhaustionOnly && raw.hits.length) return { hits, tail: 'blocked' };
    if (raw.hits.length) {
      const disclosed = await input.disclose(raw.hits);
      if (disclosed.length !== raw.hits.length) contiguous = false;
      hits.push(...disclosed);
      frontier = { ratingPhase: 'unscored', after: raw.hits.at(-1)!.sort };
    }
    if (raw.exhausted) return { hits, tail: contiguous ? 'exhausted' : 'blocked' };
  }
  return { hits, tail: contiguous ? 'open' : 'blocked' };
}

/**
 * Evaluate the complete current predicate on raw keys, without using indexed
 * absence, a PIT hit subset, or a fetched scored prefix as membership evidence.
 * The caller charges every raw row and refills rejected windows before returning
 * a complete seek. The two native phases are disjoint.
 * Source must be the configured, fenced Subject source used by the outer reader.
 */
export async function discloseRealmRatingWindow(input: {
  pool: Pool;
  search: OpenSearch;
  source: SubjectSource | undefined;
  prefix: string;
  query: RealmRatingQuery;
  context: RealmRatingContext;
  observed: CatalogueObservation | LocalRankPage;
  hits: RealmRatingHit[];
}): Promise<RealmRatingHit[]> {
  const { pool, query, context, observed, hits } = input;
  if ((query.text !== undefined || query.filter !== undefined) && !input.source) throw notReady();
  const authority = query.authority!;
  const allowed = async (hit: RealmRatingHit) => {
    const resource = { route: routeOf(hit.id)!, id: hit.id };
    const check = await accessCheck(
      authority.access,
      authority.actor,
      'subject:read',
      { ...resource, eligibility: subjectReadEligibility(resource) },
      { pool, deadline: query.deadline },
    );
    return withBoundedReadOnlyTransaction(pool, query.deadline, (client) => check(client), {
      deadlineError: () => new ProblemError('deadline_exceeded'),
      isUncertainSettledQueryError: () => true,
    });
  };
  const candidates: RealmRatingHit[] = [];
  for (const hit of hits) if (await allowed(hit)) candidates.push(hit);
  let accepted = new Set(candidates);
  if (input.source) {
    const nativeSource = input.source;
    const positions = new Map<number, string>();
    if ('read' in observed) {
      for (const hit of hits) {
        const position = hit.position.toString();
        if (positions.has(hit.partition) && positions.get(hit.partition) !== position) throw restart();
        positions.set(hit.partition, position);
      }
    } else {
      for (const home of observed.canonicalPopulation.homes) positions.set(home.partition, home.position);
    }
    const source: SubjectSource = {
      ...nativeSource,
      async read(partition, ids) {
        const snapshot = await nativeSource.read(partition, ids);
        validateRequestSourceSnapshot(snapshot, partition, ids);
        if (snapshot.position.toString() !== positions.get(partition)) throw restart();
        return snapshot;
      },
      count: nativeSource.count.bind(nativeSource),
      ...(nativeSource.matchRelationFacets
        ? { matchRelationFacets: nativeSource.matchRelationFacets.bind(nativeSource) }
        : {}),
      ...(nativeSource.prepareRelationFacets
        ? { prepareRelationFacets: nativeSource.prepareRelationFacets.bind(nativeSource) }
        : {}),
    };
    const compiled = query.filter ? compileFilter(query.filter, { prefix: 'f', relationOverflow: true }) : undefined;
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
    const text = createCurrentTextMatcher((analyzer, texts) =>
      analyzeInstalledMany(input.search, subjectIndexName(input.prefix, context.searchGeneration), {
        analyzer,
        text: texts,
      }),
    );
    // Carry the original deadline through the configured source and retained
    // relation work. Do not hold a local transaction around these owners.
    const checked = await withRequestDeadline(query.deadline, () =>
      checkHits(source, candidates, clauses, {
        ...(query.filter ? { filter: query.filter, relationProperties } : {}),
        ...(query.text ? { currentText: (subject: IndexedSubject) => text.matchesText(subject, query.text!) } : {}),
        includeOutcomes: true,
        ...(query.release
          ? {
              observeRelationRelease: async () => {
                const release = await readRealmRatingRelease(pool, query.deadline);
                if (!release) throw notReady();
                if (release.digest !== context.meaningDigest) throw restart();
                return release;
              },
            }
          : {}),
      }),
    );
    if (!checked.outcomes || checked.outcomes.length !== candidates.length || checked.outcomes.includes('not_proven'))
      throw notReady();
    accepted = new Set(checked.passed.map(({ hit }) => hit));
  }
  const result: RealmRatingHit[] = [];
  for (const hit of hits) {
    if (accepted.has(hit) && (await allowed(hit))) result.push(hit);
  }
  return result;
}

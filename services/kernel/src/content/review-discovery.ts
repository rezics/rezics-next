import type { Pool, PoolClient } from 'pg';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { memoizedValue } from '../memoized.ts';
import { CommandUnavailableError } from '../command/command.ts';
import { readPartition } from '../partition/partition.ts';
import { deadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accessCheck } from './access-port.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import { subjectReadEligibility } from '../semantic/eligibility.ts';
import { SubjectRedirectError } from '../semantic/merges.ts';
import { readSubjectReference } from '../semantic/references.ts';
import { postContextPresentation } from './author-item-context.ts';
import { feedExcerpt } from './feed-summary.ts';
import { ContentNotFoundError, readSubjectThread, type ContentReadDependencies, type ThreadView } from './reads.ts';
import type { ReadContext } from './model.ts';
import {
  createReviewCensus,
  sameReviewCensusCut,
  REVIEW_CENSUS_PAGE_SIZE,
  type ReviewCensusCoverage,
  type ReviewCensusCut,
  type ReviewCensusEpisode,
  type ReviewCensusStep,
} from './review-census.ts';

export const REVIEW_DISCOVERY_READ_LIMIT = 100;
export const REVIEW_DISCOVERY_PAGE_LIMIT = 25;
export const REVIEW_DISCOVERY_CANDIDATE_FACTOR = 4;
export const REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES = REVIEW_DISCOVERY_PAGE_LIMIT * REVIEW_DISCOVERY_CANDIDATE_FACTOR;
export const REVIEW_DISCOVERY_MAX_DEPENDENCIES = 512;
export const REVIEW_DISCOVERY_MAX_CUT_HOMES = 256;
export const REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT = 100;
const pendingInvalidation = 'EXISTS (SELECT 1 FROM content.review_discovery_work WHERE complete=false)';

/** Candidate fields only. Author presentation is read from Accounts during final hydration. */
export type IndexedReview = Readonly<{
  id: string;
  subjectId: string;
  title: string | null;
  excerpt?: string;
  revisionId: string;
  /** Opaque per-review currentness proof. It is not disclosure authority or a content identity. */
  sourceVersion: string;
}>;

/** Current Content-owned fields for a Search hit; the author ID is an Accounts lookup key, not display text. */
export type ReviewDiscoverySummary = Readonly<{
  id: string;
  subjectId: string;
  authorId: string;
  title: string | null;
  excerpt?: string;
  /** Opaque per-review currentness proof. It is not disclosure authority or a content identity. */
  sourceVersion: string;
}>;

export type ReviewDiscoverySnapshot = Readonly<{
  partition: number;
  /** Exact core.partition.position from the same repeatable-read snapshot as these rows. */
  position: bigint;
  reviews: readonly IndexedReview[];
}>;

export type ReviewDiscoveryHydration = Readonly<{
  partition: number;
  position: bigint;
  reviews: readonly (ReviewDiscoverySummary & { revisionId: string })[];
}>;

/** Internal ordering keys only. Keep PostgreSQL microseconds across ties and continuations. */
export type RecentReviewKey = Readonly<{ publishedAt: string; threadId: string }>;
export type RecentReviewCandidate = RecentReviewKey & Readonly<{ workId: string }>;
export type RecentReview = RecentReviewCandidate & Readonly<{ authorId: string; excerpt: string }>;
export type RecentReviewSource = Readonly<{
  recentCandidates(after: RecentReviewKey | null, limit: number): Promise<readonly RecentReviewCandidate[]>;
  hydrateRecent(candidates: readonly RecentReviewCandidate[]): Promise<readonly RecentReview[]>;
}>;

export type ReviewDiscoveryPageKey = Readonly<{ route: number; id: string }>;
export type ReviewDiscoveryPage = ReviewDiscoverySnapshot & Readonly<{ next: ReviewDiscoveryPageKey | null }>;
export type ReviewDiscoveryIncompletePage = Readonly<{
  partition: number;
  position: bigint;
  incomplete: 'cut-required' | 'cut-changed';
}>;
export type ReviewDiscoveryHomeObservation = Readonly<{
  partition: number;
  epoch: number;
  position: string;
  /** Native projection equality, independent of domain publication positions. */
  projection?: string;
}>;
export type ReviewDiscoveryContinuation = ReviewDiscoveryPageKey & Readonly<{ token: string }>;
export type ReviewDiscoveryPopulationPage =
  | (ReviewDiscoverySnapshot & Readonly<{ state: 'ready'; next: ReviewDiscoveryContinuation | null }>)
  | Readonly<{
      state: 'preparing' | 'changed' | 'unavailable';
      partition: number;
      position: bigint | null;
      reviews: readonly [];
      next: null;
      missing: string;
    }>;
export type ReviewDiscoveryCount =
  | Readonly<{ partition: number; position: bigint; unavailable: true }>
  | Readonly<{
      partition: number;
      position: bigint;
      total: number;
      coverage: 'complete';
      generation: string;
    }>;

export type ReviewDiscoverySource = Readonly<{
  read(partition: number, ids: readonly string[]): Promise<ReviewDiscoverySnapshot>;
  /** Exact current positions for requests with no Review identities. */
  readEmptyPositions?(
    partitions: readonly number[],
    options?: Readonly<{ omitChanged?: boolean }>,
  ): Promise<ReadonlyMap<number, bigint>>;
  /** Coherent terminal first pages for homes with no raw Review candidates. */
  readEmptyFirstPages?(partitions: readonly number[]): Promise<ReadonlyMap<number, bigint>>;
  hydrate(partition: number, ids: readonly string[]): Promise<ReviewDiscoveryHydration>;
  count(partition: number): Promise<ReviewDiscoveryCount>;
  page(
    partition: number,
    after: ReviewDiscoveryPageKey | null,
    limit: number,
    cut?: bigint,
  ): Promise<ReviewDiscoveryPage | ReviewDiscoveryIncompletePage>;
  /** Scheduling hint from Content's lifecycle fence. A false observation grants no coverage. */
  populationInvalidationPending?(): Promise<boolean>;
  /** Status for admission only. The observation carries no page or coverage witness. */
  populationReadiness?(partition: number): Promise<'ready' | 'preparing' | 'unavailable'>;
  /** Coherent native population pages; legacy `page` keys cannot carry this coverage proof. */
  pageWithCut?(
    partition: number,
    after: ReviewDiscoveryPageKey | ReviewDiscoveryContinuation | null,
    limit: number,
  ): Promise<ReviewDiscoveryPopulationPage>;
}>;

/** Additional native maintenance ports. Search's legacy Count remains compatible;
 * candidate installation does not grant it anonymous eligibility coverage. */
export type NativeReviewDiscoverySource = ReviewDiscoverySource &
  Readonly<{
    populationInvalidationPending: NonNullable<ReviewDiscoverySource['populationInvalidationPending']>;
    populationReadiness: NonNullable<ReviewDiscoverySource['populationReadiness']>;
    pageWithCut: NonNullable<ReviewDiscoverySource['pageWithCut']>;
    readEmptyPositions: NonNullable<ReviewDiscoverySource['readEmptyPositions']>;
    maintainCensus(partition: number): Promise<ReviewCensusStep>;
    censusCoverage(partition: number): Promise<ReviewCensusCoverage>;
  }>;

export const REVIEW_DISCOVERY_BOUNDS = Object.freeze({
  readIds: REVIEW_DISCOVERY_READ_LIMIT,
  pageLimit: REVIEW_DISCOVERY_PAGE_LIMIT,
  candidatesPerResult: REVIEW_DISCOVERY_CANDIDATE_FACTOR,
  maxPageCandidates: REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES,
  currentOwnerReadsPerCandidate: 2,
  currentOwnerReadsPerOperation: REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES * 2,
  dependencyRowsPerOperation: REVIEW_DISCOVERY_MAX_DEPENDENCIES,
  continuationHomes: REVIEW_DISCOVERY_MAX_CUT_HOMES,
  countCandidateReads: 0,
});

type Candidate = Readonly<{
  route: number;
  id: string;
  authorId: string | null;
  boardId: string | null;
  subjectId: string | null;
  realmId: string | null;
  title: string | null;
  securityRevision: string;
  postSecurityRevision: string | null;
  firstPostId: string | null;
  revisionId: string | null;
  lifecycleVersion: string;
  lifecycleState: string;
}>;

type CandidateRow = {
  route: number;
  id: string;
  authorId: string | null;
  boardId: string | null;
  subjectId: string | null;
  realmId: string | null;
  title: string | null;
  securityRevision: string;
  postSecurityRevision: string | null;
  firstPostId: string | null;
  revisionId: string | null;
  lifecycleVersion: string;
  lifecycleState: string;
};

type HydratedReview = Omit<ReviewDiscoverySummary, 'sourceVersion'> & Readonly<{ revisionId: string }>;
type VersionedReview = ReviewDiscoverySummary & Readonly<{ revisionId: string }>;

function candidateColumns() {
  return memoizedValue(
    candidateColumns,
    () => `
  t.route, t.thread_id::text AS id, t.author_account_id::text AS "authorId",
  t.board_id::text AS "boardId", t.review_subject_id::text AS "subjectId",
  NULLIF(t.publication_place_id, '${GLOBAL_CONTEXT}'::uuid)::text AS "realmId", t.title,
  t.security_revision::text AS "securityRevision",
  t.first_post_id::text AS "firstPostId", p.head_revision_id::text AS "revisionId",
  p.security_revision::text AS "postSecurityRevision",
  COALESCE(lifecycle.position, 0)::text AS "lifecycleVersion",
  jsonb_build_array(t.review_live,t.availability,t.visibility,t.publication_place_id,
    p.availability,p.visibility,p.deleted_at)::text AS "lifecycleState"`,
  );
}

const lifecycleJoin = `
  LEFT JOIN LATERAL (
    SELECT change.position FROM content.review_discovery_change AS change
    WHERE change.route=t.route AND change.thread_id=t.thread_id
    ORDER BY change.position DESC LIMIT 1
  ) AS lifecycle ON true`;

const eligibleReviewJoins = `
  FROM content.thread t
  JOIN content.post p
    ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
  ${lifecycleJoin}
  WHERE t.kind = 'review' AND t.review_live AND t.availability = 'available'
    AND t.visibility = 'published'
    AND p.availability = 'available' AND p.visibility = 'published'
    AND p.deleted_at IS NULL AND p.head_revision_id IS NOT NULL`;

function assertPartition(value: number): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xfff)
    throw new RangeError('Review discovery partition must be from 0 to 4095');
}

function checkedContext(makeContext: () => ReadContext): ReadContext {
  const context = makeContext();
  if (context.actor.kind !== 'anonymous') throw new TypeError('Review discovery requires anonymous eligibility');
  if (!Number.isFinite(context.deadline) || context.deadline <= Date.now())
    throw new RangeError('Review discovery requires a live read deadline');
  return context;
}

function checkedKeys(partition: number, ids: readonly string[]): string[] {
  assertPartition(partition);
  if (!Array.isArray(ids) || ids.length > REVIEW_DISCOVERY_READ_LIMIT)
    throw new RangeError(`At most ${REVIEW_DISCOVERY_READ_LIMIT} review identities`);
  const keys = [...new Set(ids)];
  for (const id of keys) {
    const route = routeOf(id);
    if (route === null || partitionOf(route) !== partition)
      throw new TypeError('Review discovery identity must route to its partition');
  }
  return keys;
}

function checkedFrontier(partition: number, after: ReviewDiscoveryPageKey | null): ReviewDiscoveryPageKey | null {
  assertPartition(partition);
  if (after === null) return null;
  const route = routeOf(after.id);
  if (route === null || route !== after.route || partitionOf(route) !== partition)
    throw new TypeError('Review discovery frontier must carry its full native route');
  return { route, id: after.id };
}

async function position(client: PoolClient, partition: number): Promise<bigint> {
  const current = await readPartition(client, partition);
  if (!current) throw new CommandUnavailableError('fenced', partition);
  if (current.writeState === 'moved')
    throw new CommandUnavailableError('moved', partition, current.movedTo ?? undefined);
  if (current.writeState !== 'active') throw new CommandUnavailableError('fenced', partition);
  return current.position;
}

function candidate(row: CandidateRow): Candidate {
  if (
    !Number.isInteger(row.route) ||
    routeOf(row.id) !== row.route ||
    !row.id ||
    !/^[1-9][0-9]*$/.test(row.securityRevision)
  )
    throw new TypeError('Invalid native review discovery candidate');
  if (!/^(0|[1-9][0-9]*)$/.test(row.lifecycleVersion))
    throw new TypeError('Invalid native review discovery lifecycle version');
  if (row.postSecurityRevision !== null && !/^[1-9][0-9]*$/.test(row.postSecurityRevision))
    throw new TypeError('Invalid native review discovery opening post revision');
  return row;
}

async function byIds(client: PoolClient, partition: number, ids: readonly string[]): Promise<Candidate[]> {
  if (ids.length === 0) return [];
  const rows = await client.query<CandidateRow>(
    `SELECT ${candidateColumns()} ${eligibleReviewJoins}
     AND t.route >= $1 AND t.route < $2 AND t.thread_id = ANY($3::uuid[])
     ORDER BY t.route, t.thread_id`,
    [partition * 16, (partition + 1) * 16, ids],
  );
  return rows.rows.map(candidate);
}

async function pageCandidates(
  client: PoolClient,
  partition: number,
  after: ReviewDiscoveryPageKey | null,
  limit: number,
): Promise<Candidate[]> {
  const routeFloor = partition * 16;
  const rows = await client.query<CandidateRow>(
    `SELECT ${candidateColumns()} ${eligibleReviewJoins}
     AND (t.route, t.thread_id) > ($3::integer, $4::uuid)
     AND t.route >= $1 AND t.route < $2
     ORDER BY t.route, t.thread_id LIMIT $5`,
    [
      routeFloor,
      routeFloor + 16,
      after?.route ?? routeFloor - 1,
      after?.id ?? '00000000-0000-0000-0000-000000000000',
      limit,
    ],
  );
  return rows.rows.map(candidate);
}

const populationJoins = `
     FROM content.thread t
     LEFT JOIN content.post p
       ON p.route = t.route AND p.thread_id = t.thread_id AND p.post_id = t.first_post_id
     ${lifecycleJoin}
     WHERE t.kind = 'review'`;

/** Reobserve the source rows as well as their clocks. Projection installation and
 * repair can change native lifecycle fields without allocating a publication. */
async function populationByIds(
  client: Pick<PoolClient, 'query'>,
  partition: number,
  ids: readonly string[],
): Promise<Candidate[]> {
  if (ids.length === 0) return [];
  const current = await client.query<CandidateRow>(
    `SELECT ${candidateColumns()} ${populationJoins}
     AND t.route >= $1 AND t.route < $2 AND t.thread_id=ANY($3::uuid[])
     ORDER BY t.route,t.thread_id`,
    [partition * 16, (partition + 1) * 16, ids],
  );
  return current.rows.map(candidate);
}

async function currentCandidatesMatch(
  client: Pick<PoolClient, 'query'>,
  partition: number,
  observed: readonly Candidate[],
): Promise<boolean> {
  const current = await populationByIds(
    client,
    partition,
    observed.map((item) => item.id),
  );
  const byId = new Map(current.map((row) => [row.id, row]));
  return observed.every((item) => JSON.stringify(item) === JSON.stringify(byId.get(item.id)));
}

// The cursor advances over raw Review keys, including withheld rows. Establish
// that bound before observing the optional post and lifecycle heads. A join
// below LIMIT can otherwise read an unrelated Post prefix in a merge.
const populationPrefix = `SELECT t.route, t.thread_id, t.author_account_id, t.board_id,
       t.review_subject_id, t.publication_place_id, t.title, t.security_revision,
       t.first_post_id, t.review_live, t.availability, t.visibility
     FROM content.thread t
     WHERE t.kind = 'review'
       AND t.route >= $1 AND t.route < $2
       AND (t.route, t.thread_id) > ($3::integer, $4::uuid)
     ORDER BY t.route, t.thread_id LIMIT $5`;

function populationCandidatePage() {
  return memoizedValue(
    populationCandidatePage,
    () => `WITH review_prefix AS MATERIALIZED (${populationPrefix})
     SELECT ${candidateColumns()}
     FROM review_prefix t
     LEFT JOIN LATERAL (
       SELECT head_revision_id,security_revision,availability,visibility,deleted_at FROM content.post
       WHERE route=t.route AND thread_id=t.thread_id AND post_id=t.first_post_id
       LIMIT 1
     ) p ON true
     ${lifecycleJoin}
     ORDER BY t.route,t.thread_id`,
  );
}

function populationPageParameters(partition: number, after: ReviewDiscoveryPageKey | null, limit: number) {
  const routeFloor = partition * 16;
  return [
    routeFloor,
    routeFloor + 16,
    after?.route ?? routeFloor - 1,
    after?.id ?? '00000000-0000-0000-0000-000000000000',
    limit,
  ];
}

async function populationCandidates(
  client: PoolClient,
  partition: number,
  after: ReviewDiscoveryPageKey | null,
  limit: number,
): Promise<Candidate[]> {
  const rows = await client.query<CandidateRow>(
    populationCandidatePage(),
    populationPageParameters(partition, after, limit),
  );
  return rows.rows.map(candidate);
}

type DependencyRow = { route: number; id: string; gateKey: string };
type DependencySet = Readonly<{ byReview: ReadonlyMap<string, readonly number[]>; homes: readonly number[] }>;

async function readDependencies(
  client: Pick<PoolClient, 'query'>,
  partition: number,
  ids: readonly string[],
): Promise<DependencySet | null> {
  if (ids.length === 0) return { byReview: new Map(), homes: [] };
  const result = await client.query<DependencyRow>(
    `SELECT route,thread_id::text AS id,gate_key::text AS "gateKey"
     FROM content.review_discovery_dependency
     WHERE route >= $1 AND route < $2 AND thread_id=ANY($3::uuid[])
     ORDER BY route,thread_id,gate_kind,gate_key LIMIT $4`,
    [partition * 16, (partition + 1) * 16, ids, REVIEW_DISCOVERY_MAX_DEPENDENCIES + 1],
  );
  if (result.rows.length > REVIEW_DISCOVERY_MAX_DEPENDENCIES) return null;
  const byReview = new Map<string, Set<number>>();
  const homes = new Set<number>();
  for (const row of result.rows) {
    if (routeOf(row.id) !== row.route) throw new TypeError('Invalid review discovery dependency identity');
    const gateRoute = routeOf(row.gateKey);
    if (gateRoute === null) return null;
    const home = partitionOf(gateRoute);
    homes.add(home);
    const values = byReview.get(row.id) ?? new Set<number>();
    values.add(home);
    byReview.set(row.id, values);
  }
  if (ids.some((id) => !byReview.has(id))) return null;
  return {
    byReview: new Map([...byReview].map(([id, values]) => [id, [...values].sort((a, b) => a - b)])),
    homes: [...homes].sort((a, b) => a - b),
  };
}

type HomeObservation = Readonly<{ partition: number; epoch: number; position: bigint; projection: bigint }>;
type PopulationCut = Readonly<{ homes: readonly HomeObservation[]; frontier: bigint }>;
type CutState =
  | Readonly<{ position: bigint; cut: PopulationCut; status: 'ready' }>
  | Readonly<{ position: bigint; cut: null; status: 'preparing' | 'unavailable'; missing: string }>;

type CutHomeRow = {
  partition: number;
  epoch: number;
  position: string;
  write_state: string;
  projection: string;
  pending: boolean;
  frontier: string;
};

function cutState(partition: number, rows: readonly CutHomeRow[], expectedHomes: number): CutState {
  const root = rows.find((item) => item.partition === partition);
  const position = BigInt(root?.position ?? '0');
  if (root?.write_state !== 'active') return { position, cut: null, status: 'unavailable', missing: 'source-home' };
  if (rows.length !== expectedHomes || rows.some((item) => item.write_state !== 'active'))
    return { position, cut: null, status: 'unavailable', missing: 'dependency-home' };
  if (root.pending) return { position, cut: null, status: 'preparing', missing: 'lifecycle-invalidation' };
  return {
    position,
    cut: {
      homes: rows.map((item) => ({
        partition: item.partition,
        epoch: item.epoch,
        position: BigInt(item.position),
        projection: BigInt(item.projection),
      })),
      frontier: BigInt(root.frontier),
    },
    status: 'ready',
  };
}

async function captureCut(
  client: Pick<PoolClient, 'query'>,
  partition: number,
  homes: readonly number[],
): Promise<CutState> {
  const selected = [...new Set([partition, ...homes])].sort((a, b) => a - b);
  if (selected.length > REVIEW_DISCOVERY_MAX_CUT_HOMES)
    return { position: 0n, cut: null, status: 'unavailable', missing: 'dependency-home-bound' };
  // Read the same bounded evidence in one statement inside the caller's native snapshot.
  const { rows } = await client.query<CutHomeRow>(
    `SELECT p.partition_no AS partition,p.epoch,p.position::text,p.write_state,
            COALESCE(r.revision,0)::text AS projection,
            ${pendingInvalidation} AS pending,
            COALESCE((SELECT position FROM content.review_discovery_frontier WHERE route=$3),0)::text AS frontier
     FROM core.partition p
     LEFT JOIN content.review_census_source_frontier r ON r.route=p.partition_no*16 AND r.route=ANY($2::integer[])
     WHERE p.partition_no=ANY($1::integer[])
     ORDER BY p.partition_no`,
    [selected, selected.map((home) => home * 16), partition * 16],
  );
  return cutState(partition, rows, selected.length);
}

const singleHomeCutColumns = `p.partition_no AS partition,p.epoch,p.position::text,p.write_state,
            COALESCE((SELECT revision FROM content.review_census_source_frontier WHERE route=p.partition_no*16),0)::text AS projection,
            ${pendingInvalidation} AS pending,
            COALESCE((SELECT position FROM content.review_discovery_frontier WHERE route=p.partition_no*16),0)::text AS frontier`;

const populationSamples = new WeakMap<ReviewDiscoverySource, { pool: Pool; context: () => ReadContext }>();

/** Admission alone can use an empty raw prefix and root cut from one statement.
 * A nonempty prefix still requires the complete native dependency and hydration read. */
export function prepareReviewDiscoveryAdmission(source: ReviewDiscoverySource, pool: Pool) {
  const native = populationSamples.get(source);
  if (native?.pool !== pool) return;
  return () => ({
    deadline: checkedContext(native.context).deadline,
    text: `SELECT CASE WHEN NOT EXISTS (${populationPrefix}) THEN
        jsonb_build_object('root',(SELECT to_jsonb(home) FROM (SELECT ${singleHomeCutColumns}
          FROM core.partition p WHERE p.partition_no=$1::integer / 16) home)) END`,
    values: populationPageParameters(0, null, 1),
    read(value: unknown) {
      if (value === null) return;
      if (!value || typeof value !== 'object' || !('root' in value))
        throw new Error('Missing Review admission observation');
      const state = cutState(0, value.root ? [value.root as CutHomeRow] : [], 1);
      // A pending lifecycle invalidation keeps its ordinary admission status.
      return state.status === 'unavailable' ? ('unavailable' as const) : ('ready' as const);
    },
  });
}

/** The one-row readiness page can collect the root cut alongside an empty raw prefix. */
async function observeReviewSampleOpening(client: PoolClient, partition: number, limit: number) {
  const { rows } = await client.query<
    (CandidateRow & { empty_home: null }) | { id: null; empty_home: CutHomeRow | null }
  >(
    `WITH candidates AS MATERIALIZED (${populationCandidatePage()})
     SELECT c.*,
            CASE WHEN c.id IS NULL THEN (
              SELECT row_to_json(home)
              FROM (SELECT ${singleHomeCutColumns}
                    FROM core.partition p WHERE p.partition_no=$1::integer / 16) home
            ) END AS empty_home
     FROM (VALUES (1)) probe(seed) LEFT JOIN candidates c ON true
     ORDER BY c.route,c.id::uuid`,
    populationPageParameters(partition, null, limit),
  );
  const first = rows[0];
  if (!first) throw new Error('Missing Review sample opening observation');
  if (first.id === null)
    return { candidates: [], emptyCut: cutState(partition, first.empty_home ? [first.empty_home] : [], 1) };
  return {
    candidates: rows.map(({ empty_home: _emptyHome, ...row }) => {
      if (row.id === null) throw new TypeError('Empty Review sample carried candidate rows');
      return candidate(row);
    }),
  };
}

async function captureEmptyCuts(client: PoolClient, partitions: readonly number[], requireEmptyPage = false) {
  const { rows } = await client.query<CutHomeRow & { moved_to: string | null }>(
    `SELECT ${singleHomeCutColumns},p.moved_to
     FROM core.partition p WHERE p.partition_no=ANY($1::integer[])
       AND (NOT $2::boolean OR NOT EXISTS (
         SELECT 1 FROM content.thread t WHERE t.kind='review'
           AND t.route >= p.partition_no*16 AND t.route < (p.partition_no+1)*16
       ))`,
    [partitions, requireEmptyPage],
  );
  const byPartition = new Map(rows.map((row) => [row.partition, row]));
  if (byPartition.size !== rows.length) throw new TypeError('Review discovery returned a duplicate home');
  return byPartition;
}

function emptyReviewHomes(partitions: readonly number[]) {
  if (!Array.isArray(partitions) || partitions.length > REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT)
    throw new RangeError(`At most ${REVIEW_DISCOVERY_EMPTY_POSITION_LIMIT} Review discovery partitions`);
  const requested = [...partitions];
  for (const partition of requested) assertPartition(partition);
  if (new Set(requested).size !== requested.length) throw new TypeError('Review discovery partitions must be distinct');
  return requested;
}

/** A scheduling decision never advances the installation. A changed or multi-home cut takes the ordinary page. */
export async function pendingReviewCensusHomes(
  pool: Pool,
  homes: readonly number[],
  deadline: number,
): Promise<number[]> {
  const partitions = emptyReviewHomes(homes);
  if (!partitions.length) return [];
  return withReadTransaction(
    pool,
    async (client) => {
      const { rows } = await client.query<{
        home: number;
        installed: boolean;
        vacant: boolean;
        active: boolean;
        continuing: boolean;
        multiple: boolean;
        exhausted: boolean;
        cut: ReviewCensusCut | null;
        pending: boolean;
      }>(
        `SELECT h.home, i.route IS NOT NULL AS installed, p.write_state='active' AS active, i.after_token IS NOT NULL AS continuing, i.exhausted,
          CASE WHEN i.route IS NULL AND p.write_state='active' AND p.moved_to IS NULL THEN (
            SELECT TRUE FROM content.thread t WHERE t.kind='review'
              AND t.route>=h.home*16 AND t.route<(h.home+1)*16
            ORDER BY t.route,t.thread_id LIMIT 1
          ) IS NULL ELSE FALSE END AS vacant,
          jsonb_array_length(i.cut->'homes') IS DISTINCT FROM 1 AND i.cut IS NOT NULL AS multiple,
          CASE WHEN jsonb_array_length(i.cut->'homes')=1 THEN i.cut END AS cut, ${pendingInvalidation} AS pending
         FROM unnest($1::integer[]) WITH ORDINALITY h(home,n)
         LEFT JOIN content.review_census_installation i ON i.route=h.home*16
         LEFT JOIN core.partition p ON p.partition_no=h.home ORDER BY h.n`,
        [partitions],
      );
      // A home with no installation and no raw Review has no contribution
      // or continuation to maintain. Look again on every sweep. This negative
      // scheduling observation never supplies a cut or a public zero.
      const candidates = rows.filter((row) => !row.vacant);
      // A pending invalidation elsewhere does not create a local Review.
      // Keep initialization of populated homes and the existing page barrier.
      if (rows[0]?.pending)
        return candidates
          .filter((row) => !row.installed || !row.active || row.continuing || row.multiple)
          .map((row) => row.home);
      const due = candidates.map((row) => row.home);
      const local = candidates.filter(
        (row) => row.exhausted && row.cut?.homes?.length === 1 && row.cut.homes[0]?.partition === row.home,
      );
      if (!local.length) return due;
      const current = await captureEmptyCuts(
        client,
        local.map((row) => row.home),
      );
      const unchanged = new Set<number>();
      for (const row of local) {
        const native = current.get(row.home);
        if (!native) continue;
        const state = cutState(row.home, [native], 1);
        if (
          state.status === 'ready' &&
          row.cut &&
          sameReviewCensusCut(row.cut, {
            frontier: state.cut.frontier.toString(),
            homes: tokenObservation(state.cut),
          })
        )
          unchanged.add(row.home);
      }
      return due.filter((home) => !unchanged.has(home));
    },
    deadline,
  );
}

function sameCut(left: PopulationCut, right: PopulationCut): boolean {
  return (
    left.frontier === right.frontier &&
    left.homes.length === right.homes.length &&
    left.homes.every((home, index) => {
      const current = right.homes[index];
      return (
        current !== undefined &&
        home.partition === current.partition &&
        home.epoch === current.epoch &&
        home.position === current.position &&
        home.projection === current.projection
      );
    })
  );
}

function sourceVersion(value: Candidate, dependencyHomes: readonly number[], cut: PopulationCut): string {
  const selected = new Set([partitionOf(value.route), ...dependencyHomes]);
  const state = {
    ...value,
    homes: cut.homes
      .filter((home) => selected.has(home.partition))
      .map((home) => [home.partition, home.epoch, home.position.toString(), home.projection.toString()]),
  };
  return `rv1_${createHash('sha256').update(JSON.stringify(state)).digest('base64url')}`;
}

function withSourceVersion<T extends object>(value: T, version: string): T & { sourceVersion: string } {
  return { ...value, sourceVersion: version };
}

type SignedCut = Readonly<{
  partition: number;
  route: number;
  id: string;
  homes: readonly ReviewDiscoveryHomeObservation[];
  frontier: string;
}>;

function signCut(cut: SignedCut, tokens: ContentReadDependencies['tokens']): string | null {
  const key = tokens.keys.get(tokens.current);
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify(cut)).toString('base64url');
  const signature = createHmac('sha256', key).update(payload).digest('base64url');
  return `${tokens.current}.${payload}.${signature}`;
}

function verifyCut(
  token: string,
  partition: number,
  key: ReviewDiscoveryPageKey,
  tokens: ContentReadDependencies['tokens'],
): SignedCut | null {
  if (token.length > 65_536) return null;
  const [keyIdText, payload, signature, extra] = token.split('.');
  const keyId = Number(keyIdText);
  if (!keyIdText || !/^[1-9][0-9]*$/.test(keyIdText) || !payload || !signature || extra !== undefined) return null;
  const secret = tokens.keys.get(keyId);
  if (!secret) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  let supplied: Buffer;
  try {
    supplied = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SignedCut;
    if (
      parsed.partition !== partition ||
      parsed.route !== key.route ||
      parsed.id !== key.id ||
      !Array.isArray(parsed.homes) ||
      parsed.homes.length > REVIEW_DISCOVERY_MAX_CUT_HOMES ||
      !/^(0|[1-9][0-9]*)$/.test(parsed.frontier) ||
      parsed.homes.some(
        (home) =>
          !Number.isInteger(home.partition) ||
          home.partition < 0 ||
          home.partition > 0xfff ||
          !Number.isSafeInteger(home.epoch) ||
          home.epoch < 1 ||
          !/^(0|[1-9][0-9]*)$/.test(home.position) ||
          (home.projection !== undefined && !/^(0|[1-9][0-9]*)$/.test(home.projection)),
      )
    )
      return null;
    return parsed;
  } catch {
    return null;
  }
}

function failedPopulationPage(
  partition: number,
  state: 'preparing' | 'changed' | 'unavailable',
  missing: string,
  position: bigint | null = null,
): ReviewDiscoveryPopulationPage {
  return { state, partition, position, reviews: [], next: null, missing };
}

async function hydrateCandidate(
  dependencies: ContentReadDependencies,
  currentContext: ReadContext,
  value: Candidate,
  recent?: RecentReviewCandidate,
): Promise<HydratedReview | null> {
  if (
    !value.subjectId ||
    !value.authorId ||
    !value.boardId ||
    !value.firstPostId ||
    !value.revisionId ||
    !value.postSecurityRevision
  )
    return null;
  let thread: ThreadView | null;
  try {
    thread = (
      await readSubjectThread(dependencies, value.id, value.subjectId, value.realmId ?? GLOBAL_CONTEXT, currentContext)
    ).value;
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
  if (
    !thread ||
    thread.id !== value.id ||
    thread.route !== value.route ||
    thread.kind !== 'review' ||
    thread.authorId !== value.authorId ||
    thread.boardId !== value.boardId ||
    thread.placeId !== (value.realmId ?? GLOBAL_CONTEXT) ||
    thread.securityRevision !== value.securityRevision ||
    thread.title !== value.title ||
    thread.subjectIds.length !== 1 ||
    thread.subjectIds[0] !== value.subjectId
  )
    return null;
  const subjectRoute = routeOf(value.subjectId);
  if (subjectRoute === null) return null;
  const subjectResource = {
    route: subjectRoute,
    id: value.subjectId,
    eligibility: subjectReadEligibility({ route: subjectRoute, id: value.subjectId }),
  };
  const subjectAccess = await accessCheck(dependencies.access, currentContext.actor, 'subject:read', subjectResource, {
    pool: dependencies.pool,
    deadline: currentContext.deadline,
  });
  let subject: Awaited<ReturnType<typeof readSubjectReference>>;
  try {
    subject = await withReadTransaction(
      dependencies.pool,
      () => readSubjectReference(dependencies.pool, value.subjectId!, (client) => subjectAccess(client)),
      currentContext.deadline,
    );
  } catch (error) {
    if (error instanceof SubjectRedirectError) return null;
    throw error;
  }
  if (!subject || subject.id !== value.subjectId) return null;
  const post = thread.firstPost;
  if (
    post.availability !== 'available' ||
    !('revisionId' in post) ||
    post.revisionId !== value.revisionId ||
    post.securityRevision !== value.postSecurityRevision ||
    !post.body
  )
    return null;
  let excerpt: string | undefined;
  if (recent) {
    if (
      thread.publishedAt !== recent.publishedAt ||
      value.subjectId !== recent.workId ||
      post.id !== value.firstPostId ||
      post.authorId !== thread.authorId ||
      post.subjectIds.length !== 1 ||
      post.subjectIds[0] !== recent.workId
    )
      return null;
    // Examine the whole opening, including marks after the excerpt boundary.
    const presentation = postContextPresentation(post);
    if (!presentation?.excerpt || presentation.spoiler) return null;
    excerpt = presentation.excerpt;
  } else excerpt = feedExcerpt(post);
  return {
    id: thread.id,
    subjectId: value.subjectId,
    authorId: thread.authorId,
    title: thread.title,
    ...(excerpt === undefined ? {} : { excerpt }),
    revisionId: value.revisionId,
  };
}

function indexRecord(value: ReviewDiscoverySummary & { revisionId: string }): IndexedReview {
  const record = {
    id: value.id,
    subjectId: value.subjectId,
    title: value.title,
    ...(value.excerpt === undefined ? {} : { excerpt: value.excerpt }),
    revisionId: value.revisionId,
  };
  return withSourceVersion(record, value.sourceVersion);
}

export class ReviewDiscoverySourceError extends Error {
  readonly code = 'review_discovery_unavailable' as const;
  constructor(
    readonly state: 'changed' | 'unavailable' | 'preparing',
    readonly missing: string,
    readonly observation?: 'keyed-output' | 'empty-position',
  ) {
    super(`Review discovery ${state}: ${missing}`);
    this.name = 'ReviewDiscoverySourceError';
  }
}

function cutFromToken(value: SignedCut): PopulationCut {
  return {
    // Old signed cuts have no projection observation and must restart, including
    // on a home whose native projection counter is still zero.
    homes: value.homes.map((home) => ({
      ...home,
      position: BigInt(home.position),
      projection: home.projection === undefined ? -1n : BigInt(home.projection),
    })),
    frontier: BigInt(value.frontier),
  };
}

function currentSubsetMatches(previous: PopulationCut, current: PopulationCut): boolean {
  const selected = new Set(previous.homes.map((home) => home.partition));
  const subset = { homes: current.homes.filter((home) => selected.has(home.partition)), frontier: current.frontier };
  return sameCut(previous, subset);
}

function tokenObservation(cut: PopulationCut): ReviewDiscoveryHomeObservation[] {
  return cut.homes.map((home) => ({
    partition: home.partition,
    epoch: home.epoch,
    position: home.position.toString(),
    projection: home.projection.toString(),
  }));
}

function indexHydrated(
  value: HydratedReview,
  candidateValue: Candidate,
  depHomes: readonly number[],
  cut: PopulationCut,
): VersionedReview {
  return withSourceVersion(value, sourceVersion(candidateValue, depHomes, cut));
}

function failedSourceError(state: Exclude<CutState, { status: 'ready' }>): never {
  throw new ReviewDiscoverySourceError(state.status, state.missing ?? 'native-population');
}

function requireSameCut(
  before: PopulationCut,
  after: CutState,
  observation: NonNullable<ReviewDiscoverySourceError['observation']>,
): asserts after is Extract<CutState, { status: 'ready' }> {
  if (after.status !== 'ready') throw new ReviewDiscoverySourceError(after.status, after.missing, observation);
  if (!sameCut(before, after.cut))
    throw new ReviewDiscoverySourceError('changed', 'eligibility-dependency', observation);
}

async function reobserveOutput(
  client: Pick<PoolClient, 'query'>,
  partition: number,
  cut: PopulationCut,
  candidates: readonly Candidate[],
): Promise<Readonly<{ state: CutState; current: boolean }>> {
  const state = await captureCut(
    client,
    partition,
    cut.homes.map((home) => home.partition),
  );
  return {
    state,
    current: state.status === 'ready' && (await currentCandidatesMatch(client, partition, candidates)),
  };
}

/** Public-only producer. Search owns the document union, writer, and query integration. */
export function createReviewDiscoverySource(
  dependencies: ContentReadDependencies,
  makeAnonymousContext: () => ReadContext,
): NativeReviewDiscoverySource & RecentReviewSource {
  async function readCurrent(
    partition: number,
    ids: readonly string[],
    recent?: ReadonlyMap<string, RecentReviewCandidate>,
  ) {
    if (ids.length === 0) {
      const positions = await source.readEmptyPositions([partition]);
      return { position: positions.get(partition)!, hydrated: new Map<string, VersionedReview>() };
    }
    const context = checkedContext(makeAnonymousContext);
    const native = await withReadTransaction(
      dependencies.pool,
      async (client) => {
        const at = await position(client, partition);
        const candidates = await byIds(client, partition, ids);
        const depSet = await readDependencies(
          client,
          partition,
          candidates.map((item) => item.id),
        );
        if (!depSet) return { status: 'unavailable' as const, missing: 'review-dependency-directory', position: at };
        const state = await captureCut(client, partition, depSet.homes);
        return { status: 'ready' as const, position: at, candidates, depSet, state };
      },
      context.deadline,
    );
    if (native.status === 'unavailable') throw new ReviewDiscoverySourceError('unavailable', native.missing);
    if (native.state.status !== 'ready') failedSourceError(native.state);
    const observedCut = native.state.cut;
    const hydrated = new Map<string, VersionedReview>();
    for (const item of native.candidates) {
      const requested = recent?.get(item.id);
      if (recent && !requested) continue;
      const value = await hydrateCandidate(dependencies, context, item, requested);
      if (value)
        hydrated.set(value.id, indexHydrated(value, item, native.depSet.byReview.get(item.id) ?? [], native.state.cut));
    }
    const final = await withReadTransaction(
      dependencies.pool,
      (client) => reobserveOutput(client, partition, observedCut, native.candidates),
      context.deadline,
    );
    requireSameCut(observedCut, final.state, 'keyed-output');
    if (!final.current) throw new ReviewDiscoverySourceError('changed', 'source-lifecycle');
    return { position: native.position, hydrated };
  }

  type CoherentPage = ReviewDiscoveryPopulationPage & {
    census?: { cut: ReviewCensusCut; episodes: ReviewCensusEpisode[] };
  };
  type CensusOptions = { retainEpisodes: true; censusDeadline: number };
  type ReadinessOption = { populationReadiness: true };

  function coherentPage(
    partition: number,
    after: ReviewDiscoveryPageKey | ReviewDiscoveryContinuation | null,
    limit: number,
    options: ReadinessOption,
  ): Promise<CoherentPage | 'empty-ready'>;
  function coherentPage(
    partition: number,
    after: ReviewDiscoveryPageKey | ReviewDiscoveryContinuation | null,
    limit: number,
    options?: CensusOptions,
  ): Promise<CoherentPage>;
  async function coherentPage(
    partition: number,
    after: ReviewDiscoveryPageKey | ReviewDiscoveryContinuation | null,
    limit: number,
    options?: CensusOptions | ReadinessOption,
  ): Promise<CoherentPage | 'empty-ready'> {
    const retainEpisodes = options !== undefined && 'retainEpisodes' in options;
    const censusDeadline = retainEpisodes ? options.censusDeadline : undefined;
    assertPartition(partition);
    if (!Number.isInteger(limit) || limit < 1 || limit > REVIEW_DISCOVERY_PAGE_LIMIT)
      throw new RangeError(`Review discovery page limit must be from 1 to ${REVIEW_DISCOVERY_PAGE_LIMIT}`);
    let frontier: ReviewDiscoveryPageKey | null = null;
    let previousCut: PopulationCut | null = null;
    if (after !== null) {
      const checked = checkedFrontier(partition, after);
      if (!checked) return failedPopulationPage(partition, 'unavailable', 'invalid-population-frontier');
      frontier = checked;
      if (!('token' in after)) return failedPopulationPage(partition, 'preparing', 'population-cut');
      const signed = verifyCut(after.token, partition, checked, dependencies.tokens);
      if (!signed) return failedPopulationPage(partition, 'unavailable', 'invalid-population-cut');
      previousCut = cutFromToken(signed);
    }
    const currentContext = checkedContext(makeAnonymousContext);
    const context =
      censusDeadline === undefined
        ? currentContext
        : {
            ...currentContext,
            deadline: Math.min(currentContext.deadline, censusDeadline),
          };
    const candidateLimit = limit * REVIEW_DISCOVERY_CANDIDATE_FACTOR;
    type NativePage =
      | Readonly<{
          state: 'ready';
          position: bigint;
          candidates: readonly Candidate[];
          selected: readonly Candidate[];
          depSet: DependencySet;
          cut: PopulationCut;
        }>
      | Readonly<{ state: 'preparing' | 'changed' | 'unavailable'; missing: string; position: bigint }>;
    const native = await withReadTransaction(
      dependencies.pool,
      async (client): Promise<NativePage> => {
        if (previousCut) {
          const before = await captureCut(
            client,
            partition,
            previousCut.homes.map((home) => home.partition),
          );
          if (before.status !== 'ready')
            return { state: before.status, missing: before.missing, position: before.position };
          if (!sameCut(previousCut, before.cut))
            return { state: 'changed' as const, missing: 'population-cut', position: before.position };
        }
        const sample =
          after === null && limit === 1 && !retainEpisodes
            ? await observeReviewSampleOpening(client, partition, candidateLimit + 1)
            : undefined;
        const candidates =
          sample?.candidates ?? (await populationCandidates(client, partition, frontier, candidateLimit + 1));
        const selected = candidates.slice(0, candidateLimit);
        const depSet = await readDependencies(
          client,
          partition,
          selected.map((item) => item.id),
        );
        if (!depSet) return { state: 'unavailable' as const, missing: 'review-dependency-directory', position: 0n };
        const homes = [...new Set([...(previousCut?.homes.map((home) => home.partition) ?? []), ...depSet.homes])];
        if (homes.length > REVIEW_DISCOVERY_MAX_CUT_HOMES)
          return { state: 'unavailable' as const, missing: 'dependency-home-bound', position: 0n };
        const state = sample?.emptyCut ?? (await captureCut(client, partition, homes));
        if (state.status !== 'ready') return { state: state.status, missing: state.missing, position: state.position };
        if (previousCut && !currentSubsetMatches(previousCut, state.cut))
          return { state: 'changed' as const, missing: 'population-cut', position: state.position };
        return { state: 'ready' as const, position: state.position, candidates, selected, depSet, cut: state.cut };
      },
      context.deadline,
    );
    if (native.state !== 'ready')
      return failedPopulationPage(partition, native.state, native.missing ?? 'native-population', native.position);
    if (options && 'populationReadiness' in options && native.candidates.length === 0) return 'empty-ready';
    const reviews: IndexedReview[] = [];
    const episodes: ReviewCensusEpisode[] = [];
    let examined = 0;
    for (const item of native.selected) {
      examined += 1;
      const value = await hydrateCandidate(dependencies, context, item);
      if (value) {
        reviews.push(indexRecord(indexHydrated(value, item, native.depSet.byReview.get(item.id) ?? [], native.cut)));
      }
      if (retainEpisodes)
        episodes.push({
          route: item.route,
          id: item.id,
          boardId: item.boardId,
          realmId: item.realmId,
          subjectId: item.subjectId,
          openingId: item.firstPostId,
          revisionId: item.revisionId,
          sourceVersion: sourceVersion(item, native.depSet.byReview.get(item.id) ?? [], native.cut),
          eligible: value !== null,
        });
      if (reviews.length === limit) break;
    }
    const final = await withReadTransaction(
      dependencies.pool,
      (client) => reobserveOutput(client, partition, native.cut, native.selected.slice(0, examined)),
      context.deadline,
    );
    const finalState = final.state;
    if (finalState.status !== 'ready')
      return failedPopulationPage(
        partition,
        finalState.status,
        finalState.missing ?? 'native-population',
        finalState.position,
      );
    if (!sameCut(native.cut, finalState.cut))
      return failedPopulationPage(partition, 'changed', 'eligibility-dependency', finalState.position);
    if (!final.current) return failedPopulationPage(partition, 'changed', 'source-lifecycle', finalState.position);
    const last = native.selected[examined - 1];
    let next: ReviewDiscoveryContinuation | null = null;
    if (last && examined < native.candidates.length) {
      const key = { route: last.route, id: last.id };
      const token = signCut(
        {
          partition,
          ...key,
          homes: tokenObservation(finalState.cut),
          frontier: finalState.cut.frontier.toString(),
        },
        dependencies.tokens,
      );
      if (!token)
        return failedPopulationPage(partition, 'unavailable', 'continuation-signing-key', finalState.position);
      next = { ...key, token };
    }
    return {
      state: 'ready',
      partition,
      position: finalState.position,
      reviews,
      next,
      ...(retainEpisodes
        ? {
            census: {
              cut: { homes: tokenObservation(finalState.cut), frontier: finalState.cut.frontier.toString() },
              episodes,
            },
          }
        : {}),
    };
  }

  const census = createReviewCensus(dependencies.pool, {
    async page(partition, after, deadline) {
      const page = await coherentPage(partition, after, REVIEW_CENSUS_PAGE_SIZE, {
        retainEpisodes: true,
        censusDeadline: deadline,
      });
      if (page.state !== 'ready') return page;
      if (!page.census) throw new Error('Review census native observation unavailable');
      return {
        state: 'ready',
        position: page.position,
        cut: page.census.cut,
        episodes: page.census.episodes,
        next: page.next,
      };
    },
    async observe(client, partition, cut, episodes) {
      const current = await captureCut(client, partition, cut?.homes.map((home) => home.partition) ?? []);
      if (current.status !== 'ready')
        return { state: current.status, position: current.position, missing: current.missing };
      if (episodes?.length) {
        const ids = episodes.map((episode) => episode.id);
        const candidates = await populationByIds(client, partition, ids);
        const depSet = await readDependencies(client, partition, ids);
        if (!depSet)
          return { state: 'unavailable', position: current.position, missing: 'review-dependency-directory' };
        const homes = new Set(current.cut.homes.map((home) => home.partition));
        const versions = new Map(
          candidates.map((item) => [item.id, sourceVersion(item, depSet.byReview.get(item.id) ?? [], current.cut)]),
        );
        if (
          depSet.homes.some((home) => !homes.has(home)) ||
          episodes.some((episode) => versions.get(episode.id) !== episode.sourceVersion)
        )
          return { state: 'changed', position: current.position, missing: 'source-lifecycle' };
      }
      return {
        state: 'ready',
        position: current.position,
        cut: { homes: tokenObservation(current.cut), frontier: current.cut.frontier.toString() },
      };
    },
  });

  const source: NativeReviewDiscoverySource & RecentReviewSource = {
    async recentCandidates(after, limit) {
      if (!Number.isInteger(limit) || limit < 1 || limit > REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES + 1)
        throw new RangeError('Invalid recent review seek size');
      const { deadline } = checkedContext(makeAnonymousContext);
      return withReadTransaction(
        dependencies.pool,
        async (client) => {
          const select = `SELECT t.thread_id::text AS "threadId", t.review_subject_id::text AS "workId",
                    to_char(t.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "publishedAt"
             FROM content.thread t
             WHERE t.kind = 'review' AND t.review_live AND t.availability = 'available'
               AND t.visibility = 'published' AND t.published_at IS NOT NULL`;
          // The index has opposite directions. Seek the remaining tie first, then strictly older
          // openings in the same snapshot. A single OR can scan and discard the entire newer prefix.
          const rows: RecentReviewCandidate[] = [];
          if (after) {
            const tied = await client.query<RecentReviewCandidate>(
              `${select} AND t.published_at = $1::timestamptz AND t.thread_id > $2::uuid
               ORDER BY t.thread_id LIMIT $3`,
              [after.publishedAt, after.threadId, limit],
            );
            rows.push(...tied.rows);
            if (rows.length === limit) return rows;
          }
          const older = await client.query<RecentReviewCandidate>(
            `${select} AND t.published_at < $1::timestamptz
             ORDER BY t.published_at DESC, t.thread_id LIMIT $2`,
            [after?.publishedAt ?? 'infinity', limit - rows.length],
          );
          return rows.concat(older.rows);
        },
        deadline,
      );
    },
    async hydrateRecent(candidates) {
      if (candidates.length > REVIEW_DISCOVERY_MAX_PAGE_CANDIDATES)
        throw new RangeError('Too many recent review candidates');
      const byHome = new Map<number, Map<string, RecentReviewCandidate>>();
      for (const row of candidates) {
        const route = routeOf(row.threadId);
        if (route === null) throw new TypeError('Invalid recent review thread');
        const home = partitionOf(route);
        const group = byHome.get(home) ?? new Map<string, RecentReviewCandidate>();
        group.set(row.threadId, row);
        byHome.set(home, group);
      }
      const reviews: RecentReview[] = [];
      for (const [home, group] of byHome) {
        const { hydrated } = await readCurrent(home, [...group.keys()], group);
        for (const [id, value] of hydrated) {
          if (!value.excerpt) continue;
          reviews.push({
            threadId: id,
            publishedAt: group.get(id)!.publishedAt,
            workId: value.subjectId,
            authorId: value.authorId,
            excerpt: value.excerpt,
          });
        }
      }
      return reviews;
    },
    async readEmptyFirstPages(partitions) {
      const requested = emptyReviewHomes(partitions);
      if (!requested.length) return new Map();
      const { deadline } = checkedContext(makeAnonymousContext);
      const before = await withReadTransaction(
        dependencies.pool,
        (client) => captureEmptyCuts(client, requested, true),
        deadline,
      );
      const cuts = new Map<number, PopulationCut>();
      for (const [partition, row] of before) {
        const state = cutState(partition, [row], 1);
        if (state.status === 'ready') cuts.set(partition, state.cut);
      }
      if (!cuts.size) return new Map();
      const after = await withReadTransaction(
        dependencies.pool,
        (client) => captureEmptyCuts(client, [...cuts.keys()], true),
        deadline,
      );
      const pages = new Map<number, bigint>();
      for (const [partition, row] of after) {
        const state = cutState(partition, [row], 1);
        if (state.status === 'ready' && sameCut(cuts.get(partition)!, state.cut)) pages.set(partition, state.position);
      }
      return pages;
    },
    async readEmptyPositions(partitions, { omitChanged = false } = {}) {
      const requested = emptyReviewHomes(partitions);
      if (requested.length === 0) return new Map();

      const context = checkedContext(makeAnonymousContext);
      const deadline = Math.min(context.deadline, deadlineFor(Math.max(1, context.deadline - Date.now())));
      // Empty identity sets have no candidate or dependency reads. Each requested home still needs both cuts.
      const before = await withReadTransaction(
        dependencies.pool,
        (client) => captureEmptyCuts(client, requested),
        deadline,
      );
      const cuts = new Map<number, PopulationCut>();
      for (const partition of requested) {
        const row = before.get(partition);
        if (row?.write_state === 'moved') throw new CommandUnavailableError('moved', partition, row.moved_to);
        if (row?.write_state !== 'active') throw new CommandUnavailableError('fenced', partition);
        const state = cutState(partition, [row], 1);
        if (state.status !== 'ready') failedSourceError(state);
        cuts.set(partition, state.cut);
      }

      const after = await withReadTransaction(
        dependencies.pool,
        (client) => captureEmptyCuts(client, requested),
        deadline,
      );
      const positions = new Map<number, bigint>();
      for (const [partition, cut] of cuts) {
        const row = after.get(partition);
        const current = cutState(partition, row ? [row] : [], 1);
        if (omitChanged && current.status === 'ready' && !sameCut(cut, current.cut)) continue;
        requireSameCut(cut, current, 'empty-position');
        positions.set(partition, current.position);
      }
      return positions;
    },
    async maintainCensus(partition) {
      const context = checkedContext(makeAnonymousContext);
      return census.step(partition, context.deadline);
    },
    async censusCoverage(partition) {
      const context = checkedContext(makeAnonymousContext);
      return census.coverage(partition, context.deadline);
    },
    async read(partition, ids) {
      const keys = checkedKeys(partition, ids);
      const { position: at, hydrated } = await readCurrent(partition, keys);
      return {
        partition,
        position: at,
        reviews: keys.flatMap((id) => {
          const item = hydrated.get(id);
          return item ? [indexRecord(item)] : [];
        }),
      };
    },
    async hydrate(partition, ids) {
      const keys = checkedKeys(partition, ids);
      const { position: at, hydrated } = await readCurrent(partition, keys);
      return {
        partition,
        position: at,
        reviews: keys.flatMap((id) => (hydrated.has(id) ? [hydrated.get(id)!] : [])),
      };
    },
    async count(partition) {
      assertPartition(partition);
      const context = checkedContext(makeAnonymousContext);
      const coverage = await census.coverage(partition, context.deadline);
      if (coverage.position === null) throw new CommandUnavailableError('fenced', partition);
      if (coverage.state === 'ready')
        return {
          partition,
          position: coverage.position,
          total: coverage.total,
          coverage: 'complete',
          generation: coverage.generation,
        };
      return { partition, position: coverage.position, unavailable: true };
    },
    async page(partition, after, limit, cut) {
      assertPartition(partition);
      const frontier = checkedFrontier(partition, after);
      if (!Number.isInteger(limit) || limit < 1 || limit > REVIEW_DISCOVERY_PAGE_LIMIT)
        throw new RangeError(`Review discovery page limit must be from 1 to ${REVIEW_DISCOVERY_PAGE_LIMIT}`);
      if (cut !== undefined && (typeof cut !== 'bigint' || cut < 0n))
        throw new RangeError('Review discovery cut must be a native position');
      const context = checkedContext(makeAnonymousContext);
      const candidateLimit = limit * REVIEW_DISCOVERY_CANDIDATE_FACTOR;
      type NativeLegacyPage =
        | Readonly<{
            state: 'incomplete';
            position: bigint;
            incomplete: ReviewDiscoveryIncompletePage['incomplete'];
          }>
        | Readonly<{
            state: 'ready';
            position: bigint;
            candidates: readonly Candidate[];
            selected: readonly Candidate[];
            depSet: DependencySet;
            cut: PopulationCut;
          }>;
      const native = await withReadTransaction(
        dependencies.pool,
        async (client): Promise<NativeLegacyPage> => {
          const at = await position(client, partition);
          if (frontier !== null && cut === undefined)
            return { state: 'incomplete', position: at, incomplete: 'cut-required' };
          if (cut !== undefined && cut !== at) return { state: 'incomplete', position: at, incomplete: 'cut-changed' };
          const candidates = await pageCandidates(client, partition, frontier, candidateLimit + 1);
          const selected = candidates.slice(0, candidateLimit);
          const depSet = await readDependencies(
            client,
            partition,
            selected.map((item) => item.id),
          );
          if (!depSet) throw new ReviewDiscoverySourceError('unavailable', 'review-dependency-directory');
          const state = await captureCut(client, partition, depSet.homes);
          if (state.status !== 'ready') failedSourceError(state);
          return { state: 'ready', position: at, candidates, selected, depSet, cut: state.cut };
        },
        context.deadline,
      );
      if (native.state === 'incomplete') return { partition, position: native.position, incomplete: native.incomplete };
      const reviews: IndexedReview[] = [];
      let examined = 0;
      for (const item of native.selected) {
        examined += 1;
        const value = await hydrateCandidate(dependencies, context, item);
        if (value)
          reviews.push(indexRecord(indexHydrated(value, item, native.depSet.byReview.get(item.id) ?? [], native.cut)));
        if (reviews.length === limit) break;
      }
      const final = await withReadTransaction(
        dependencies.pool,
        (client) => reobserveOutput(client, partition, native.cut, native.selected.slice(0, examined)),
        context.deadline,
      );
      const finalState = final.state;
      if (finalState.status !== 'ready') failedSourceError(finalState);
      if (!sameCut(native.cut, finalState.cut) || !final.current)
        return { partition, position: finalState.position, incomplete: 'cut-changed' };
      const last = native.selected[examined - 1];
      return {
        partition,
        position: native.position,
        reviews,
        next: examined < native.candidates.length && last ? { route: last.route, id: last.id } : null,
      };
    },
    async populationInvalidationPending() {
      const { deadline } = checkedContext(makeAnonymousContext);
      return withReadTransaction(
        dependencies.pool,
        async (client) =>
          (await client.query<{ pending: boolean }>(`SELECT ${pendingInvalidation} AS pending`)).rows[0]!.pending,
        Math.min(deadline, deadlineFor(Math.max(1, deadline - Date.now()))),
      );
    },
    async populationReadiness(partition) {
      const sample = await coherentPage(partition, null, 1, { populationReadiness: true });
      if (sample === 'empty-ready' || sample.state === 'ready' || sample.state === 'changed') return 'ready';
      if (sample.state === 'unavailable') return 'unavailable';
      return sample.missing === 'lifecycle-invalidation' ? 'ready' : 'preparing';
    },
    pageWithCut: coherentPage,
  };
  populationSamples.set(source, { pool: dependencies.pool, context: makeAnonymousContext });
  return Object.freeze(source);
}

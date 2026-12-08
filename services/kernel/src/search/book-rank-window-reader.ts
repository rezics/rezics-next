import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { walkDiscoveryFilter, type NumericFilterRange } from '@rezics/filter';
import type { Pool, PoolClient } from 'pg';
import { withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { prepareDirectIdentitySubjectScope, readIdentitySubjectScope } from '../semantic/identity-subject-scope.ts';
import { PUBLIC_FILTER_ACCOUNT_DOMAIN } from '../semantic/public-filter-coverage-maintenance.ts';
import { publicFilterCoverageKeys } from '../semantic/public-filter-coverage-pending.ts';
import type { PublicFilterConsumer } from '../semantic/public-filter-source-contract.ts';
import { bookRankGrantCurrentForDisclosure, readActiveBookRankGrant } from './book-rank-grant-custody.ts';
import {
  BookRankCapacityError,
  BookRankGrantChangedError,
  BookRankReaderChangedError,
  BookRankWindowError,
  type BookRankReceiver,
} from './book-rank-receiver.ts';
import {
  BOOK_RANK_WINDOW_LIMIT,
  adoptBookRankWindow,
  bookRankParentDigest,
  bookRankWindowCutCurrent,
  newBookRankWindowCursor,
  readBookRankWindowHits,
  readCurrentBookRankWindow,
} from './book-rank-window.ts';
import { pruneBookKeywordCandidates } from './book-keyword-pruning.ts';
import { assertCompleteSearch } from './complete-search.ts';
import type { DefaultDiscoverySearchConfig } from './default-discovery.ts';
import { hasLiteralBookRankKind, readDiscoveryBookRankDelta } from './discovery-book-rank-delta.ts';
import { compileDiscoveryConsumerCapture } from './discovery-filter.ts';
import { readProjectedDiscoveryHits } from './discovery-query.ts';
import type { BookRankGrantHint } from './discovery-owner-registry.ts';
import type { BookRankWindowCursor } from './discovery-service.ts';
import { discoveryIndexName } from './indices.ts';
import type { OpenSearch } from './opensearch.ts';
import type { DiscoveryEngineHit, DiscoveryEngineResult } from './discovery.ts';
import { BookCardPresentationStale } from './public-filter-coverage-page.ts';
import { decode, encode, tree } from './public-filter-codec.ts';
import { matchesSourceAnchorPosition, validateRequestSourceAnchors } from './request-source-snapshot.ts';
import type { BookSourcePosition } from './source.ts';
import { createSearchSourceBindingAdapter } from './source-binding-adapter.ts';
import {
  prepareStockBookRankWindow,
  stockBookRankWindowProof,
  type StockBookRankMember,
} from './stock-book-rank-window.ts';

export const readBookRankParentSql = `WITH shape AS MATERIALIZED (
  SELECT domain,rank_predicate FROM semantic.discovery_book_view_shape($7,true)
  WHERE octet_length($7)<=1048576
)
SELECT to_jsonb(p)::text AS parent,
  jsonb_build_array(p.job,p.bootstrap,p.registration,p.definition,p.consumer)::text AS identity,
  p.registration,p.definition::text,p.consumer,s.domain::text AS domain,p.rank_predicate::text AS predicate
FROM shape s
CROSS JOIN LATERAL semantic.discovery_book_bound_request_parent(
  $1,$2,$3,$4,$5,$6,s.domain,s.rank_predicate,$8,$9
) p
WHERE (SELECT (a.digest,a.head)=($6::text,$10::integer)
       FROM semantic.definition_activation a WHERE a.route=0 ORDER BY a.head DESC LIMIT 1)
  AND NOT EXISTS (SELECT FROM search.identity_writer_gate
    WHERE partition_no=0 AND physical_target=$1::text||'discovery-g'||$2::bigint::text
      AND publication_fence IS NOT NULL)`;

export const closeBookRankParentSql = `WITH parent AS MATERIALIZED (
  SELECT p.registration,p.bootstrap
  FROM semantic.discovery_book_bound_request_parent($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) p
  WHERE (SELECT (a.digest,a.head)=($6::text,$12::integer)
         FROM semantic.definition_activation a WHERE a.route=0 ORDER BY a.head DESC LIMIT 1)
  AND to_jsonb(p)=$13::jsonb
  AND NOT EXISTS (SELECT FROM search.identity_writer_gate
    WHERE partition_no=0 AND physical_target=$1::text||'discovery-g'||$2::bigint::text
      AND publication_fence IS NOT NULL)
), input AS MATERIALIZED (
  SELECT id,route,route/16 AS home
  FROM jsonb_to_recordset($11::jsonb) AS raw(id uuid,route integer)
  WHERE jsonb_array_length($11::jsonb)<=100
), bound AS MATERIALIZED (
  SELECT i.*,(get_byte(uuid_send(i.id),10)*256+get_byte(uuid_send(i.id),11)=i.route) AS routed,
    base.source_epoch,base.source_position,h.owner_epoch,h.population_fenced,
    current.owner_epoch AS subject_epoch,current.position
  FROM input i CROSS JOIN parent p
  LEFT JOIN search.public_filter_coverage_baseline base
    ON (base.partition_no,base.registration,base.bootstrap,base.source_home)=(0,p.registration,p.bootstrap,i.home)
  LEFT JOIN semantic.public_filter_privacy_head h ON h.partition_no=i.home
  LEFT JOIN semantic.public_filter_privacy_subject current
    ON (current.partition_no,current.subject_id,current.route)=(i.home,i.id,i.route)
)
SELECT current_setting('transaction_read_only')='on' AS read_only, (SELECT count(*)::integer FROM bound) AS examined,
  jsonb_array_length($11::jsonb)=(SELECT count(DISTINCT id) FROM bound)
  AND NOT EXISTS (
    SELECT FROM bound r
    WHERE NOT r.routed OR r.source_epoch IS NULL OR r.source_position IS NULL
      OR r.owner_epoch IS DISTINCT FROM r.source_epoch OR r.population_fenced IS DISTINCT FROM false
      OR r.subject_epoch IS DISTINCT FROM r.source_epoch OR r.position IS NULL OR r.position>r.source_position
  ) AS covered
FROM parent`;

type BookRankCoverage = { covered: boolean; read_only: boolean; examined: number };

function coveredBookRank(proof: BookRankCoverage | undefined, originals: number) {
  return proof?.covered === true && proof.read_only === true && proof.examined === originals;
}

function appendStatement(values: unknown[], text: string, bindings: readonly unknown[]) {
  const offset = values.length;
  values.push(...bindings);
  return text.replace(/\$(\d+)/g, (_placeholder, index: string) => `$${offset + Number(index)}`);
}

async function readStockBookOpening(
  client: Pick<PoolClient, 'query'>,
  rank: NonNullable<ReturnType<typeof prepareStockBookRankWindow>>,
  keyword: string,
  parentValues: readonly unknown[],
) {
  const identity = prepareDirectIdentitySubjectScope(keyword);
  const values: unknown[] = [...rank.values];
  const identitySql = appendStatement(values, identity.text, identity.values);
  const parentSql = appendStatement(values, readBookRankParentSql, parentValues);
  const {
    rows: [row],
  } = await client.query<
    NonNullable<Parameters<typeof rank.decode>[0]> & {
      binding: BookRankParent | null;
      keyword: Parameters<typeof identity.decode>[0] | null;
    }
  >({
    name: 'stock_book_rank_opening_v1',
    text: `SELECT retained.*,
      (SELECT row_to_json(evidence) FROM (${identitySql}) evidence) AS keyword,
      (SELECT row_to_json(binding_row) FROM (${parentSql}) binding_row) AS binding
      FROM (${rank.text}) retained`,
    values,
  });
  const stock = rank.decode(row);
  if (!stock || !row) return;
  const scope = row.keyword ? identity.decode(row.keyword) : undefined;
  return { stock, scope, binding: row.binding };
}

async function closeStockBookRank(
  client: Pick<PoolClient, 'query'>,
  rank: NonNullable<ReturnType<typeof stockBookRankWindowProof>>,
  keyword: string,
  basis: string,
  parentValues: unknown[],
  originals: number,
) {
  const identity = prepareDirectIdentitySubjectScope(keyword);
  const values: unknown[] = [...rank.values];
  // Both fragments are fixed owner statements. Only their positional bindings
  // move, and all three see the same read-only native disclosure snapshot.
  const identitySql = appendStatement(values, identity.text, identity.values);
  const parentSql = appendStatement(values, closeBookRankParentSql, parentValues);
  const {
    rows: [row],
  } = await client.query<BookRankCoverage & { cut_current: boolean; keyword: Parameters<typeof identity.decode>[0] }>({
    name: 'stock_book_rank_disclosure_v2',
    text: `WITH current_rank AS MATERIALIZED (${rank.text})
      SELECT r.cut_current, coverage.*, CASE WHEN r.cut_current THEN
        (SELECT row_to_json(evidence) FROM (${identitySql}) evidence) END AS keyword
      FROM current_rank r LEFT JOIN LATERAL (
        SELECT checked.* FROM (${parentSql}) checked WHERE r.cut_current
      ) coverage ON true
      WHERE (SELECT count(*) FROM current_rank)=1`,
    values,
  });
  if (row?.cut_current === false) return 'settled_cut_moved';
  if (!row?.keyword || !coveredBookRank(row, originals)) return 'changed';
  const scope = identity.decode(row.keyword);
  return scope.state === 'ready' && scope.terminal === keyword && scope.basis === basis && scope.count === 1
    ? 'current'
    : 'changed';
}

type BookRankHitBody = Readonly<{
  _shards: { total: number; skipped: number };
  hits: { total?: { relation: string; value: number } };
  terminated_early?: boolean;
}>;
type SignedRankResult = {
  attempt: string;
  requestDigest: string;
  body: BookRankHitBody;
  retained?: { cursor: BookRankWindowCursor; written?: Promise<void> };
};
type PendingRankGroup = {
  members: number;
  opening: number;
  dispatch?: { binding: string; result: Promise<SignedRankResult | undefined> };
};
type BookRankParent = {
  parent: string;
  identity: string;
  registration: string;
  definition: string;
  consumer: string;
  domain: string;
  predicate: string;
};
type StockRankOpening = {
  binding: BookRankParent;
  coverageArgs: (string | string[])[];
  basis: string;
  stock: NonNullable<Awaited<ReturnType<typeof readStockBookOpening>>>['stock'];
  hits: readonly DiscoveryEngineHit[];
  saved?: never;
  fresh?: never;
  rank?: never;
};
const BOOK_RANK_REFUSAL_ENTRIES = 128;
const BOOK_RANK_REFUSAL_MS = 5_000;
const BOOK_RANK_PENDING_GROUPS = 32;
const BOOK_RANK_GROUP_MEMBERS = 8;

async function waitForSharedRank<T>(result: Promise<T>, deadline: number, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const remaining = Math.ceil(deadline - Date.now());
  if (remaining <= 0) throw new ProblemError('deadline_exceeded');
  const timeout = AbortSignal.timeout(remaining);
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const failed = () => (signal?.aborted ? signal.reason : new ProblemError('deadline_exceeded'));
  let abort!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(failed());
    stop.addEventListener('abort', abort, { once: true });
  });
  try {
    const value = await Promise.race([cancelled, result]);
    if (stop.aborted || deadline <= Date.now()) throw failed();
    return value;
  } finally {
    stop.removeEventListener('abort', abort);
  }
}

export function createBookRankWindowReader(
  pool: Pool,
  routeKey: Uint8Array,
  receiver: Pick<BookRankReceiver, 'rank'> | undefined,
  search: OpenSearch,
  lifetime: string | undefined,
): NonNullable<DefaultDiscoverySearchConfig['readBookRankWindow']> {
  const routeDigest = createHash('sha256').update(routeKey).digest('hex');
  const derive = createSearchSourceBindingAdapter().deriveDependencyKeys;
  const refusals = new Map<string, number>();
  const pendingRanks = new Map<string, PendingRankGroup>();
  const stockOpenings = new WeakMap<readonly StockBookRankMember[], { key: string; opening: StockRankOpening }>();
  function enroll(key: string) {
    let group = pendingRanks.get(key);
    if (!group) {
      if (pendingRanks.size >= BOOK_RANK_PENDING_GROUPS) return;
      group = { members: 0, opening: 0 };
      pendingRanks.set(key, group);
    }
    if (group.members === BOOK_RANK_GROUP_MEMBERS) return;
    const member = group;
    member.members++;
    member.opening++;
    const seal = () => {
      if (pendingRanks.get(key) === member) pendingRanks.delete(key);
    };
    return {
      group: member,
      seal,
      leave() {
        if (--member.opening === 0) seal();
      },
    };
  }
  function refused(key: string) {
    const until = refusals.get(key);
    if (until === undefined) return false;
    if (until > Date.now()) return true;
    refusals.delete(key);
    return false;
  }
  function rememberRefusal(key: string, expires: number) {
    const now = Date.now();
    const until = Math.min(expires, now + BOOK_RANK_REFUSAL_MS);
    if (until <= now) return;
    if (!refusals.has(key) && refusals.size === BOOK_RANK_REFUSAL_ENTRIES)
      refusals.delete(refusals.keys().next().value!);
    refusals.set(key, until);
  }
  return async ({
    plan,
    registry,
    target,
    meaning,
    source,
    subjects,
    deadline,
    rankGrantHint,
    waitForRank,
    signal,
    resume,
    stockFirst,
  }) => {
    if (resume && stockFirst) return;
    const retained = resume ?? stockFirst?.rank;
    const stockRead = stockFirst ?? (resume?.queried.snapshot.kind === 'pit' ? resume : undefined);
    const index = discoveryIndexName(target.prefix, target.generation);
    const keyForReader = ({ boot, id, epoch, reader }: BookRankGrantHint) =>
      JSON.stringify([index, target.uuid, target.incarnation, boot, id, epoch, reader]);
    // This observation can only select the independent PIT path for a new visit.
    // A signed opening or continuation always verifies its own current authority.
    if (
      !retained &&
      (!receiver ||
        !lifetime ||
        (rankGrantHint !== undefined &&
          (rankGrantHint === null || rankGrantHint.expires <= deadline || refused(keyForReader(rankGrantHint)))))
    )
      return;
    if (
      !plan.filterDocument ||
      !plan.pageSize ||
      plan.pageSize > BOOK_RANK_WINDOW_LIMIT ||
      !hasLiteralBookRankKind(registry, meaning)
    )
      return;
    const readIdentities = source.readPublicFilterSubjectIdentities?.bind(source);
    const readAnchors = subjects.readBookAnchorsOnSnapshot?.bind(subjects);
    if (!readIdentities || !readAnchors) return;

    let keyword: string | undefined;
    let wordCount: NumericFilterRange | undefined;
    for (const clause of walkDiscoveryFilter(plan.filterDocument)) {
      if (!('statement' in clause)) continue;
      const { statement } = clause;
      if (statement.property === 'schema:keywords') {
        if (keyword !== undefined || !('in' in statement) || statement.in.length !== 1) return;
        keyword = statement.in[0];
      }
      if (statement.property === 'schema:wordCount') {
        if (wordCount !== undefined || !('range' in statement) || statement.range.type === 'time') return;
        wordCount = statement.range;
      }
    }
    if (!keyword || routeOf(keyword) === null || !wordCount) return;

    const requestedKeyword = keyword;
    const projection = { digest: meaning.digest, release: meaning.release };
    const compiled = compileDiscoveryConsumerCapture(plan, projection, registry);
    const requestCapture = JSON.stringify(tree(compiled.capture, 'value'));
    const targetArgs = [target.prefix, target.generation, target.uuid, target.incarnation, routeDigest, meaning.digest];
    const size = BOOK_RANK_WINDOW_LIMIT + 1;
    const keywordBasis = async (
      client: Pick<PoolClient, 'query'>,
      direct?: ReturnType<ReturnType<typeof prepareDirectIdentitySubjectScope>['decode']>,
    ) => {
      const scope =
        direct?.state === 'ready'
          ? direct
          : await readIdentitySubjectScope(client, requestedKeyword, { coLocatedHomes: true });
      return scope.state === 'ready' && scope.terminal === requestedKeyword && scope.count === 1 ? scope.basis : null;
    };
    if (
      retained &&
      (retained.queried.consumer.physicalTarget !== index || retained.queried.consumer.incarnation !== target.uuid)
    )
      return;

    // Only live first-page borrowers in this closed HTTP group can reuse a
    // stable opening. Cursor resumes and late visitors open independently.
    const groupedBorrower =
      stockFirst &&
      stockFirst.member.deadline === deadline &&
      stockFirst.group.length > 1 &&
      stockFirst.group.includes(stockFirst.member)
        ? stockFirst
        : undefined;
    const openingKey =
      groupedBorrower &&
      JSON.stringify([
        targetArgs,
        meaning.head,
        requestCapture,
        encode(groupedBorrower.rank.queried),
        groupedBorrower.rank.execution,
      ]);
    const previousOpening = groupedBorrower && stockOpenings.get(groupedBorrower.group);
    const sharedOpening =
      previousOpening &&
      previousOpening.key === openingKey &&
      Number(previousOpening.opening.stock.row.expiresAt) > Math.ceil(deadline)
        ? previousOpening.opening
        : undefined;

    // Only visits already opening this query can share its signed scorer. The
    // hint enrolls candidates; the exact live grant and Source parent qualify use.
    const cohort =
      !retained && rankGrantHint
        ? enroll(JSON.stringify([keyForReader(rankGrantHint), meaning.digest, meaning.head, requestCapture]))
        : undefined;
    async function loadOpening(client: PoolClient) {
      const stockStatement = stockRead
        ? prepareStockBookRankWindow(target.prefix, stockRead, requestCapture, deadline)
        : undefined;
      if (stockRead && !stockStatement) return;
      const dependencies = derive(projection, plan);
      const coverageArgs = [
        JSON.stringify(dependencies),
        [...publicFilterCoverageKeys(dependencies), PUBLIC_FILTER_ACCOUNT_DOMAIN].sort(),
      ];
      const parentValues = [...targetArgs, requestCapture, ...coverageArgs, meaning.head];
      const packet =
        stockStatement && (await readStockBookOpening(client, stockStatement, requestedKeyword, parentValues));
      const stock = packet?.stock;
      const saved =
        resume?.queried.snapshot.kind === 'prepared'
          ? await readCurrentBookRankWindow(client, resume, deadline)
          : undefined;
      const fresh = !retained && lifetime ? await readActiveBookRankGrant(client, target, lifetime) : undefined;
      if (retained ? !saved && !stock : !fresh || fresh.expires <= deadline) return;
      const readerKey = fresh ? keyForReader(fresh) : undefined;
      // A sealed grant or replaced scoring reader cannot serve another guarded query under this grant.
      if (readerKey && refused(readerKey)) return;
      const basis = await keywordBasis(client, packet?.scope);
      if (basis === null) {
        // A target merge can change keyword membership without changing the Book copies.
        if (retained) throw new ProblemError('search_restart_required');
        return;
      }
      if (
        stock?.keywordPruning &&
        (stock.keywordPruning.keyword !== requestedKeyword || stock.keywordPruning.basis !== basis)
      )
        throw new ProblemError('search_restart_required');
      let rank: { payload: string; key: string; readerKey: string } | undefined;
      if (fresh && readerKey) {
        // Bind a refusal to this grant, captured reader and the exact proposed wire request.
        const payload = JSON.stringify({
          query: {
            rezics_rank_guard: {
              limit: BOOK_RANK_WINDOW_LIMIT,
              index_uuid: target.uuid,
              reader: fresh.reader,
              rank: pruneBookKeywordCandidates(compiled.query, requestedKeyword),
            },
          },
          ...(compiled.matchEvidence && { highlight: compiled.matchEvidence.highlight }),
          size,
          sort: [{ _score: 'desc' }, { id: 'asc' }, { kind: 'asc' }, { identity: 'asc' }],
          track_total_hits: size,
          terminate_after: size,
        });
        const key = createHash('sha256')
          .update(
            JSON.stringify([
              ...targetArgs,
              meaning.head,
              fresh.boot,
              fresh.id,
              fresh.epoch,
              fresh.cut,
              requestCapture,
              payload,
            ]),
          )
          .digest('hex');
        if (refused(key)) return;
        rank = { payload, key, readerKey };
      }
      const binding = packet
        ? packet.binding
        : (
            await client.query<BookRankParent>({
              name: 'book_rank_first_parent_v2',
              text: readBookRankParentSql,
              values: parentValues,
            })
          ).rows[0];
      if (!binding) {
        if (retained) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
        return;
      }
      const predicate = JSON.parse(binding.predicate) as { keywords: string[] };
      if (predicate.keywords.length !== 1 || predicate.keywords[0] !== requestedKeyword) return;
      if (retained && (saved || stock)) {
        if (
          binding.registration !== (saved?.registration ?? stock?.row.registration) ||
          binding.consumer !== encode(retained.queried.consumer) ||
          (saved && bookRankParentDigest(binding.identity) !== saved.parentDigest)
        )
          return;
        const hits = resume && saved ? await readBookRankWindowHits(client, resume, saved) : stock!.hits;
        return { binding, coverageArgs, basis, saved, stock, hits };
      }
      if (!fresh || !rank || binding.registration !== fresh.registration || binding.definition !== fresh.definition)
        return;
      return { binding, coverageArgs, basis, fresh, rank };
    }
    if (sharedOpening) {
      signal?.throwIfAborted();
      if (deadline <= Date.now()) throw new ProblemError('deadline_exceeded');
    }
    const opened =
      sharedOpening ??
      (await withBoundedReadOnlyTransaction(pool, deadline, loadOpening).finally(() => cohort?.leave()));
    if (!opened) return;
    const { binding, coverageArgs, basis, fresh, rank, saved, stock } = opened;
    const consumer = decode<PublicFilterConsumer>(binding.consumer);
    if (
      consumer.physicalTarget !== index ||
      consumer.incarnation !== target.uuid ||
      consumer.readDefinition !== binding.definition ||
      consumer.meaningDigest !== meaning.digest
    )
      return;

    // An unchanged exact copy already owns the saved rank. Inspect change history only after that cut moves.
    const stableCut =
      saved?.stableCut ??
      (stock && isDeepStrictEqual(stock.row.currentCut, stock.row.originalCut) ? stock.row.originalCut : undefined);
    const readRetainedCut = (queried: BookRankWindowCursor['queried'], scoped: boolean) =>
      readDiscoveryBookRankDelta({
        queried,
        target,
        registry,
        capture: plan,
        requestCapture,
        meaning: projection,
        remainingInputs: 160,
        retainedWindow: !stock,
        scoped,
        reserve() {},
        read: (statement, values) =>
          withBoundedReadConnection(pool, deadline, (client) => client.query({ ...statement, values })),
        search: {
          ...search,
          request: (method, path, body, options) =>
            search.request(method, path, body, {
              ...options,
              timeoutMs: Math.max(1, deadline - Date.now()),
            }),
        },
      });
    const scoped = saved?.globalCutUnavailable === true || stock?.row.originalCut.scope === true;
    const currentCut = retained && !stableCut ? await readRetainedCut(retained.queried, scoped) : undefined;
    if (currentCut?.status === 'changed') throw new ProblemError('search_restart_required');
    if (currentCut?.status === 'unproven')
      throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
    const confirmedRetainedCut = (delta: typeof currentCut) =>
      (delta && 'cuts' in delta ? delta.cuts?.current : undefined) ??
      (delta?.status === 'stable' ? stock?.row.originalCut : undefined);
    const openingCut = stableCut ?? confirmedRetainedCut(currentCut);

    // The native guard must bound the complete raw ranked window before scoring.
    let receipt: SignedRankResult | undefined;
    let hits: readonly DiscoveryEngineHit[];
    if (fresh && rank && receiver) {
      const dispatchRank = async (
        published?: PromiseWithResolvers<SignedRankResult | undefined>,
      ): Promise<SignedRankResult | undefined> => {
        const attempt = randomUUID();
        const receive = async (): Promise<SignedRankResult | undefined> => {
          try {
            const response = await receiver.rank(
              {
                boot: fresh.boot,
                id: fresh.id,
                epoch: fresh.epoch,
                index,
                attempt,
                expires: Math.min(deadline, fresh.expires, Date.now() + 5_000),
                payload: rank.payload,
              },
              { deadline, ...(signal && { signal }) },
            );
            return { attempt, requestDigest: response.requestDigest, body: response.body as BookRankHitBody };
          } catch (error) {
            if (error instanceof BookRankWindowError || error instanceof BookRankGrantChangedError) {
              const sameGrantRefused =
                error instanceof BookRankReaderChangedError || error instanceof BookRankGrantChangedError;
              rememberRefusal(sameGrantRefused ? rank.readerKey : rank.key, fresh.expires);
              return;
            }
            if (error instanceof BookRankCapacityError) return;
            throw error;
          }
        };
        const dispatch = () => {
          const result = receive();
          // Every waiter owns its return. The leader's reacquisition cannot block
          // a follower waiting under its own permit for the same engine response.
          published?.resolve(result);
          return result;
        };
        try {
          return await (waitForRank ? waitForRank(dispatch, { reserveReturn: true }) : dispatch());
        } catch (error) {
          published?.reject(error);
          throw error;
        }
      };
      const owner = JSON.stringify([rank.key, binding.identity, binding.parent]);
      const shared = cohort?.group.dispatch;
      if (shared?.binding === owner) {
        const follow = () => waitForSharedRank(shared.result, deadline, signal);
        try {
          receipt = await (waitForRank ? waitForRank(follow, { reserveReturn: true }) : follow());
        } catch {
          if (deadline <= Date.now()) throw new ProblemError('deadline_exceeded');
          signal?.throwIfAborted();
          // A different visit's failed transport cannot settle this live original.
          receipt = await dispatchRank();
        }
      } else {
        cohort?.seal();
        const published =
          cohort && !shared && cohort.group.members > 1
            ? Promise.withResolvers<SignedRankResult | undefined>()
            : undefined;
        if (cohort && published) {
          cohort.group.dispatch = { binding: owner, result: published.promise };
          void published.promise.catch(() => {});
        }
        receipt = await dispatchRank(published);
      }
      if (!receipt) return;
      const { body } = receipt;
      assertCompleteSearch(body);
      hits = readProjectedDiscoveryHits(body, registry, index, {
        size,
        sort: 'relevance',
        ...(compiled.matchEvidence && { matchEvidence: compiled.matchEvidence }),
      });
      const total = body.hits.total;
      if (
        body._shards.total !== 1 ||
        body._shards.skipped !== 0 ||
        body.terminated_early ||
        total?.relation !== 'eq' ||
        total.value !== hits.length ||
        hits.length > BOOK_RANK_WINDOW_LIMIT ||
        hits.some(({ key }) => key.owner !== 'semantic' || key.kind !== 'schema:Book')
      )
        throw new ProblemError('search_restart_required');
    } else {
      hits = opened.hits!;
    }

    const raw = hits.map(({ key }) => ({ id: key.id, route: key.route }));
    const originals = new Set(raw.map(({ id }) => id));
    if (originals.size !== raw.length) throw new ProblemError('search_restart_required');
    const ids = [...originals];
    let bookTerms: NonNullable<DiscoveryEngineResult['bookTerms']> = new Map();
    if (ids.length) {
      const observed = await readIdentities({
        subjects: ids,
        meaning: projection,
        context: { deadline },
        inputLimit: Math.min(200, 6 * size + 3),
        bookTerms: true,
        bookKeyword: { value: keyword, wordCount },
      });
      if (observed.status !== 'observed' || !observed.bookTerms || observed.rows.length !== ids.length)
        throw new ProblemError('index_not_ready');
      const byId = new Map(observed.rows.map((row) => [row.subject, row]));
      for (const { key, revision } of hits) {
        const row = byId.get(key.id);
        if (
          !row ||
          row.terminal !== key.id ||
          row.partition !== partitionOf(key.route) ||
          row.currentRelease !== meaning.digest ||
          row.securityRevision !== revision
        )
          throw new ProblemError('search_restart_required');
      }
      bookTerms = observed.bookTerms;
    }

    let retainsRank = false;
    return {
      hits,
      bookTerms,
      consumer,
      physicalTarget: index,
      incarnation: target.uuid,
      retain(consumed) {
        if (!Number.isInteger(consumed) || consumed <= (resume?.consumed ?? 0) || consumed >= hits.length)
          throw new ProblemError('search_restart_required');
        if (retained) return { ...retained, consumed };
        if (!receipt) throw new ProblemError('search_restart_required');
        const window = (receipt.retained ??= { cursor: newBookRankWindowCursor(consumer, 0) });
        retainsRank = true;
        return { ...window.cursor, consumed };
      },
      async finish(check) {
        async function closeCurrent(client: PoolClient, confirmedCut: typeof openingCut) {
          // PostgreSQL produced these exact typed JSON values when it validated this request.
          const parentValues = [
            ...targetArgs,
            binding.domain,
            binding.predicate,
            ...coverageArgs,
            JSON.stringify(raw),
            meaning.head,
            binding.parent,
          ];
          if (stockRead && stock && confirmedCut) {
            const rank = stockBookRankWindowProof(
              target.prefix,
              stockRead,
              requestCapture,
              stock.row,
              confirmedCut,
              deadline,
            );
            if (!rank) throw new ProblemError('search_restart_required');
            const status = await closeStockBookRank(client, rank, requestedKeyword, basis, parentValues, ids.length);
            if (status === 'settled_cut_moved') return false;
            if (status !== 'current') throw new ProblemError('search_restart_required');
          } else {
            const rankCurrent = resume
              ? saved &&
                confirmedCut &&
                (await bookRankWindowCutCurrent(client, {
                  cursor: resume,
                  window: saved,
                  capture: requestCapture,
                  current: confirmedCut,
                  deadline,
                }))
              : fresh && (await bookRankGrantCurrentForDisclosure(client, fresh, fresh.erasureRevision));
            if (!rankCurrent || (await keywordBasis(client)) !== basis)
              throw new ProblemError('search_restart_required');
            const {
              rows: [proof],
            } = await client.query<BookRankCoverage>({
              name: 'book_rank_first_final_v2',
              text: closeBookRankParentSql,
              values: parentValues,
            });
            if (!coveredBookRank(proof, ids.length)) throw new ProblemError('search_restart_required');
          }

          let anchorsConfirmed = false;
          let staleCard: BookCardPresentationStale | undefined;
          try {
            await check(
              client,
              (terms, confirmed) => {
                if (
                  terms === bookTerms &&
                  confirmed.length === ids.length &&
                  new Set(confirmed).size === ids.length &&
                  confirmed.every((id) => originals.has(id))
                )
                  anchorsConfirmed = true;
              },
              // The native parent has checked this exact activation on the closing snapshot.
              { digest: meaning.digest, head: meaning.head },
              {
                keyword: requestedKeyword,
                current: (snapshot) => (snapshot === client ? basis : undefined),
              },
            );
          } catch (error) {
            if (!(error instanceof BookCardPresentationStale)) throw error;
            staleCard = error;
          }

          if (ids.length && !anchorsConfirmed) {
            const positions = new Map<number, BookSourcePosition>();
            for (const [home, terms] of bookTerms) {
              if (terms.epoch === undefined) throw new ProblemError('search_restart_required');
              positions.set(home, { epoch: terms.epoch, position: terms.position });
            }
            if (raw.some(({ route }) => !positions.has(partitionOf(route))))
              throw new ProblemError('search_restart_required');
            const anchors = await readAnchors(client, ids, deadline, positions);
            for (const [home, originals] of bookTerms) {
              const current = anchors.get(home);
              const expected = new Map(originals.subjects.map((row) => [row.id, row]));
              const keys = raw.filter(({ route }) => partitionOf(route) === home).map(({ id }) => id);
              if (!current || !matchesSourceAnchorPosition(current, originals.position, positions.get(home)))
                throw new ProblemError('search_restart_required');
              const verified = validateRequestSourceAnchors(current, home, keys);
              if (verified.size !== keys.length) throw new ProblemError('search_restart_required');
              for (const row of verified.values()) {
                const original = expected.get(row.id);
                if (
                  !original ||
                  row.visibility !== original.visibility ||
                  row.redirect !== original.redirect ||
                  row.securityRevision !== original.securityRevision ||
                  row.type !== original.type
                )
                  throw new ProblemError('search_restart_required');
              }
            }
          }
          if (staleCard) throw staleCard;
          return true;
        }
        const closedOnOpening = await withBoundedReadOnlyTransaction(pool, deadline, (client) =>
          closeCurrent(client, openingCut),
        );
        if (!closedOnOpening) {
          if (!retained || !stock) throw new ProblemError('search_restart_required');
          if (sharedOpening && groupedBorrower && stockOpenings.get(groupedBorrower.group)?.opening === sharedOpening)
            stockOpenings.delete(groupedBorrower.group);
          signal?.throwIfAborted();
          if (deadline <= Date.now()) throw new ProblemError('deadline_exceeded');
          // A settled late change can use the ordinary bounded history and exact engine proof.
          // The new FINAL still reads all independent disclosure evidence on its own snapshot.
          const refreshed = confirmedRetainedCut(
            await readRetainedCut(retained.queried, scoped || openingCut?.scope === true),
          );
          if (
            !refreshed ||
            !(await withBoundedReadOnlyTransaction(pool, deadline, (client) => closeCurrent(client, refreshed)))
          )
            throw new ProblemError('search_restart_required');
        }
        if (closedOnOpening && groupedBorrower && openingKey && !sharedOpening && stock && stableCut && opened.hits) {
          stockOpenings.set(groupedBorrower.group, {
            key: openingKey,
            opening: { binding, coverageArgs, basis, stock, hits: opened.hits },
          });
        }
        if (!retainsRank) return;
        const window = receipt?.retained;
        if (!window || !fresh || !receipt) throw new ProblemError('search_restart_required');
        if (window.written) return waitForSharedRank(window.written, deadline, signal);
        // The first eligible finisher owns adoption through settlement. A lost
        // acknowledgement cannot authorize another write of the same attempt.
        window.written = adoptBookRankWindow(pool, {
          cursor: window.cursor,
          grant: fresh,
          prefix: target.prefix,
          attempt: receipt.attempt,
          requestDigest: receipt.requestDigest,
          parentDigest: bookRankParentDigest(binding.identity),
          hits,
          deadline,
        });
        await window.written;
      },
    };
  };
}

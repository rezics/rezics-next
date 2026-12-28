import {
  lockDiscoveryGenerationSession,
  lockDiscoveryHomeSession,
  tryLockDiscoveryHomeSessions,
} from './discovery-physical-admission.ts';
import {
  retainDiscoveryCopyIntent,
  retainFreshDiscoveryBooks,
  settleDiscoveryBookCopyGroups,
  settleDiscoveryBookCopyIntents,
  settleDiscoveryBookWithdrawal,
  settleDiscoveryCopyIntent,
  type BookCopySettlement,
} from './discovery-copy-intent.ts';
import {
  createBookBirthAdmission,
  type BookBirthAdmission,
  type BookBirthDisposition,
  type BookBirthWrite,
} from './discovery-book-dispatch.ts';
import { discoveryBookRankFilter, type BookRankFilter } from './discovery-book-rank-filter.ts';
import { bookBirthAnalysisFor } from './book-birth-analysis.ts';
import { indexedBookTerms } from './book-rank-terms.ts';
import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import { withConnection, discardConnection } from '../database/pool.ts';
import { isPostgresServerError, isPostgresTransactionAbort } from '../database/bounded-read-lifetime.ts';
import { awaitRelayTransport } from '../events/relay-transport.ts';
import { settleRelayInputs } from '../events/relay-inputs.ts';
import { isScheduledRelay } from '../events/scheduled-checkpoints.ts';
import { createBookIndexSourceAdmission, readCreditIndexSnapshot } from './credit-index.ts';
import {
  advanceCreditPosition,
  completeDiscoveryCredits,
  requiresCreditAdvance,
  type CreditConflict,
} from './discovery-credit-replay.ts';
import { noEffect, runCommand } from '../command/command.ts';
import { activeRelease } from '../semantic/definitions.ts';
import type { Release } from '@rezics/definitions';
import { redriveAccountDiscovery } from '../access/account-discovery-work.ts';
import {
  readAccountDiscoveryBindings,
  readErasureStatus,
  recordLateErasureItem,
  resolveLateErasureItem,
} from './native-bindings.ts';
import type { DiscoveryIndexAction, DiscoveryKey, DiscoveryOwnerAdapterSlots, DiscoveryRegistry } from './discovery.ts';
import type { SubjectListingSource } from './source.ts';
import { SearchUnavailableError, type OpenSearch, type SearchRequestOptions } from './opensearch.ts';
import { createNativeDiscoveryRegistry } from './discovery-hydration.ts';
import {
  DISCOVERY_FORMAT_MAPPING_FIELDS,
  discoveryBulkBody,
  discoveryDocumentActions,
  discoveryDocumentId,
  hasDiscoveryDocumentFormat,
  parseDiscoveryDocumentId,
  parseDiscoveryDocumentKey,
  secondScopeDiscoveryDocumentActions,
  type AnyDiscoveryIndexAction,
  type DiscoveryDocumentKey,
  type SecondScopeDiscoveryIndexAction,
} from './discovery-documents.ts';
import {
  currentDiscoveryAliasMatches,
  discoveryIndexName,
  discoveryPhysicalTargetMatches,
  matchDiscoveryPhysicalTarget,
  requireDiscoveryIndexFormat,
} from './indices.ts';
import { createDiscoveryBookRefresh, DISCOVERY_BOOK_REFRESH_SPACING_MS } from './discovery-book-visibility.ts';
import {
  writeDiscoveryActions,
  writeDiscoveryBookBirthItems,
  IndexWriteError,
  type BookWriteCoordinates,
  validateRefreshResponse,
  validateDiscoveryWriteReceipt,
  verifyDiscoveryBookBirthGroups,
  verifyDiscoveryBookBirthVisibility,
} from './write-actions.ts';
import { validateObservation } from './indexer.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import {
  MAX_ACCOUNT_DISCOVERY_BATCH,
  discoveryPartition,
  type AccountDiscoverySource,
  type AccountFrontier,
  type AccountPage,
  type AccountSnapshot,
  type IndexedAccount,
} from './discovery.ts';
import { DISCOVERY_DOCUMENT_FORMAT } from './discovery.ts';
import { reviewDiscoveryDocument } from './review-discovery.ts';
import { assertDiscoveryCapabilityBinding } from './discovery-capability.ts';
import { DiscoveryProducerCoverageError } from './discovery-errors.ts';
import type { DiscoveryMetadataKind, DiscoveryMetadataProducers, DiscoveryOmittedKind } from './index.ts';
import type { ReviewDiscoveryRefresh } from '../content/index.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { batchCreditDependentLookups } from './credit-dependent-batch.ts';
import { CreditDependentRun, SEMANTIC_PROJECTION_CHUNK, type CreditDependents } from './credit-dependent-run.ts';
import type { SubjectSource } from './source.ts';

const MAX_NATIVE_REVISION = 9_223_372_036_854_775_807n;
const MAX_EXTERNAL_VERSION = MAX_NATIVE_REVISION;

/** A creator change selects works citing it; a release activation selects works with any stale release stamp. */
export type CreditDependentQuery = { creators: readonly string[] } | { staleRelease: string };

function chunksOf<T>(values: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(values.length / size) }, (_, index) =>
    values.slice(index * size, index * size + size),
  );
}

function creditDependentClause(query: CreditDependentQuery, creators: readonly string[]): Record<string, unknown> {
  return {
    nested: {
      path: 'credited_names',
      query:
        'creators' in query
          ? { terms: { 'credited_names.targetId': creators } }
          : { bool: { must_not: [{ term: { 'credited_names.release': query.staleRelease } }] } },
    },
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function partitionNumber(partition: number): void {
  if (!Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
    throw new RangeError('Invalid discovery partition');
}

function keys(partition: number, ids: readonly string[]): string[] {
  partitionNumber(partition);
  if (ids.length > MAX_ACCOUNT_DISCOVERY_BATCH) throw new RangeError('Account discovery accepts at most 100 ids');
  for (const id of ids) {
    if (discoveryPartition(id) !== partition) throw new RangeError('Account discovery key is outside its partition');
  }
  return [...new Set(ids)];
}

function position(value: unknown, obligation: bigint): bigint {
  if (
    typeof obligation !== 'bigint' ||
    obligation < 0n ||
    obligation > MAX_EXTERNAL_VERSION ||
    typeof value !== 'bigint' ||
    value < obligation ||
    value < 0n ||
    value > MAX_EXTERNAL_VERSION
  )
    throw new TypeError('Account snapshot position must cover the batch within the external version domain');
  return value;
}

function account(value: unknown, partition: number): IndexedAccount {
  if (
    !record(value) ||
    typeof value.id !== 'string' ||
    discoveryPartition(value.id) !== partition ||
    (value.accountKind !== 'actor' && value.accountKind !== 'organization') ||
    (value.handle !== null && (typeof value.handle !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value.handle))) ||
    (value.displayName !== null && typeof value.displayName !== 'string') ||
    typeof value.revision !== 'bigint' ||
    value.revision < 1n ||
    value.revision > MAX_NATIVE_REVISION
  )
    throw new TypeError('Invalid native Account discovery row');
  return {
    id: value.id,
    accountKind: value.accountKind,
    handle: value.handle,
    displayName: value.displayName,
    revision: value.revision,
  };
}

/** Admit the whole native chunk before sort preparation or engine I/O; omission means keyed deletion. */
export function validateAccountSnapshot(
  value: unknown,
  partition: number,
  ids: readonly string[],
  atLeast: bigint,
): AccountSnapshot {
  const requested = new Set(keys(partition, ids));
  if (
    !record(value) ||
    value.partition !== partition ||
    !Array.isArray(value.accounts) ||
    value.accounts.length > requested.size
  )
    throw new TypeError('Account snapshot must contain unique requested rows in the requested partition');
  const observed = position(value.position, atLeast);
  if (requested.size > 0 && observed === 0n) throw new TypeError('Account write version must be positive');
  const seen = new Set<string>();
  const accounts = value.accounts.map((row) => {
    const current = account(row, partition);
    if (!requested.has(current.id) || seen.has(current.id)) throw new TypeError('Unrequested or duplicate Account row');
    seen.add(current.id);
    return current;
  });
  return { partition, position: observed, accounts };
}

function frontier(value: unknown, partition: number): AccountFrontier {
  if (
    !record(value) ||
    typeof value.id !== 'string' ||
    typeof value.route !== 'number' ||
    routeOf(value.id) !== value.route ||
    discoveryPartition(value.id) !== partition
  )
    throw new TypeError('Invalid Account population frontier');
  return { route: value.route, id: value.id };
}

function compare(a: AccountFrontier, b: AccountFrontier): number {
  return a.route - b.route || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Native keyset order/exhaustion is retained even when the exact claim produces a null handle. */
export function validateAccountPage(
  value: unknown,
  partition: number,
  after: AccountFrontier | null,
  limit: number,
): AccountPage {
  partitionNumber(partition);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ACCOUNT_DISCOVERY_BATCH)
    throw new RangeError('Account population page limit must be from 1 to 100');
  let previous = after === null ? null : frontier(after, partition);
  if (
    !record(value) ||
    value.partition !== partition ||
    !Array.isArray(value.accounts) ||
    value.accounts.length > limit
  )
    throw new TypeError('Invalid Account population page');
  const observed = position(value.position, 0n);
  const accounts = value.accounts.map((row) => {
    const current = account(row, partition);
    const key = frontier({ route: routeOf(current.id), id: current.id }, partition);
    if (previous !== null && compare(previous, key) >= 0) throw new TypeError('Account population keys must advance');
    previous = key;
    return current;
  });
  if (accounts.length > 0 && observed === 0n) throw new TypeError('Account write version must be positive');
  const next = value.next === null ? null : frontier(value.next, partition);
  if (next !== null && (accounts.length !== limit || previous === null || compare(previous, next) !== 0))
    throw new TypeError('Account population continuation must identify the last full-page key');
  return { partition, position: observed, accounts, next };
}

export type DiscoveryCensus = {
  partition: number;
  position: bigint;
  subjects: number;
  accounts: number;
};

/** Both owners must observe the same native cut. These values never supply KindCountEvidence. */
export async function readDiscoveryCensus(
  subjects: SubjectSource,
  accounts: AccountDiscoverySource,
  partition: number,
): Promise<DiscoveryCensus> {
  partitionNumber(partition);
  const subject = await subjects.count(partition);
  const account = await accounts.count(partition);
  const valid = (value: unknown): value is { position: bigint; count: number } =>
    record(value) &&
    typeof value.position === 'bigint' &&
    value.position >= 0n &&
    value.position <= MAX_NATIVE_REVISION &&
    typeof value.count === 'number' &&
    Number.isSafeInteger(value.count) &&
    value.count >= 0;
  if (!valid(subject) || !valid(account) || account.partition !== partition)
    throw new TypeError('Both native discovery censuses are required');
  if (subject.position !== account.position) throw new Error('Discovery census observations moved; reconcile again');
  return { partition, position: subject.position, subjects: subject.count, accounts: account.count };
}

/** The production registry uses each owner's real current-summary reader. No summary is indexed. */
export async function nativeDiscoveryRegistry(
  pool: Pool,
  routeKey: Uint8Array,
  subjects: SubjectSource,
  options?: {
    release?: Release;
    languages?: readonly string[];
    accountContext?: true | 'verified-agent';
    ownerAdapters?: DiscoveryOwnerAdapterSlots;
    accounts?: AccountDiscoverySource;
    omittedKinds?: readonly DiscoveryOmittedKind[];
  },
) {
  const release = options?.release ?? (await activeRelease(pool))?.release;
  if (!release) throw new Error('Discovery requires an active definition release');
  return createNativeDiscoveryRegistry({
    pool,
    routeKey,
    release,
    languages: options?.languages ?? [],
    ...(options?.accountContext ? { accountContext: options.accountContext } : {}),
    semantic: {
      source: subjects,
      icons: Object.fromEntries(Object.keys(release.types).map((kind) => [kind, 'file-text'])),
    },
    accounts: {
      ...(options?.accounts ? { source: options.accounts } : {}),
      labels: { en: 'Accounts' },
      icon: 'user-round',
    },
    ...(options?.ownerAdapters ? { ownerAdapters: options.ownerAdapters } : {}),
    ...(options?.omittedKinds ? { omittedKinds: options.omittedKinds } : {}),
  });
}

export type DiscoveryTarget = { prefix: string; generation: number; uuid: string; incarnation: string };
export type DiscoveryProjection = ReturnType<typeof createDiscoveryProjection>;
export type DiscoveryProjectionContext = Readonly<{ deadline: number; signal?: AbortSignal }>;

function projectionRemaining(context: DiscoveryProjectionContext): number {
  if (!Number.isFinite(context.deadline)) throw new TypeError('Invalid discovery projection deadline');
  context.signal?.throwIfAborted();
  const milliseconds = context.deadline - Date.now();
  if (milliseconds <= 0) throw new SearchUnavailableError('Discovery projection deadline expired');
  return Math.max(1, Math.floor(milliseconds));
}

/** Keep the native transport's terminal promise, including response-body cancellation, under publisher custody. */
function projectionSearch(search: OpenSearch, context?: DiscoveryProjectionContext): OpenSearch {
  // Existing population, repair and erasure callers retain their configured transport defaults.
  if (!context) return search;
  projectionRemaining(context);
  const admitted = context;
  async function dispatch<T>(
    send: (options: SearchRequestOptions) => Promise<T>,
    options?: SearchRequestOptions,
  ): Promise<T> {
    const milliseconds = projectionRemaining(admitted);
    options?.signal?.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort(admitted.signal?.aborted ? admitted.signal.reason : options?.signal?.reason);
    admitted.signal?.addEventListener('abort', abort, { once: true });
    options?.signal?.addEventListener('abort', abort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expire = () => {
      const left = admitted.deadline - Date.now();
      if (left > 0) timer = setTimeout(expire, Math.max(1, Math.ceil(left)));
      else controller.abort(new SearchUnavailableError('Discovery projection deadline expired'));
    };
    timer = setTimeout(expire, Math.max(1, Math.ceil(admitted.deadline - Date.now())));
    try {
      const value = await send({
        ...options,
        // An absent timeout belongs to the configured transport. The signal supplies the absolute ceiling.
        ...(options?.timeoutMs === undefined ? {} : { timeoutMs: Math.min(options.timeoutMs, milliseconds) }),
        signal: controller.signal,
      });
      projectionRemaining(admitted);
      controller.signal.throwIfAborted();
      return value;
    } finally {
      clearTimeout(timer);
      admitted.signal?.removeEventListener('abort', abort);
      options?.signal?.removeEventListener('abort', abort);
    }
  }
  return {
    request<T>(
      method: Parameters<OpenSearch['request']>[0],
      path: string,
      body?: unknown,
      options?: SearchRequestOptions,
    ) {
      return dispatch((options) => search.request<T>(method, path, body, options), options);
    },
    bulk<T>(lines: readonly unknown[], options?: Parameters<OpenSearch['bulk']>[1]) {
      return dispatch((options) => search.bulk<T>(lines, options), options);
    },
    ...(search.bulkRaw
      ? {
          bulkRaw<T>(body: string, options?: Parameters<NonNullable<OpenSearch['bulkRaw']>>[1]) {
            return dispatch((options) => search.bulkRaw!<T>(body, options), options);
          },
        }
      : {}),
    ...(search.verifyRefreshedSource
      ? {
          verifyRefreshedSource: (
            ...[expected, options]: Parameters<NonNullable<OpenSearch['verifyRefreshedSource']>>
          ) => dispatch((options) => search.verifyRefreshedSource!(expected, options), options),
        }
      : {}),
  };
}

type HeldDiscoveryTarget = {
  client: PoolClient;
  index: string;
  acknowledge(): Promise<void>;
  context?: DiscoveryProjectionContext;
};

export class DiscoveryPhysicalTargetChangedError extends Error {
  constructor() {
    super('Discovery physical incarnation is no longer writable');
    this.name = 'DiscoveryPhysicalTargetChangedError';
  }
}

/** Native mixed identity is its allocation incarnation AND engine UUID, never a Subject writer alias. */
export async function readDiscoveryWriterPhysicalTarget(pool: Pick<Pool, 'query'>, search: OpenSearch, index: string) {
  const match = /^(.*)discovery-g([1-9][0-9]*)$/.exec(index);
  if (!match || discoveryIndexName(match[1]!, Number(match[2])) !== index)
    throw new TypeError('Discovery repair requires an actual physical mixed generation');
  const row = (
    await pool.query<{ index_uuid: string; incarnation: string }>(
      `SELECT index_uuid,incarnation::text FROM search.discovery_generation
     WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND state IN ('populating','replaying','reconciling','ready','active','retiring')`,
      [match[1], match[2]],
    )
  ).rows[0];
  const writeAlias = `${index}-write`;
  const response = await search.request('GET', `/${index}`, undefined, {
    query: {
      filter_path: `*.settings.index.uuid,${DISCOVERY_FORMAT_MAPPING_FIELDS},*.aliases.${writeAlias},error,status`,
    },
  });
  const native = record(response.body) ? response.body[index] : undefined;
  const settings = record(native) && record(native.settings) ? native.settings.index : undefined;
  const mapping = record(native) && record(native.mappings) ? native.mappings : undefined;
  const mappings = record(mapping) ? mapping._meta : undefined;
  const alias = record(native) && record(native.aliases) ? native.aliases[writeAlias] : undefined;
  if (
    !row?.index_uuid ||
    response.status !== 200 ||
    !record(response.body) ||
    Object.keys(response.body).length !== 1 ||
    !record(settings) ||
    settings.uuid !== row.index_uuid ||
    !record(mappings) ||
    mappings.incarnation !== row.incarnation ||
    !hasDiscoveryDocumentFormat(mapping) ||
    !record(alias) ||
    alias.is_write_index !== true ||
    Object.keys(alias).length !== 1
  )
    throw new Error('Native discovery repair allocation is unavailable');
  return { incarnation: row.index_uuid, allocation: row.incarnation, writeAlias };
}

type DiscoveryWriteEffect<Action extends AnyDiscoveryIndexAction, Key extends DiscoveryDocumentKey> = Readonly<{
  key: Key;
  action: Action;
  winner: unknown;
  evidence: Readonly<{ kind: 'bulk'; bulk: unknown }> | Readonly<{ kind: 'recovered'; refresh: unknown }>;
}>;
export type DiscoveryRepairEffect = DiscoveryWriteEffect<DiscoveryIndexAction, DiscoveryKey>;

/** Search visibility belongs to the exact keyed winner; copy settlement is insufficient. */
async function readDiscoveryWinner(search: OpenSearch, index: string, action: AnyDiscoveryIndexAction) {
  const response = await search.request(
    'POST',
    `/${index}/_search`,
    {
      size: 1,
      version: true,
      track_total_hits: false,
      query: { ids: { values: [action.id] } },
    },
    { query: { allow_partial_search_results: false } },
  );
  if (response.status !== 200) throw new Error('Native discovery repair winner is unavailable');
  return response.body;
}

export async function readDiscoveryRepairWinner(search: OpenSearch, index: string, action: AnyDiscoveryIndexAction) {
  const body = await readDiscoveryWinner(search, index, action);
  validateDiscoveryRepairWinner(index, action, body);
  return body;
}

/** The original search-visible winner remains part of the retained native repair provenance. */
export function validateDiscoveryRepairWinner(index: string, action: AnyDiscoveryIndexAction, body: unknown) {
  const hit = discoveryWinnerHit(index, action, body);
  if (action.op === 'index' && !isDeepStrictEqual(hit?._source, action.document))
    throw new Error('Native discovery repair winner changed or is not visible');
}

function discoveryWinnerHit(
  index: string,
  action: AnyDiscoveryIndexAction,
  body: unknown,
): Record<string, unknown> | undefined {
  assertCompleteSearch(body);
  const hits = record(body) && record(body.hits) ? body.hits.hits : undefined;
  if (
    !Array.isArray(hits) ||
    (action.op === 'delete'
      ? hits.length !== 0
      : hits.length !== 1 ||
        !record(hits[0]) ||
        hits[0]._id !== action.id ||
        hits[0]._index !== index ||
        String(hits[0]._version) !== action.version.toString())
  )
    throw new Error('Native discovery repair winner changed or is not visible');
  return hits[0];
}

/** Session custody spans the external effect, but no database transaction/row lock does. */
export function withDiscoveryTarget<T>(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryTarget,
  work: (client: PoolClient, index: string) => Promise<T>,
  purge = false,
  context?: DiscoveryProjectionContext,
): Promise<T> {
  return withPhysicalDiscoveryTarget(pool, search, target, work, purge, context);
}

class DiscoveryBookHomesBusy extends Error {}

function bookSettlementChanged(copyCount: number): SearchUnavailableError {
  return new SearchUnavailableError(
    copyCount > 1
      ? 'Discovery Book copy changed before settlement'
      : 'Discovery write intent changed before settlement',
  );
}

type DiscoveryWriterHomes = number | { homes: number[]; allowPartial?: true };

type DiscoveryTargetWork<T> = (
  client: PoolClient,
  index: string,
  oneServingCopy: boolean,
  heldHomes?: readonly number[],
  active?: boolean,
) => Promise<T>;

async function withPhysicalDiscoveryTarget<T>(
  pool: Pool,
  search: OpenSearch,
  target: DiscoveryTarget,
  work: DiscoveryTargetWork<T> | { settle: DiscoveryTargetWork<T> },
  purge: boolean,
  context?: DiscoveryProjectionContext,
  writerHomes?: DiscoveryWriterHomes,
  servingCopies?: true,
  afterPhysicalCheck?: (client: PoolClient, value: T) => Promise<void>,
): Promise<T> {
  const index = discoveryIndexName(target.prefix, target.generation);
  const transport = projectionSearch(search, context);
  const ordinaryHome = typeof writerHomes === 'number' ? writerHomes : undefined;
  return withConnection(pool, async (client) => {
    if (context) projectionRemaining(context);
    const values = ordinaryHome === undefined ? [index] : [index, ordinaryHome];
    let group: Awaited<ReturnType<typeof tryLockDiscoveryHomeSessions>>;
    try {
      // Queue same-home writers before they acquire shared generation custody. The two-int home
      // keyspace is disjoint from the existing bigint generation fence used by erasure and retirement.
      if (typeof writerHomes === 'object')
        group = await tryLockDiscoveryHomeSessions(client, index, writerHomes.homes, writerHomes.allowPartial);
      else
        await client.query(
          ordinaryHome === undefined ? lockDiscoveryGenerationSession : lockDiscoveryHomeSession,
          values,
        );
    } catch (error) {
      // The server may already hold one or both session locks after a lost response.
      discardConnection(client, error instanceof Error ? error : new Error(String(error)));
      throw error;
    }
    if (typeof writerHomes === 'object' && !group) throw new DiscoveryBookHomesBusy();
    try {
      if (context) projectionRemaining(context);
      // Both owners observe the admitted allocation under writer custody.
      // Drain the ordinary writer's independent reads before releasing that custody.
      const [allocation, physical] = await Promise.allSettled([
        client.query<{ index_uuid: string; incarnation: string; state: string; book_retained: boolean }>(
          `SELECT index_uuid,incarnation::text,state,
             CASE WHEN state='retiring' AND NOT $3::boolean
               THEN search.discovery_book_view_bound(prefix,generation,index_uuid,incarnation)
               ELSE false END AS book_retained
           FROM search.discovery_generation
           WHERE partition_no=0 AND prefix=$1 AND generation=$2`,
          [target.prefix, target.generation, purge],
        ),
        writerHomes === undefined || typeof work !== 'function'
          ? undefined
          : matchDiscoveryPhysicalTarget(transport, target, 'current', servingCopies),
      ]);
      if (allocation.status === 'rejected') throw allocation.reason;
      const [row] = allocation.value.rows;
      if (
        !row ||
        row.index_uuid !== target.uuid ||
        row.incarnation !== target.incarnation ||
        row.state === 'retired' ||
        row.state === 'allocated' ||
        (!purge && (row.state === 'quarantined' || (row.state === 'retiring' && row.book_retained !== true)))
      )
        throw new DiscoveryPhysicalTargetChangedError();
      if (physical.status === 'rejected') throw physical.reason;
      const matched =
        physical.value === undefined
          ? await matchDiscoveryPhysicalTarget(
              transport,
              target,
              'current',
              typeof work === 'function' ? undefined : servingCopies,
            )
          : physical.value;
      if (!matched) throw new DiscoveryPhysicalTargetChangedError();
      if (context) projectionRemaining(context);
      // Previously verified winners need only native settlement under the current physical check.
      if (typeof work !== 'function')
        return await work.settle(client, index, matched.oneServingCopy === true, group?.homes);
      const value = await work(client, index, matched.oneServingCopy === true, group?.homes, row.state === 'active');
      const current = await matchDiscoveryPhysicalTarget(transport, target, 'current', matched.oneServingCopy);
      if (!current || (matched.oneServingCopy && !current.oneServingCopy))
        throw new DiscoveryPhysicalTargetChangedError();
      if (afterPhysicalCheck) await afterPhysicalCheck(client, value);
      return value;
    } finally {
      try {
        if (context) projectionRemaining(context);
        const unlocked = group
          ? await group.unlock()
          : (
              await client.query<{ unlocked: boolean }>(
                ordinaryHome === undefined
                  ? 'SELECT pg_advisory_unlock(hashtextextended($1,0)) AS unlocked'
                  : `SELECT pg_advisory_unlock_shared(hashtextextended($1,0))
                     AND pg_advisory_unlock(hashtext($1),$2::integer) AS unlocked`,
                values,
              )
            ).rows[0]?.unlocked;
        if (unlocked !== true) throw new Error('Discovery physical custody was not held');
      } catch (error) {
        discardConnection(client, error instanceof Error ? error : new Error(String(error)));
        throw error;
      }
    }
  });
}

/** Before the first external copy, persist its locator under the actual Account erasure fence. */
async function locateAccount(
  pool: Pool,
  target: DiscoveryTarget,
  key: DiscoveryKey,
  createsCopy: boolean,
): Promise<boolean> {
  const result = await runCommand(pool, { maintenance: true, partition: discoveryPartition(key.id) }, async (tx) => {
    // The account-home row serializes first registration with terminal deletion. Erasure's record is permanent.
    await tx.query('SELECT account_id FROM access.account WHERE route=$1 AND account_id=$2 FOR UPDATE', [
      key.route,
      key.id,
    ]);
    const erased = await readErasureStatus(tx, key.id);
    const values = [key.route, key.id, target.prefix, target.generation, key.kind];
    if (erased) {
      const copy = await tx.query(
        'SELECT 1 FROM search.discovery_copy WHERE route=$1 AND source_id=$2 AND prefix=$3 AND generation=$4 AND kind=$5',
        values,
      );
      if (!copy.rowCount) return noEffect(false);
      await tx.query('INSERT INTO search.discovery_erasure(route,account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [
        key.route,
        key.id,
      ]);
      await recordLateErasureItem(tx, { accountId: key.id, participant: 'search', locator: copyLocator(target) });
      return {
        value: false,
        events: [{ type: 'com.rezics.access.account-updated.v1', subject: key.id, data: { accountId: key.id } }],
      };
    }
    // A deletion never creates a public copy. Its ordinary write step records
    // the delete high water under physical custody. Publishing a copy notice
    // here would let the relay overtake the repair's retained delete version.
    if (!createsCopy) return noEffect(true);
    const inserted = await tx.query(
      `INSERT INTO search.discovery_copy(route,source_id,prefix,generation,kind)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING source_id`,
      values,
    );
    return inserted.rowCount
      ? {
          value: true,
          events: [{ type: 'com.rezics.access.account-updated.v1', subject: key.id, data: { accountId: key.id } }],
        }
      : noEffect(true);
  });
  return result.value;
}
export const copyLocator = (target: DiscoveryTarget) =>
  `discovery:${target.prefix}:${target.generation}:${target.uuid}`;

/** One writer for population, replay and repair, with durable native deletion high water. */
export function createDiscoveryProjection(options: {
  pool: Pool;
  search: OpenSearch;
  registry: DiscoveryRegistry;
  listing: SubjectListingSource;
  target: DiscoveryTarget;
  metadataProducers?: DiscoveryMetadataProducers;
  population?: true;
}) {
  const { pool, search, registry, listing, target } = options;
  const awaitBookRefresh = createDiscoveryBookRefresh(search, discoveryIndexName(target.prefix, target.generation));
  type BookWrites = ReadonlyMap<string, BookWriteCoordinates>;
  type RefreshMember = {
    home: number;
    actions: readonly AnyDiscoveryIndexAction[];
    copies: readonly BookCopySettlement[];
    writes?: BookWrites;
  };
  type RefreshGroup = {
    members: RefreshMember[];
    readback?: Promise<PromiseSettledResult<BookWrites>[] | undefined>;
    settlement?: {
      pending: boolean;
      completion: Promise<(PromiseSettledResult<BookWrites> | undefined)[] | undefined>;
    };
  };
  const bookRefreshGroups = new WeakMap<Promise<void>, RefreshGroup>();

  function withVisibleBookWrites(copies: readonly BookCopySettlement[], writes?: BookWrites) {
    if (!writes?.size) return copies;
    return copies.map((copy) => {
      const write = writes.get(discoveryDocumentId(registry, { ...copy.key, owner: 'semantic', kind: 'schema:Book' }));
      return write
        ? { ...copy, visibleWrite: { ...write, indexUuid: target.uuid, allocation: target.incarnation } }
        : copy;
    });
  }

  async function readBookRefreshGroup(members: readonly RefreshMember[]) {
    const homes = members.map(({ home }) => home);
    const ids = members.flatMap(({ actions }) => actions.map(({ id }) => id));
    if (ids.length > 32 || new Set(homes).size !== homes.length || new Set(ids).size !== ids.length) return undefined;
    const physical = await matchDiscoveryPhysicalTarget(search, target, 'current', true);
    if (!physical?.oneServingCopy) throw new DiscoveryPhysicalTargetChangedError();
    return Promise.allSettled(
      verifyDiscoveryBookBirthGroups(search, discoveryIndexName(target.prefix, target.generation), members),
    );
  }

  async function settleBookRefreshGroup(
    members: readonly RefreshMember[],
    readback: readonly PromiseSettledResult<BookWrites>[] | undefined,
  ) {
    if (!readback) return undefined;
    const homes = members.filter((_, index) => readback[index]?.status === 'fulfilled').map(({ home }) => home);
    if (!homes.length) return [...readback];
    try {
      return await withPhysicalDiscoveryTarget(
        pool,
        search,
        target,
        {
          async settle(client, _index, oneServingCopy, heldHomes) {
            if (!oneServingCopy) throw new DiscoveryPhysicalTargetChangedError();
            const held = new Set(heldHomes);
            const results = readback.map((result, index) => {
              // A busy home will reacquire its own custody and read back again.
              if (result.status === 'rejected' || held.has(members[index]!.home)) return result;
            });
            // Each original home needs all of its own attempts before advancing its checkpoint.
            const settled = await settleDiscoveryBookCopyGroups(
              client,
              target,
              members.map(({ copies }, i) => {
                const result = results[i];
                return result?.status === 'fulfilled' ? withVisibleBookWrites(copies, result.value) : [];
              }),
            );
            for (const [i, result] of results.entries()) {
              if (result?.status === 'fulfilled' && !settled.has(i))
                results[i] = {
                  status: 'rejected',
                  reason: bookSettlementChanged(members[i]!.copies.length),
                };
            }
            return results;
          },
        },
        false,
        undefined,
        { homes, allowPartial: true },
        true,
      );
    } catch (error) {
      // These server errors prove the single settlement statement aborted.
      if (error instanceof DiscoveryBookHomesBusy || isPostgresTransactionAbort(error))
        return readback.map((result) => (result.status === 'rejected' ? result : undefined));
      throw error;
    }
  }

  function awaitBookRefreshSettlement(
    group: RefreshGroup,
    readback: readonly PromiseSettledResult<BookWrites>[] | undefined,
  ) {
    const settlement = group.settlement;
    if (settlement) {
      return settlement.pending
        ? awaitRelayTransport(pool, () => settlement.completion, 'visibility')
        : settlement.completion;
    }
    // The first resumed home owns the native work. Waiting peers hold no writer custody.
    const completion = settleBookRefreshGroup(group.members, readback).finally(() => {
      started.pending = false;
    });
    const started = { pending: true, completion };
    group.settlement = started;
    return completion;
  }

  async function dispatchBookBirths(writes: BookBirthWrite[]): Promise<PromiseSettledResult<BookBirthDisposition>[]> {
    const ordinary = writes.map(() => ({ status: 'fulfilled', value: 'ordinary' }) as const);
    if (new Set(writes.map(({ action }) => action.id)).size !== writes.length) return ordinary;
    try {
      return await withPhysicalDiscoveryTarget(
        pool,
        search,
        target,
        async (client, index, oneServingCopy, heldHomes) => {
          if (!oneServingCopy) return ordinary;
          // An unheld home receives no attempt, transport or result from this
          // group. It must obtain its own custody through ordinary admission.
          const held = new Set(heldHomes);
          const admitted = writes.filter((write) => held.has(write.home));
          if (!admitted.length) return ordinary;
          const results: PromiseSettledResult<BookBirthDisposition>[] = [...ordinary];
          const pending: { write: BookBirthWrite; offset: number }[] = [];
          let freshAttempts: ReadonlyMap<string, string> | undefined;
          try {
            freshAttempts = await retainFreshDiscoveryBooks(
              client,
              target,
              admitted.map(({ intent }) => intent),
              'birth',
            );
          } catch (error) {
            // These errors prove the single statement aborted before any external write.
            // A lost reply may have retained intents, so leave every original for native replay.
            if (
              !isPostgresTransactionAbort(error) &&
              !(isPostgresServerError(error) && (error.code === '55P03' || error.code === '23514'))
            )
              throw error;
          }
          for (const [offset, write] of writes.entries()) {
            if (!held.has(write.home)) continue;
            try {
              if (await write.retain(client, index, freshAttempts?.get(write.intent.key.id)))
                pending.push({ write, offset });
              else results[offset] = { status: 'fulfilled', value: 'covered' };
            } catch (reason) {
              results[offset] = { status: 'rejected', reason };
            }
          }
          if (pending.length) {
            const outcomes = await writeDiscoveryBookBirthItems(
              search,
              index,
              target.uuid,
              pending.map(({ write }) => write),
            );
            for (const [i, { offset }] of pending.entries()) {
              const outcome = outcomes[i];
              results[offset] =
                outcome instanceof IndexWriteError
                  ? { status: 'rejected', reason: outcome }
                  : { status: 'fulfilled', value: { refresh: outcome } };
            }
          }
          return results;
        },
        false,
        undefined,
        { homes: writes.map(({ home }) => home), allowPartial: true },
        true,
      );
    } catch (error) {
      // The try-lock refuses before any intent or physical send. Each home can use ordinary admission.
      if (error instanceof DiscoveryBookHomesBusy) return ordinary;
      throw error;
    }
  }

  const metadataProducers = options.metadataProducers ?? {};
  let metadataPopulationOwners: Promise<ReadonlySet<string>> | undefined;
  let documentMapping: Promise<void> | undefined;
  const preparedRank = new WeakMap<AnyDiscoveryIndexAction, BookRankFilter>();
  const accounts = registry.get('account');
  if (accounts.owner !== 'accounts') throw new TypeError('Account source is required');
  const subject = registry.entries.find((entry) => entry.owner === 'semantic');
  const birthAnalysis = bookBirthAnalysisFor(search, discoveryIndexName(target.prefix, target.generation));
  const bookIndexSource =
    subject?.owner === 'semantic'
      ? createBookIndexSourceAdmission(subject.source, pool, 'discovery', listing)
      : undefined;

  function checkDocumentMapping() {
    // A transient mapping error must leave this installed projection retryable.
    return (documentMapping ??= requireDiscoveryIndexFormat(
      search,
      discoveryIndexName(target.prefix, target.generation),
    ).catch((error) => {
      documentMapping = undefined;
      throw error;
    }));
  }

  async function prepareChunk(
    partition: number,
    owner: DiscoveryKey['owner'],
    chunk: readonly DiscoveryKey[],
    atLeast: bigint,
    ordinaryBookBirth = false,
    boundBirth = false,
  ): Promise<{ actions: DiscoveryIndexAction[]; epoch: number | undefined }> {
    await checkDocumentMapping();
    const index = discoveryIndexName(target.prefix, target.generation);
    const ids = [...new Set(chunk.map(({ id }) => id))];
    let actions: DiscoveryIndexAction[];
    if (owner === 'accounts') {
      let snapshot = validateAccountSnapshot(await accounts.source.read(partition, ids), partition, ids, atLeast);
      let bindings = await readAccountDiscoveryBindings(pool, partition, ids);
      const pendingClaimHomes = () => {
        const homes = new Set<number>();
        for (const row of snapshot.accounts) {
          const binding = bindings.get(row.id);
          if (!binding || binding.revision !== row.revision || (row.handle !== null && binding.claim === null))
            throw new Error('Account discovery revision moved; retry');
          if (binding.claim && binding.consumedClaimRevision < binding.claim.revision)
            homes.add(partitionOf(binding.claim.route));
        }
        return homes;
      };
      const homes = pendingClaimHomes();
      if (homes.size > 0) {
        // Redrive once per claim home in this bounded chunk, then pair a fresh owner snapshot
        // with fresh bindings. If the producer's finite page did not reach these claims, the
        // caller's persisted population cursor remains replayable for its next maintenance step.
        for (const home of homes) await redriveAccountDiscovery({ pool }, home);
        snapshot = validateAccountSnapshot(await accounts.source.read(partition, ids), partition, ids, atLeast);
        bindings = await readAccountDiscoveryBindings(pool, partition, ids);
        if (pendingClaimHomes().size > 0) throw new Error('Account discovery revision moved; retry');
      }
      actions = discoveryDocumentActions(registry, { owner, snapshot }, chunk, undefined);
      const copies = new Set(actions.filter((action) => action.op === 'index').map((action) => action.id));
      for (const key of chunk) {
        const identity = discoveryDocumentId(registry, key);
        if (!(await locateAccount(pool, target, key, copies.has(identity)))) {
          await eraseDiscoveryAccount(pool, search, registry, key.id);
          actions = actions.filter((action) => action.id !== identity);
        }
      }
    } else {
      if (!subject || subject.owner !== 'semantic') throw new Error('Subject source is required');
      const birthSource = ordinaryBookBirth && ids.length === 1 ? bookIndexSource?.(partition, ids[0]!) : undefined;
      const snapshot = birthSource
        ? await birthSource.read(atLeast)
        : await readCreditIndexSnapshot(subject.source, partition, ids);
      validateObservation(snapshot, partition, ids, atLeast, true);
      const kinds = new Map<string, Set<string>>();
      for (const key of chunk) {
        const requested = kinds.get(key.id) ?? new Set();
        requested.add(key.kind);
        kinds.set(key.id, requested);
      }
      const keyedSnapshot = {
        ...snapshot,
        subjects: snapshot.subjects.filter((row) => kinds.get(row.id)?.has(row.type)),
      };
      const listingIds = keyedSnapshot.subjects
        .filter((row) => row.visibility === 'visible' && row.redirect === null)
        .map(({ id }) => id);
      const raw = discoveryDocumentActions(registry, { owner, snapshot: keyedSnapshot }, chunk, new Map());
      const original = boundBirth && raw.length === 1 ? raw[0] : undefined;
      const originalBook =
        search.bookRankTerms &&
        original?.op === 'index' &&
        original.document.owner === 'semantic' &&
        original.document.kind === 'schema:Book'
          ? original.document
          : undefined;
      const analysis =
        ordinaryBookBirth && original?.op === 'index' ? birthAnalysis(target.incarnation, target.uuid) : undefined;
      const rank = originalBook && discoveryBookRankFilter(originalBook);
      const [counts, prepared, terms] = await settleRelayInputs(
        ordinaryBookBirth ? pool : undefined,
        Promise.resolve().then(async () => {
          const values = new Map<string, number>();
          if (listingIds.length === 0) return values;
          const observed = birthSource?.listing(snapshot) ?? (await listing.read(partition, listingIds));
          for (const id of listingIds) {
            const count = observed.get(id) ?? 0;
            if (!Number.isSafeInteger(count) || count < 0) throw new TypeError('Invalid Subject discovery document');
            values.set(id, count);
          }
          return values;
        }),
        [
          Promise.resolve().then(() => prepareBoundedSortKeys(search, index, raw, analysis)),
          // A known empty dimension already proves exclusion for every such view.
          originalBook && rank && rank.keywords?.length !== 0 && rank.wordCount?.length !== 0
            ? indexedBookTerms(search, target, originalBook, analysis)
            : undefined,
        ],
      );
      // Drain all independent reads before returning. Keep the count at its existing position
      // in the serialized document so a replay prepares the same body and fingerprint.
      if (counts.status === 'rejected') throw counts.reason;
      if (prepared.status === 'rejected') throw prepared.reason;
      if (terms.status === 'rejected') throw terms.reason;
      if (rank && prepared.value.length === 1)
        preparedRank.set(prepared.value[0]!, terms.value ? { ...rank, ...terms.value } : rank);
      for (const action of prepared.value) {
        if (action.op === 'index' && action.document.owner === 'semantic')
          action.document.public_collection_count = counts.value.get(action.document.id) ?? 0;
      }
      return { actions: prepared.value, epoch: snapshot.epoch };
    }
    // Both owner families use the same native ICU normalizer and normalized512/missing-last rule.
    return { actions: await prepareBoundedSortKeys(search, index, actions), epoch: undefined };
  }
  type CreditReplay = { epoch: number | undefined; retry: boolean; conflict?: CreditConflict };
  async function applyActions<Action extends AnyDiscoveryIndexAction, Key extends DiscoveryDocumentKey>(
    actions: readonly Action[],
    repair: boolean,
    captureKey: ((id: string) => Key) | null,
    custody: {
      held?: HeldDiscoveryTarget;
      ordinaryHome?: number;
      births?: ReadonlySet<string>;
      admission?: BookBirthAdmission;
      credit?: CreditReplay;
    } = {},
  ) {
    const { held, ordinaryHome, births, credit } = custody;
    const context = held?.context;
    const transport = projectionSearch(search, context);
    const live = () => {
      if (context) projectionRemaining(context);
    };
    const effects: DiscoveryWriteEffect<Action, Key>[] = [];
    type Pending = { action: Action; key: DiscoveryDocumentKey; bookWriteAttempt: string | null };
    const birthOnly =
      ordinaryHome !== undefined &&
      births !== undefined &&
      actions.length > 0 &&
      actions.every(
        (action) => action.op === 'index' && action.document.kind === 'schema:Book' && births.has(action.document.id),
      );
    const settle = async (client: PoolClient, { action, key, bookWriteAttempt }: Pending) => {
      live();
      if (!(await settleDiscoveryCopyIntent(client, key, target, action.version, bookWriteAttempt)))
        throw new SearchUnavailableError('Discovery write intent changed before settlement');
    };
    const bookCopies = (pending: readonly Pending[]): BookCopySettlement[] =>
      pending.map(({ action, key, bookWriteAttempt }) => ({ key, version: action.version, bookWriteAttempt }));
    const settleBooks = async (client: PoolClient, entries: readonly BookCopySettlement[]) => {
      if (!(await settleDiscoveryBookCopyIntents(client, target, entries))) throw bookSettlementChanged(entries.length);
    };
    const prepare = async (client: PoolClient, index: string, oneServingCopy: boolean, active = false) => {
      if (credit?.retry && !active) throw new DiscoveryPhysicalTargetChangedError();
      const firstCreditPass = active && !repair && !credit?.retry ? credit : undefined;
      const pending: Pending[] = [];
      const withdrawals = new Map<Action, DiscoveryDocumentKey>();
      if (repair && ordinaryHome !== undefined) {
        // A cold page of fresh Books shares one home and one physical fence. A prior
        // high water on even one key returns the entire page to ordinary keyed replay.
        const books = actions.map((action) => {
          const key = parseDiscoveryDocumentKey(registry, action.id);
          if (
            action.op !== 'index' ||
            key.owner !== 'semantic' ||
            key.kind !== 'schema:Book' ||
            action.document.owner !== 'semantic' ||
            action.document.id !== key.id ||
            action.document.kind !== key.kind
          )
            throw new TypeError('Invalid Discovery Book population key');
          return { action, key, position: action.version, rankFilter: discoveryBookRankFilter(action.document) };
        });
        const attempts = await retainFreshDiscoveryBooks(client, target, books, 'population');
        if (attempts) {
          for (const { action, key } of books) pending.push({ action, key, bookWriteAttempt: attempts.get(key.id)! });
          return { pending, withdrawals };
        }
      }
      for (const action of actions) {
        live();
        const key = parseDiscoveryDocumentKey(registry, action.id);
        const bookDelete = key.kind === 'schema:Book' && action.op === 'delete';
        // Erasure can commit after source/locator reads; session custody excludes its physical purge.
        if (key.owner === 'accounts' && (await readErasureStatus(client, key.id)))
          throw new Error('Account erasure requires physical cleanup');
        if (key.owner === 'accounts' && captureKey === null) {
          // The repair keeps one immutable action after enrollment. A relay
          // must keep its own frontier until that action settles, so it cannot
          // move the permanent copy version ahead of the repair's dispatch.
          const pendingRepair = await client.query(
            `SELECT 1 FROM search.identity_writer
             WHERE partition_no=$1 AND physical_target=$2 AND original_id=$3
               AND writer_token IS NOT NULL AND repair_locator IS NOT NULL
               AND (repair_action IS NULL OR repair_account IS NOT NULL)`,
            [discoveryPartition(key.id), index, key.id],
          );
          if (pendingRepair.rowCount) throw new SearchUnavailableError('Discovery Account repair is pending');
        }
        const revision =
          action.op === 'index' && action.document.owner === 'accounts' ? BigInt(action.document.revision) : 0n;
        live();
        const intent = {
          position: action.version,
          revision,
          deleted: action.op === 'delete',
          repair,
          ...(key.kind === 'schema:Book' &&
            action.op === 'index' &&
            action.document.owner === 'semantic' &&
            action.document.kind === key.kind &&
            action.document.id === key.id && {
              bookRankFilter: preparedRank.get(action) ?? discoveryBookRankFilter(action.document),
              ...(births?.has(key.id) && { bookBirth: true as const }),
            }),
        };
        // An UPDATE would rotate or clear the prior attempt before we can inspect its visible effect.
        const inspect = firstCreditPass && key.kind === 'schema:Book' && action.op === 'index';
        let copy = await retainDiscoveryCopyIntent(
          client,
          key,
          target,
          inspect ? { ...intent, creditReplay: 'inspect' } : intent,
        );
        if (!copy) throw new SearchUnavailableError('Discovery copy intent is unavailable');
        if (
          firstCreditPass &&
          !copy.retained &&
          !copy.deleted &&
          BigInt(copy.position) === action.version &&
          key.owner === 'semantic' &&
          action.op === 'index' &&
          action.document.owner === 'semantic'
        ) {
          const { epoch } = firstCreditPass;
          const attempt = copy.settled ? null : copy.bookWriteAttempt;
          if (!copy.settled && (!inspect || !attempt || !epoch))
            throw new SearchUnavailableError('Discovery pending Book intent is unavailable');
          const body = await readDiscoveryWinner(transport, index, action);
          if (requiresCreditAdvance(registry, index, body, action.document, !copy.settled)) {
            if (!epoch) throw new SearchUnavailableError('Discovery credit home epoch is unavailable');
            // Recheck the first conflict (settled or pending) and every other skipped pending attempt.
            const conflict: CreditConflict = (firstCreditPass.conflict ??= {
              copies: [],
              position: action.version,
              epoch,
            });
            if (attempt || !conflict.copies.length) conflict.copies.push({ key, attempt });
            continue;
          }
          if (!attempt) continue;
          // No advance. The ordinary writer must dispatch and prove its own newly retained attempt.
          copy = await retainDiscoveryCopyIntent(client, key, target, {
            ...intent,
            creditReplay: { retry: attempt },
          });
          if (!copy?.retained) throw new SearchUnavailableError('Discovery pending Book attempt changed');
        }
        if (copy.retained) {
          if (key.kind === 'schema:Book' && action.op === 'index' && !copy.bookWriteAttempt)
            throw new SearchUnavailableError('Discovery Book write attempt is unavailable');
          pending.push({ action, key, bookWriteAttempt: copy.bookWriteAttempt });
          if (bookDelete) withdrawals.set(action, key);
          continue;
        }
        if (revision > 0n && BigInt(copy.revision) > revision)
          throw new Error('Account native revision rewound; new incarnation required');
        const position = BigInt(copy.position);
        if (position > action.version) {
          if (captureKey || held) throw new Error('Discovery source version is behind its permanent copy high water');
          // A retained Book intent is not yet a covering visible effect.
          if (key.kind === 'schema:Book' && !copy.settled)
            throw new SearchUnavailableError('Discovery Book has a newer unsettled copy');
          continue;
        }
        if (position === action.version) {
          if (copy.deleted && action.op === 'index')
            throw new Error('Discovery native position cannot resurrect its keyed deletion');
          if (copy.settled && !repair) {
            // Raw replay revisits unchanged keys. An exact visible winner makes that replay idempotent.
            if (birthOnly && oneServingCopy) await verifyDiscoveryBookBirthVisibility(transport, index, [action]);
            else await readDiscoveryRepairWinner(transport, index, action);
            if (bookDelete) withdrawals.set(action, key);
            continue;
          }
        }
        throw new SearchUnavailableError('Discovery copy intent was not retained');
      }
      return { pending, withdrawals };
    };
    const apply = async (
      client: PoolClient,
      index: string,
      oneServingCopy = false,
      _heldHomes?: readonly number[],
      active = false,
    ) => {
      const { pending, withdrawals } = await prepare(client, index, oneServingCopy, active);
      if (credit?.conflict || credit?.retry) {
        const writer = await readDiscoveryWriterPhysicalTarget(client, transport, index);
        if (
          writer.incarnation !== target.uuid ||
          writer.allocation !== target.incarnation ||
          !(await currentDiscoveryAliasMatches(transport, target))
        )
          throw new DiscoveryPhysicalTargetChangedError();
      }
      live();
      // Intent is durable before dispatch; an ambiguous or expired response never enters settlement below.
      const receipt = await writeDiscoveryActions(
        transport,
        registry,
        index,
        pending.map(({ action }) => action),
        birthOnly && oneServingCopy ? true : undefined,
      );
      if (birthOnly && oneServingCopy && pending.length) {
        if (!receipt?.visibilityPending) throw new SearchUnavailableError('Discovery Book bulk receipt is missing');
        return {
          pending,
          needsRefresh: true,
          ...(receipt.bookWrites && { writes: receipt.bookWrites }),
        };
      }
      if (captureKey && pending.length > 0) {
        const bulk = receipt?.bulk;
        if (!record(bulk) || !Array.isArray(bulk.items) || bulk.items.length !== pending.length)
          throw new Error('Discovery repair has no exact native response');
        for (const [offset, { action }] of pending.entries()) {
          const item = bulk.items[offset];
          const result = record(item) ? item[action.op] : undefined;
          let evidence: DiscoveryRepairEffect['evidence'];
          if (record(result) && result.status === 409 && action.op === 'index') {
            // The batch already refreshed and verified the exact conflict winners under this custody.
            if (!receipt?.recoveryRefresh) throw new Error('Discovery repair has no recovery refresh receipt');
            evidence = { kind: 'recovered', refresh: receipt.recoveryRefresh };
          } else {
            const response = { errors: false, items: [item] };
            validateDiscoveryWriteReceipt(response, index, [action]);
            evidence = { kind: 'bulk', bulk: response };
          }
          const winner = await readDiscoveryRepairWinner(transport, index, action);
          effects.push({
            key: captureKey(action.id),
            action,
            evidence,
            winner,
          });
        }
      }
      // Repair also opens a new intent and clears any previous withdrawal receipt.
      // Qualify its visible delete on the same physical copy before restoring that proof.
      if (withdrawals.size > 0 && !(await discoveryPhysicalTargetMatches(transport, target)))
        throw new DiscoveryPhysicalTargetChangedError();
      if (held) {
        for (const { action } of pending) await readDiscoveryRepairWinner(transport, index, action);
        if (!(await discoveryPhysicalTargetMatches(transport, target))) throw new DiscoveryPhysicalTargetChangedError();
        live();
        await client.query('BEGIN');
      }
      const books: Pending[] = [];
      try {
        for (const item of pending) {
          if (withdrawals.has(item.action)) continue;
          // A successful bulk receipt does not establish the closing physical
          // incarnation. Keep ordinary Book copies pending through that check.
          if (ordinaryHome !== undefined && item.key.kind === 'schema:Book' && item.action.op === 'index')
            books.push(item);
          else await settle(client, item);
        }
        for (const [action, key] of withdrawals)
          await settleDiscoveryBookWithdrawal(client, key, target, action.version);
        if (held) {
          live();
          await held.acknowledge();
          live();
          await client.query('COMMIT');
        }
      } catch (error) {
        if (held) {
          if (context && (context.signal?.aborted || Date.now() >= context.deadline))
            discardConnection(client, error instanceof Error ? error : new Error(String(error)));
          else await client.query('ROLLBACK');
        }
        throw error;
      }
      if (books.length) return { pending: books, needsRefresh: false };
    };
    if (held) await apply(held.client, held.index);
    else {
      let deferred: { pending: Pending[]; needsRefresh: boolean; writes?: BookWrites } | void = undefined;
      const action = actions.length === 1 ? actions[0] : undefined;
      if (
        birthOnly &&
        !repair &&
        captureKey === null &&
        action?.op === 'index' &&
        action.document.owner === 'semantic' &&
        custody.admission?.eligible(dispatchBookBirths, ordinaryHome)
      ) {
        const index = discoveryIndexName(target.prefix, target.generation);
        const key = parseDiscoveryDocumentKey(registry, action.id);
        const body = discoveryBulkBody(registry, index, [action], { writeAlias: `${index}-write` });
        if (key.owner === 'semantic' && key.kind === 'schema:Book' && key.id === action.document.id) {
          let retained: Pending[] = [];
          const result = await custody.admission.dispatch({
            action,
            body,
            intent: {
              key,
              position: action.version,
              rankFilter: preparedRank.get(action) ?? discoveryBookRankFilter(action.document),
            },
            async retain(client, index, freshAttempt) {
              retained = freshAttempt
                ? [{ action, key, bookWriteAttempt: freshAttempt }]
                : (await prepare(client, index, true)).pending;
              return retained.length > 0;
            },
          });
          if (result === 'covered') return effects;
          if (typeof result === 'object') {
            const writes = result.refresh ? new Map([[action.id, result.refresh]]) : undefined;
            deferred = { pending: retained, needsRefresh: true, ...(writes && { writes }) };
          }
        }
      }
      custody.admission?.skip();
      deferred ??= await withPhysicalDiscoveryTarget(
        pool,
        search,
        target,
        apply,
        false,
        undefined,
        ordinaryHome,
        birthOnly ? true : undefined,
        ordinaryHome !== undefined
          ? async (client, batch) => {
              if (batch && !batch.needsRefresh)
                await settleBooks(client, withVisibleBookWrites(bookCopies(batch.pending), batch.writes));
            }
          : undefined,
      );
      if (deferred?.needsRefresh) {
        if (ordinaryHome === undefined) throw new Error('Deferred Book visibility requires an ordinary home');
        const member = {
          home: ordinaryHome,
          actions: deferred.pending.map(({ action }) => action),
          copies: bookCopies(deferred.pending),
          ...(deferred.writes && { writes: deferred.writes }),
        };
        const { group, readback } = await awaitRelayTransport(
          pool,
          async () => {
            const refreshed = awaitBookRefresh();
            let cohort = bookRefreshGroups.get(refreshed);
            if (!cohort) bookRefreshGroups.set(refreshed, (cohort = { members: [] }));
            cohort.members.push(member);
            await refreshed;
            // Read the frozen physical winners while every home is still parked.
            const readback = await (cohort.readback ??= readBookRefreshGroup(cohort.members));
            return { group: cohort, readback };
          },
          'visibility',
        );
        const results = await awaitBookRefreshSettlement(group, readback);
        const result = results?.[group.members.indexOf(member)];
        if (result?.status === 'rejected') throw result.reason;
        if (result?.status === 'fulfilled') return effects;
        await withPhysicalDiscoveryTarget(
          pool,
          search,
          target,
          async (_client, index, oneServingCopy) => {
            if (!oneServingCopy) throw new DiscoveryPhysicalTargetChangedError();
            return verifyDiscoveryBookBirthVisibility(transport, index, member.actions, member.writes);
          },
          false,
          undefined,
          ordinaryHome,
          true,
          (client, writes) => settleBooks(client, withVisibleBookWrites(member.copies, writes)),
        );
      }
    }
    return effects;
  }
  async function project(
    partition: number,
    input: readonly DiscoveryKey[],
    atLeast = 0n,
    mode: boolean | 'credit-dependent' = false,
    births?: ReadonlySet<string>,
    admission?: BookBirthAdmission,
  ) {
    const repair = mode === true;
    const foreignCredits = mode === 'credit-dependent' && !options.population && !births && !admission;
    const unique = new Map(
      input.map((input) => {
        const key = registry.key(input);
        if (discoveryPartition(key.id) !== partition) throw new RangeError('Foreign discovery key');
        return [discoveryDocumentId(registry, key), key];
      }),
    );
    const keys = [...unique.values()];
    if (
      admission &&
      (repair ||
        keys.length !== 1 ||
        keys[0]?.owner !== 'semantic' ||
        keys[0].kind !== 'schema:Book' ||
        !births?.has(keys[0].id) ||
        !isScheduledRelay(pool) ||
        !admission.eligible(dispatchBookBirths, partition))
    ) {
      admission.skip();
      admission = undefined;
    }
    for (const owner of ['semantic', 'accounts'] as const) {
      const owned = keys.filter((key) => key.owner === owner);
      const limit = owner === 'accounts' ? 100 : SEMANTIC_PROJECTION_CHUNK;
      for (let offset = 0; offset < owned.length; offset += limit) {
        const chunk = owned.slice(offset, offset + limit);
        const boundBirth =
          !repair && chunk.length === 1 && chunk[0]!.kind === 'schema:Book' && births?.has(chunk[0]!.id) === true;
        const writeChunk = async (floor: bigint, retryEpoch?: number) => {
          const { actions, epoch } = await prepareChunk(partition, owner, chunk, floor, !!admission, boundBirth);
          if (
            retryEpoch !== undefined &&
            (epoch !== retryEpoch ||
              actions.some(
                (action) =>
                  action.op === 'index' &&
                  (action.document.owner !== 'semantic' || !completeDiscoveryCredits(action.document)),
              ))
          )
            throw new SearchUnavailableError('Discovery credit retry lost its home or credit observation');
          const credit: CreditReplay | undefined =
            foreignCredits && owner === 'semantic'
              ? {
                  epoch: epoch !== undefined && Number.isSafeInteger(epoch) && epoch > 0 ? epoch : undefined,
                  retry: retryEpoch !== undefined,
                }
              : undefined;
          if (!actions.length) admission?.skip();
          if (
            actions.some((action) => discoveryPartition(parseDiscoveryDocumentKey(registry, action.id).id) !== partition)
          )
            throw new RangeError('Foreign discovery action');
          const bookPage =
            options.population &&
            repair &&
            actions.every(
              (action) =>
                action.op === 'index' && action.document.owner === 'semantic' && action.document.kind === 'schema:Book',
            );
          await applyActions(
            actions,
            repair,
            null,
            (!repair || bookPage) && actions.length > 0
              ? {
                  ordinaryHome: partition,
                  ...(births && { births }),
                  ...(admission && { admission }),
                  ...(credit && { credit }),
                }
              : {},
          );
          return credit?.conflict;
        };
        const conflict = await writeChunk(atLeast);
        if (conflict) {
          // The physical session and its borrowed client have both been released. Retry only
          // these keys, including already settled siblings, from a new authorized observation.
          const through = await advanceCreditPosition(pool, target, conflict);
          await writeChunk(through, conflict.epoch);
        }
      }
    }
  }
  async function prepareRepair(
    id: string,
    obligation: bigint,
    owner: DiscoveryKey['owner'] = 'semantic',
  ): Promise<DiscoveryIndexAction[]> {
    const route = routeOf(id);
    if (route === null) throw new TypeError('Invalid discovery repair anchor');
    const partition = discoveryPartition(id);
    // An Account repair already names its only native Discovery kind. Missing or fenced
    // owner rows still require a versioned deletion for this exact identity.
    if (owner === 'accounts') {
      const { actions } = await prepareChunk(partition, owner, [{ owner, kind: 'account', route, id }], obligation);
      if (actions.length !== 1) throw new Error('Native Account repair could not retain its keyed action');
      return actions;
    }
    // One keyed inventory page, not registry/kind or population fanout. Retain old kinds for deletion.
    const copies = (
      await pool.query<{ kind: string }>(
        `SELECT kind FROM search.discovery_copy WHERE route=$1 AND source_id=$2 AND prefix=$3 AND generation=$4
       ORDER BY kind LIMIT 101`,
        [route, id, target.prefix, target.generation],
      )
    ).rows;
    if (copies.length > 100) throw new Error('Discovery repair exceeds its bounded keyed copy window');
    const selected = new Map<string, DiscoveryKey>();
    for (const { kind } of copies) {
      const entry = registry.get(kind);
      // An ID can name rows in both native owners. Their positions and deletion
      // obligations are independent, including when their UUID happens to agree.
      if (entry.owner !== owner) continue;
      selected.set(kind, registry.key({ owner: 'semantic', kind, route, id }));
    }
    if (owner === 'semantic' && subject?.owner === 'semantic') {
      const snapshot = await subject.source.read(partition, [id]);
      validateObservation(snapshot, partition, [id], obligation, true);
      for (const row of snapshot.subjects)
        selected.set(row.type, registry.key({ owner: 'semantic', kind: row.type, route, id }));
    }
    if (!selected.size) throw new Error('Native repair anchor has no owner key or retained physical copy');
    if (selected.size > 100) throw new Error('Discovery repair exceeds its bounded keyed action window');
    const actions: DiscoveryIndexAction[] = [];
    // A native row has one current kind. Each retained old kind is a separate keyed delete,
    // never an invented second native row or a registry-wide kind traversal.
    for (const key of selected.values())
      actions.push(...(await prepareChunk(partition, key.owner, [key], obligation)).actions);
    if (actions.length !== selected.size) throw new Error('Native repair could not retain every keyed action');
    return actions;
  }
  async function applyRepair(actions: readonly DiscoveryIndexAction[]) {
    if (actions.length < 1 || actions.length > 100) throw new RangeError('Invalid retained mixed repair window');
    return applyActions(actions, true, (id) => parseDiscoveryDocumentId(registry, id));
  }
  /** Translate the existing Content refresh; no alternate native read or eligibility owner. */
  async function prepareReviews(
    refresh: ReviewDiscoveryRefresh,
    ids: readonly string[],
    context?: DiscoveryProjectionContext,
  ) {
    const transport = projectionSearch(search, context);
    if (ids.length > 100 || new Set(ids).size !== ids.length) throw new RangeError('Invalid review receiving batch');
    const requested = new Set(ids);
    const seen = new Set<string>();
    const records = refresh.reviews.map((row) => {
      if (!requested.has(row.id) || seen.has(row.id)) throw new TypeError('Unrequested review receiving row');
      seen.add(row.id);
      const route = routeOf(row.id);
      if (route === null || discoveryPartition(row.id) !== refresh.partition || routeOf(row.subjectId) === null)
        throw new TypeError('Foreign review receiving row');
      // Reuse the leaf's native field validation and excerpt cap.
      const doc = reviewDiscoveryDocument(refresh.partition, refresh.nativePosition, {
        id: row.id,
        route,
        sourceVersion: row.sourceVersion,
        openingRevisionId: row.revisionId,
        title: row.title,
        text: row.excerpt ?? '',
      });
      return {
        key: { owner: 'content' as const, kind: 'review' as const, id: row.id, route },
        revision: refresh.nativePosition,
        sourceVersion: row.sourceVersion,
        names: doc.title === null ? [] : [doc.title],
        descriptions: [doc.text],
        nameSort: doc.title,
      };
    });
    for (const id of refresh.removed) {
      if (!requested.has(id) || seen.has(id)) throw new TypeError('Invalid review receiving removal');
      seen.add(id);
    }
    if (seen.size !== requested.size) throw new TypeError('Review receiving refresh is incomplete');
    const actions = secondScopeDiscoveryDocumentActions(
      registry,
      {
        owner: 'content',
        snapshot: {
          partition: refresh.partition,
          position: refresh.nativePosition,
          complete: true,
          records,
        },
      },
      ids.map((id) => ({ owner: 'content', kind: 'review', id, route: routeOf(id)! })),
    );
    const prepared = await prepareBoundedSortKeys(
      transport,
      discoveryIndexName(target.prefix, target.generation),
      actions,
    );
    if (context) projectionRemaining(context);
    return prepared;
  }
  async function applyReviews(actions: readonly SecondScopeDiscoveryIndexAction[], held: HeldDiscoveryTarget) {
    if (
      actions.length > 100 ||
      actions.some((action) => {
        const key = parseDiscoveryDocumentKey(registry, action.id);
        return key.owner !== 'content' || key.kind !== 'review';
      })
    )
      throw new TypeError('Invalid review receiving actions');
    await applyActions(actions, true, null, { held });
  }
  async function applyNativeActions(actions: readonly AnyDiscoveryIndexAction[]) {
    if (actions.length > 100) throw new RangeError('Metadata discovery write exceeds its native batch bound');
    await assertDiscoveryCapabilityBinding(pool, target, metadataProducers);
    const prepared = await prepareBoundedSortKeys(search, discoveryIndexName(target.prefix, target.generation), [
      ...actions,
    ]);
    const result = await applyActions(prepared, false, (id) => parseDiscoveryDocumentKey(registry, id));
    await assertDiscoveryCapabilityBinding(pool, target, metadataProducers);
    return result;
  }
  async function hasMetadataPopulation(kind: DiscoveryMetadataKind) {
    metadataPopulationOwners ??= withConnection(pool, async (client) => {
      const result = await client.query<{ owner: string }>(
        `SELECT owner FROM search.discovery_population
        WHERE partition_no=0 AND prefix=$1 AND generation=$2
        AND owner=ANY($3::text[])`,
        [target.prefix, target.generation, ['collection', 'review', 'realm', 'template']],
      );
      return new Set(result.rows.map(({ owner }) => owner));
    }).catch((error) => {
      metadataPopulationOwners = undefined;
      throw error;
    });
    return (await metadataPopulationOwners).has(kind);
  }
  function prepareOwnerPageActions(
    kind: DiscoveryMetadataKind,
    partition: number,
    snapshot: {
      position: bigint;
      keys: readonly import('./discovery-documents.ts').SecondScopeDiscoveryKey[];
      records: readonly import('./discovery-documents.ts').SecondScopeDiscoveryRecord[];
    },
  ) {
    const producer = metadataProducers[kind];
    if (!producer || producer.owner !== (kind === 'collection' ? 'commerce' : 'content'))
      throw new Error(`Native ${kind} discovery producer is not registered`);
    if (snapshot.position < 0n || snapshot.position > 9_223_372_036_854_775_807n)
      throw new TypeError(`Native ${kind} discovery observation has an invalid position`);
    if (!Array.isArray(snapshot.keys) || snapshot.keys.length > 100)
      throw new RangeError(`Native ${kind} discovery page exceeds its raw-key bound`);
    const seen = new Set<string>();
    for (const key of snapshot.keys) {
      if (key.kind !== kind || seen.has(key.id))
        throw new TypeError(`Native ${kind} discovery page returned a duplicate or foreign identity`);
      seen.add(key.id);
    }
    return secondScopeDiscoveryDocumentActions(
      registry,
      {
        owner: producer.owner,
        snapshot: { partition, position: snapshot.position, complete: true, records: snapshot.records },
      },
      snapshot.keys,
    );
  }
  async function prepareOwnerActions(kind: DiscoveryMetadataKind, partition: number, ids: readonly string[]) {
    const producer = metadataProducers[kind];
    if (!producer) throw new Error(`Native ${kind} discovery producer is not ready`);
    if (!Array.isArray(ids) || ids.length > 100 || new Set(ids).size !== ids.length)
      throw new RangeError('Metadata discovery read exceeds its bound or repeats an identity');
    await assertDiscoveryCapabilityBinding(pool, target, metadataProducers);
    const snapshot = await producer.read(partition, ids);
    if (snapshot.epoch !== undefined) {
      const epoch = await withConnection(
        pool,
        async (client) =>
          (
            await client.query<{ native_epoch: number | null }>(
              `SELECT native_epoch FROM search.discovery_population WHERE partition_no=$1 AND prefix=$2 AND generation=$3 AND owner=$4`,
              [partition, target.prefix, target.generation, kind],
            )
          ).rows[0]?.native_epoch,
      );
      if (epoch !== null && epoch !== undefined && epoch !== snapshot.epoch)
        throw new DiscoveryProducerCoverageError({ missingKinds: [], unsupportedKinds: [kind], duplicateKinds: [] });
    }
    await assertDiscoveryCapabilityBinding(pool, target, metadataProducers);
    if (
      snapshot.position < 0n ||
      snapshot.position > 9_223_372_036_854_775_807n ||
      !Array.isArray(snapshot.keys) ||
      snapshot.keys.length !== ids.length ||
      snapshot.keys.some((key) => key.kind !== kind || !ids.includes(key.id)) ||
      new Set(snapshot.keys.map(({ id }) => id)).size !== ids.length
    )
      throw new TypeError(`Native ${kind} discovery read did not settle every requested identity`);
    const actions = prepareOwnerPageActions(kind, partition, snapshot);
    if (actions.length !== ids.length) throw new TypeError(`Native ${kind} discovery action set is incomplete`);
    return { position: snapshot.position, keys: snapshot.keys, records: snapshot.records, actions };
  }
  async function projectOwner(kind: DiscoveryMetadataKind, partition: number, ids: readonly string[]) {
    if (!(await hasMetadataPopulation(kind))) return;
    const snapshot = await prepareOwnerActions(kind, partition, ids);
    return applyNativeActions(snapshot.actions);
  }
  async function ownerPosition(kind: DiscoveryMetadataKind, partition: number) {
    const producer = metadataProducers[kind];
    if (!producer) throw new Error(`Native ${kind} discovery producer is not ready`);
    const value = await producer.position(partition);
    if (value < 0n || value > 9_223_372_036_854_775_807n) throw new TypeError(`Native ${kind} position is invalid`);
    return value;
  }
  /**
   * Works whose indexed credited names cite one of these creators, in every partition of this family.
   * A creator's rename, merge or concealment re-projects these works; each returned key routes to its own partition.
   */
  async function readCreditDependents(query: CreditDependentQuery): Promise<CreditDependents> {
    const index = discoveryIndexName(target.prefix, target.generation);
    await checkDocumentMapping();
    const found = new Map<string, DiscoveryKey>();
    const chunks = 'creators' in query ? chunksOf(query.creators, 256) : [[]];
    let run: CreditDependentRun | undefined;
    for (const chunk of chunks) {
      let after: unknown[] | undefined;
      for (;;) {
        const response = await search.request<unknown>(
          'POST',
          `/${index}/_search`,
          {
            size: 500,
            track_total_hits: false,
            _source: ['id', 'route', 'kind'],
            query: {
              bool: {
                filter: [{ term: { document_format: DISCOVERY_DOCUMENT_FORMAT } }, creditDependentClause(query, chunk)],
              },
            },
            sort: [{ identity: 'asc' }],
            ...(after === undefined ? {} : { search_after: after }),
          },
          { query: { allow_partial_search_results: false } },
        );
        const body = response.body;
        if (response.status !== 200 || !record(body) || !record(body.hits) || !Array.isArray(body.hits.hits))
          throw new SearchUnavailableError('Credited-name dependents are unavailable');
        assertCompleteSearch(body);
        const hits = body.hits.hits as {
          _source?: { id?: unknown; route?: unknown; kind?: unknown };
          sort?: unknown[];
        }[];
        if (hits.length > 500 || !record(body._shards) || body._shards.total === 0)
          throw new SearchUnavailableError('Invalid credited-name dependent page');
        // Keep the small result and overlapping creator chunks on the ordinary path.
        if (hits.length === 500 && chunks.length === 1) run ??= new CreditDependentRun(registry);
        for (const hit of hits) {
          const source = hit._source;
          if (typeof source?.id !== 'string' || typeof source.kind !== 'string' || typeof source.route !== 'number')
            throw new SearchUnavailableError('Credited-name dependent is malformed');
          const key: DiscoveryKey = { owner: 'semantic', kind: source.kind, id: source.id, route: source.route };
          if (run) run.append(key, hit.sort);
          else found.set(`${source.kind}:${source.id}`, key);
        }
        if (hits.length < 500) break;
        after = hits.at(-1)?.sort;
        if (after === undefined) throw new SearchUnavailableError('Credited-name dependent page lost its cursor');
      }
    }
    return run ?? [...found.values()];
  }
  const creatorDependents = batchCreditDependentLookups(
    (creators) => readCreditDependents({ creators }),
    async (creators) => {
      const index = discoveryIndexName(target.prefix, target.generation);
      await checkDocumentMapping();
      const result = await search.request<unknown>(
        'POST',
        `/${index}/_search`,
        {
          size: 1,
          track_total_hits: false,
          _source: false,
          sort: ['_doc'],
          query: {
            bool: {
              filter: [
                { term: { document_format: DISCOVERY_DOCUMENT_FORMAT } },
                creditDependentClause({ creators }, creators),
              ],
            },
          },
        },
        { query: { allow_partial_search_results: false } },
      );
      if (result.status !== 200 || !record(result.body)) return false;
      assertCompleteSearch(result.body);
      const { _shards, hits } = result.body;
      return (
        record(_shards) &&
        typeof _shards.total === 'number' &&
        _shards.total > 0 &&
        record(hits) &&
        Array.isArray(hits.hits) &&
        hits.hits.length === 0
      );
    },
  );
  function creditDependents(query: CreditDependentQuery) {
    return 'creators' in query ? creatorDependents(query.creators) : readCreditDependents(query);
  }
  return {
    project,
    createBookBirthAdmission: () =>
      createBookBirthAdmission(
        dispatchBookBirths,
        (result) => awaitRelayTransport(pool, () => result),
        DISCOVERY_BOOK_REFRESH_SPACING_MS / 2,
      ),
    creditDependents,
    prepareRepair,
    applyRepair,
    prepareReviews,
    applyReviews,
    applyNativeActions,
    hasMetadataPopulation,
    prepareOwnerPageActions,
    prepareOwnerActions,
    projectOwner,
    ownerPosition,
    metadataProducers,
    registry,
    target,
    listing,
  };
}

/** Terminal work is located from Search's own copy inventory, never inferred from a missing source. */
export async function eraseDiscoveryAccount(
  pool: Pool,
  search: OpenSearch,
  registry: DiscoveryRegistry,
  accountId: string,
  inputLimit = 100,
) {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid erasure Account key');
  if (!Number.isInteger(inputLimit) || inputLimit < 1 || inputLimit > 100)
    throw new RangeError('Invalid erasure copy limit');
  const copies = await withConnection(pool, async (client) => {
    if (!(await readErasureStatus(client, accountId))) return null;
    return (
      await client.query<DiscoveryTarget & { position: string; state: string }>(
        `SELECT c.prefix,c.generation::float8 AS generation,
      g.index_uuid AS uuid,g.incarnation::text,c.position::text,g.state FROM search.discovery_copy c
      JOIN search.discovery_generation g ON g.partition_no=0 AND g.prefix=c.prefix AND g.generation=c.generation
      WHERE c.route=$1 AND c.source_id=$2 AND c.kind='account' ORDER BY c.prefix,c.generation LIMIT $3`,
        [route, accountId, inputLimit],
      )
    ).rows;
  });
  if (copies === null) return;
  for (const target of copies) {
    await locateAccount(pool, target, { owner: 'accounts', kind: 'account', route, id: accountId }, false);
    await withDiscoveryTarget(
      pool,
      search,
      target,
      async (client, index) => {
        const {
          rows: [head],
        } = await client.query<{ position: string }>(
          'SELECT position::text FROM core.partition WHERE partition_no=$1',
          [partitionOf(route)],
        );
        if (!head || BigInt(head.position) < BigInt(target.position))
          throw new Error('Erasure source position rewound');
        await writeDiscoveryActions(search, registry, index, [
          {
            op: 'delete',
            id: discoveryDocumentId(registry, { owner: 'accounts', kind: 'account', route, id: accountId }),
            version: BigInt(head.position),
          },
        ]);
        const merged = await search.request<{ _shards?: { failed?: number } }>(
          'POST',
          `/${index}/_forcemerge`,
          undefined,
          { query: { only_expunge_deletes: true } },
        );
        validateRefreshResponse(merged.status, merged.body);
        const cleared = await search.request('POST', `/${index}/_cache/clear`);
        validateRefreshResponse(cleared.status, cleared.body);
      },
      true,
    );
    await withConnection(pool, (client) =>
      client.query(
        "DELETE FROM search.discovery_copy WHERE route=$1 AND source_id=$2 AND prefix=$3 AND generation=$4 AND kind='account'",
        [route, accountId, target.prefix, target.generation],
      ),
    );
    await resolveLateErasureItem({ pool }, { accountId, participant: 'search', locator: copyLocator(target) });
  }
  if (copies.length === inputLimit) return; // A bounded page is never an all-copy acknowledgement.
  // All-copy Search participation owns the final ACK, including Source and retained snapshots.
}

/** A physically deleted generation may still own an open erasure locator. */
export async function registerRetiredErasure(pool: Pool, target: DiscoveryTarget, accountId: string) {
  return runCommand(pool, { maintenance: true, partition: discoveryPartition(accountId) }, async (tx) => {
    await tx.query('INSERT INTO search.discovery_erasure(route,account_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [
      routeOf(accountId),
      accountId,
    ]);
    await recordLateErasureItem(tx, { accountId, participant: 'search', locator: copyLocator(target) });
    return {
      value: true,
      events: [{ type: 'com.rezics.access.account-updated.v1', subject: accountId, data: { accountId } }],
    };
  });
}

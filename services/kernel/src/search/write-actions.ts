import { bulkLines, type IndexAction, type SubjectDocument } from './document.ts';
import { OpenSearchResponseTooLargeError, SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { isDeepStrictEqual } from 'node:util';
import type { DiscoveryRegistry } from './discovery.ts';
import {
  discoveryBulkBody,
  validateDiscoveryDocumentFormat,
  type AnyDiscoveryIndexAction,
} from './discovery-documents.ts';
import { assertCompleteSearch } from './complete-search.ts';

/** A bulk write did not establish its required index visibility guarantee. */
export class IndexWriteError extends Error {
  readonly items: unknown[];

  constructor(items: unknown[]) {
    super('One or more search index bulk items failed');
    this.name = 'IndexWriteError';
    this.items = items;
  }
}

/** A complete visible winner has this key and immutable external version, but a different body. */
export class DiscoveryVersionCollision extends IndexWriteError {
  constructor() {
    // Never attach the indexed document to a maintenance error.
    super([]);
    this.name = 'DiscoveryVersionCollision';
  }
}

type BulkItem = Record<string, unknown>;
type BulkResponse = { errors?: unknown; items?: unknown };
type RefreshResponse = { _shards?: unknown };

export type BookWriteCoordinates = Readonly<{ sequence: number; primaryTerm: number }>;
type BookWrites = ReadonlyMap<string, BookWriteCoordinates>;

const noBookWrites: BookWrites = new Map();

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function writeError(items: unknown[]): never {
  throw new IndexWriteError(items);
}

function safeInteger(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

function completeShards(shards: unknown): boolean {
  if (!isRecord(shards)) return false;
  return (
    safeInteger(shards.total, 1) &&
    shards.successful === shards.total &&
    shards.failed === 0 &&
    (shards.failures === undefined || (Array.isArray(shards.failures) && shards.failures.length === 0))
  );
}

function validateBulkResponse(
  response: unknown,
  target: string,
  actions: readonly Pick<IndexAction<SubjectDocument>, 'op' | 'id' | 'version'>[],
  exact = false,
): boolean {
  if (!isRecord(response) || typeof response.errors !== 'boolean' || !Array.isArray(response.items))
    return writeError([response]);

  const items = response.items as unknown[];
  if (items.length !== actions.length) return writeError(items);

  let hasConflict = false;
  for (let index = 0; index < actions.length; index += 1) {
    const action = actions[index]!;
    const item = items[index];
    const operationName = action.op;
    if (!isRecord(item) || Object.keys(item).length !== 1 || !isRecord(item[operationName])) return writeError([item]);

    const result = item[operationName] as BulkItem;
    // Native bulk items are positional. Never let an otherwise successful receipt
    // for a different key or physical target settle this action.
    if (result._id !== action.id || result._index !== target) return writeError(items);
    const status = result.status;
    if (typeof status !== 'number' || !Number.isInteger(status)) return writeError([item]);
    const hasItemError = result.error !== undefined;

    if (status === 409 && isRecord(result.error)) {
      const error = result.error;
      // BulkItemResponse emits failure identity and the engine error, not a
      // winning _version, result or shard-success receipt. Do not invent those.
      if (
        error.type !== 'version_conflict_engine_exception' ||
        typeof error.reason !== 'string' ||
        error.reason.length === 0 ||
        error.index !== target ||
        typeof error.index_uuid !== 'string' ||
        error.index_uuid.length === 0 ||
        typeof error.shard !== 'string' ||
        !/^(0|[1-9][0-9]*)$/.test(error.shard) ||
        ['_version', 'result', '_shards', '_seq_no', '_primary_term', 'forced_refresh'].some((key) =>
          Object.hasOwn(result, key),
        )
      )
        return writeError(items);
      hasConflict = true;
      continue;
    }

    if (
      hasItemError ||
      !(
        safeInteger(result._version, 1) ||
        (exact && typeof result._version === 'string' && /^[1-9][0-9]{0,18}$/.test(result._version))
      ) ||
      BigInt(String(result._version)) !== action.version ||
      !safeInteger(result._seq_no, 0) ||
      !safeInteger(result._primary_term, 1) ||
      !completeShards(result._shards) ||
      (result.forced_refresh !== undefined && typeof result.forced_refresh !== 'boolean')
    )
      return writeError(items);
    if (
      operationName === 'index' &&
      ((status === 200 && result.result === 'updated') || (status === 201 && result.result === 'created'))
    )
      continue;
    if (
      operationName === 'delete' &&
      ((status === 200 && result.result === 'deleted') || (status === 404 && result.result === 'not_found'))
    )
      continue;
    return writeError(items);
  }

  if (response.errors !== hasConflict) return writeError(items);
  return hasConflict;
}

/** Revalidate a retained actual native item response, including its physical key and external version. */
export function validateIndexWriteReceipt(
  response: unknown,
  target: string,
  actions: readonly Pick<IndexAction, 'op' | 'id' | 'version'>[],
): void {
  if (validateBulkResponse(response, target, actions)) throw new IndexWriteError([response]);
}

/** Retain the original evidence fields used by the validator, including the actual shard totals. */
export function retainIndexWriteItem(response: unknown, target: string, action: IndexAction) {
  return retainIndexWriteItems(response, target, [action])[0]!;
}

export function retainIndexWriteItems(response: unknown, target: string, actions: readonly IndexAction[]) {
  validateIndexWriteReceipt(response, target, actions);
  const { items } = response as { items: Record<IndexAction['op'], BulkItem>[] };
  return actions.map((action, i) => compactIndexWriteItem(items[i]![action.op], action.op));
}

function compactIndexWriteItem(item: BulkItem, op: IndexAction['op']) {
  const { _index, _id, _version, _seq_no, _primary_term, _shards, status, result, forced_refresh } = item;
  const { total, successful, failed, failures } = _shards as BulkItem;
  return {
    errors: false,
    items: [
      {
        [op]: {
          _index,
          _id,
          _version,
          _seq_no,
          _primary_term,
          status,
          result,
          _shards: { total, successful, failed, ...(failures !== undefined && { failures }) },
          ...(forced_refresh !== undefined && { forced_refresh }),
        },
      },
    ],
  };
}

/** Revalidate an actual mixed bulk item response with exact signed-bigint versions. */
export function validateDiscoveryWriteReceipt(
  response: unknown,
  target: string,
  actions: readonly AnyDiscoveryIndexAction[],
): void {
  if (validateBulkResponse(response, target, actions, true)) throw new IndexWriteError([response]);
}

function needsWireSourceProof(value: unknown): boolean {
  if (typeof value === 'string') return /^-?\d{16,}$/.test(value) && !Number.isSafeInteger(Number(value));
  if (typeof value === 'number') return Number.isInteger(value) && !Number.isSafeInteger(value);
  return value !== null && typeof value === 'object' && Object.values(value).some(needsWireSourceProof);
}

async function verifyOriginalBookSource(search: OpenSearch, index: string, action: AnyDiscoveryIndexAction) {
  if (action.op !== 'index' || !search.verifyRefreshedSource)
    throw new SearchUnavailableError('Exact Discovery Book source proof is unavailable');
  const source = JSON.stringify(action.document);
  if (!isDeepStrictEqual(JSON.parse(source), action.document))
    throw new SearchUnavailableError('Exact Discovery Book source cannot be serialized');
  await search.verifyRefreshedSource({ index, id: action.id, version: action.version, source });
}

/** Prove every original Book winner inside the caller's physical writer custody. */
export async function verifyDiscoveryBookBirthVisibility(
  search: OpenSearch,
  index: string,
  actions: readonly AnyDiscoveryIndexAction[],
  writes: BookWrites = noBookWrites,
): Promise<BookWrites> {
  let winners: Awaited<ReturnType<typeof readDiscoveryBookWinners>>;
  try {
    winners = await readDiscoveryBookWinners(search, index, actions, writes.size > 0);
  } catch (error) {
    if (!(error instanceof OpenSearchResponseTooLargeError) || !actions.length) throw error;
    if (actions.length === 1) {
      await verifyOriginalBookSource(search, index, actions[0]!);
      return noBookWrites;
    }
    // All subsets read after the same refresh. The caller settles only after
    // the complete batch has proved its winners.
    const middle = Math.floor(actions.length / 2);
    const left = await verifyDiscoveryBookBirthVisibility(search, index, actions.slice(0, middle), writes);
    const right = await verifyDiscoveryBookBirthVisibility(search, index, actions.slice(middle), writes);
    return new Map([...left, ...right]);
  }
  return verifyDiscoveryBookWinners(search, index, actions, winners, writes);
}

/** Share an exact physical read. Each home still needs native settlement of its own attempt. */
export function verifyDiscoveryBookBirthGroups(
  search: OpenSearch,
  index: string,
  groups: readonly { actions: readonly AnyDiscoveryIndexAction[]; writes?: BookWrites }[],
): Promise<BookWrites>[] {
  const winners = readDiscoveryBookWinners(
    search,
    index,
    groups.flatMap(({ actions }) => actions),
    groups.some(({ writes }) => (writes?.size ?? 0) > 0),
  );
  return groups.map(({ actions, writes }) =>
    winners.then(
      (hits) => verifyDiscoveryBookWinners(search, index, actions, hits, writes),
      (error: unknown) => {
        if (error instanceof OpenSearchResponseTooLargeError)
          return verifyDiscoveryBookBirthVisibility(search, index, actions, writes);
        throw error;
      },
    ),
  );
}

async function readDiscoveryBookWinners(
  search: OpenSearch,
  index: string,
  actions: readonly AnyDiscoveryIndexAction[],
  coordinates: boolean,
) {
  type Reply = { _shards?: { total?: number }; hits?: { hits?: unknown[] } };
  const ids = new Set(actions.map(({ id }) => id));
  if (ids.size !== actions.length) throw new SearchUnavailableError('Discovery Book publication winner changed');
  const { status, body } = await search.request<Reply>(
    'POST',
    `/${index}/_search`,
    {
      size: actions.length,
      version: true,
      ...(coordinates && { seq_no_primary_term: true }),
      track_total_hits: false,
      query: { ids: { values: [...ids] } },
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(body);
  const hits = body.hits?.hits;
  if (status !== 200 || body._shards?.total !== 1 || !Array.isArray(hits) || hits.length > actions.length)
    throw new SearchUnavailableError('Discovery Book publication is not search-visible');
  const byId = new Map<string, Record<string, unknown>>();
  for (const hit of hits) {
    if (!isRecord(hit) || typeof hit._id !== 'string' || !ids.has(hit._id) || hit._index !== index || byId.has(hit._id))
      throw new SearchUnavailableError('Discovery Book publication winner changed');
    byId.set(hit._id, hit);
  }
  return byId;
}

async function verifyDiscoveryBookWinners(
  search: OpenSearch,
  index: string,
  actions: readonly AnyDiscoveryIndexAction[],
  byId: ReadonlyMap<string, Record<string, unknown>>,
  writes: BookWrites = noBookWrites,
): Promise<BookWrites> {
  if (actions.some(({ id }) => !byId.has(id)))
    throw new SearchUnavailableError('Discovery Book publication is not search-visible');
  const qualified = new Map<string, BookWriteCoordinates>();
  for (const action of actions) {
    const hit = byId.get(action.id);
    if (action.op !== 'index' || !hit || String(hit._version) !== action.version.toString())
      throw new SearchUnavailableError('Discovery Book publication winner changed');
    // The general transport normalizes unsafe wire integers to strings.
    // Compare the stored bytes wherever that could conceal a source type change.
    if (needsWireSourceProof(action.document)) {
      await verifyOriginalBookSource(search, index, action);
      continue;
    }
    if (!isDeepStrictEqual(hit._source, action.document))
      throw new SearchUnavailableError('Discovery Book publication winner changed');
    const write = writes.get(action.id);
    if (write && write.sequence === hit._seq_no && write.primaryTerm === hit._primary_term)
      qualified.set(action.id, write);
  }
  return qualified;
}

function bookWriteCoordinates(item: BulkItem): BookWriteCoordinates {
  const { _seq_no: sequence, _primary_term: primaryTerm } = item;
  if (!safeInteger(sequence, 0) || !safeInteger(primaryTerm, 1)) return writeError([item]);
  return { sequence, primaryTerm };
}

function discoveryBookWrites(response: unknown, actions: readonly AnyDiscoveryIndexAction[]): BookWrites {
  const items = (response as { items: Record<IndexAction['op'], BulkItem>[] }).items;
  const writes = new Map<string, BookWriteCoordinates>();
  for (const [offset, { id, op }] of actions.entries()) {
    const item = items[offset]![op];
    if (item.status !== 409) writes.set(id, bookWriteCoordinates(item));
  }
  return writes;
}

/** Validate the entire positional reply before releasing any home to its refresh.
 * A valid conflict still needs the same exact winner proof as a successful index. */
export async function writeDiscoveryBookBirthItems(
  search: OpenSearch,
  index: string,
  uuid: string,
  entries: readonly { action: AnyDiscoveryIndexAction; body: string }[],
): Promise<(BookWriteCoordinates | IndexWriteError | undefined)[]> {
  if (!search.bulkRaw) throw new TypeError('Discovery requires the native exact-version transport');
  const response = await search.bulkRaw<unknown>(entries.map(({ body }) => body).join(''), {
    query: { refresh: 'false', require_alias: true, wait_for_active_shards: 'all' },
  });
  if (!isRecord(response) || typeof response.errors !== 'boolean' || !Array.isArray(response.items))
    return writeError([response]);
  const items: unknown[] = response.items;
  if (items.length !== entries.length) return writeError(items);
  let hasErrors = false;
  const results = entries.map(({ action }, i) => {
    const item = items[i];
    if (!isRecord(item) || Object.keys(item).length !== 1 || !isRecord(item.index)) return writeError(items);
    const result = item.index;
    if (action.op !== 'index' || result._id !== action.id || result._index !== index) return writeError(items);
    if (result.error === undefined) {
      validateBulkResponse({ errors: false, items: [item] }, index, [action], true);
      return bookWriteCoordinates(result);
    }
    hasErrors = true;
    if (
      !isRecord(result.error) ||
      (result.error.index !== undefined && result.error.index !== index) ||
      (result.error.index_uuid !== undefined && result.error.index_uuid !== uuid)
    )
      return writeError(items);
    if (result.status === 409) {
      validateBulkResponse({ errors: true, items: [item] }, index, [action], true);
      return;
    }
    // A native item failure carries its status and exception, without any success receipt.
    if (
      !safeInteger(result.status, 400) ||
      result.status > 599 ||
      typeof result.error.type !== 'string' ||
      !result.error.type ||
      result.error.type === 'version_conflict_engine_exception' ||
      typeof result.error.reason !== 'string' ||
      !result.error.reason ||
      ['_version', 'result', '_shards', '_seq_no', '_primary_term', 'forced_refresh'].some((k) =>
        Object.hasOwn(result, k),
      )
    )
      return writeError(items);
    return new IndexWriteError([item]);
  });
  if (response.errors !== hasErrors) return writeError(items);
  return results;
}

/** Native mixed writer. Only the original Book birth relay can defer the visibility proof. */
export async function writeDiscoveryActions(
  search: OpenSearch,
  registry: DiscoveryRegistry,
  index: string,
  actions: readonly AnyDiscoveryIndexAction[],
  deferVisibility?: true,
): Promise<
  { bulk: unknown; recoveryRefresh?: RefreshResponse; visibilityPending?: true; bookWrites?: BookWrites } | undefined
> {
  if (actions.length === 0) return;
  if (!search.bulkRaw) throw new TypeError('Discovery requires the native exact-version transport');
  const response = await search.bulkRaw<unknown>(
    discoveryBulkBody(registry, index, actions, { writeAlias: `${index}-write`, replayDeletes: true }),
    { query: { refresh: deferVisibility ? 'false' : 'wait_for', require_alias: true, wait_for_active_shards: 'all' } },
  );
  const hasConflicts = validateBulkResponse(response, index, actions, true);
  // A replay can share the ordinary visibility barrier after releasing writer
  // custody. Its conflict grants no coordinates and still needs an exact winner.
  if (deferVisibility)
    return { bulk: response, visibilityPending: true, bookWrites: discoveryBookWrites(response, actions) };
  if (!hasConflicts) return { bulk: response };
  const refreshed = await search.request<RefreshResponse>('POST', `/${index}/_refresh`);
  validateRefreshResponse(refreshed.status, refreshed.body);
  if (!isRecord(response) || !Array.isArray(response.items)) return writeError([response]);
  const receiptItems: unknown[] = response.items;
  const conflicts = actions.filter((action, offset) => {
    const item = receiptItems[offset];
    const receipt = isRecord(item) ? item[action.op] : undefined;
    return isRecord(receipt) && receipt.status === 409;
  });
  const observed = await search.request<unknown>(
    'POST',
    `/${index}/_search`,
    {
      size: conflicts.length,
      version: true,
      query: { ids: { values: conflicts.map(({ id }) => id) } },
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(observed.body);
  if (!isRecord(observed.body) || !isRecord(observed.body.hits) || !Array.isArray(observed.body.hits.hits))
    return writeError([observed.body]);
  const winners = new Map<string, Record<string, unknown>>();
  for (const hit of observed.body.hits.hits) {
    if (!isRecord(hit) || typeof hit._id !== 'string' || hit._index !== index || winners.has(hit._id))
      return writeError([hit]);
    winners.set(hit._id, hit);
  }
  for (const action of conflicts) {
    const winner = winners.get(action.id);
    if (action.op !== 'index' || !winner || String(winner._version) !== action.version.toString())
      return writeError([winner]);
    const document = validateDiscoveryDocumentFormat(registry, winner._source);
    if (document.identity !== action.id || document.source_position !== action.version.toString())
      return writeError([winner]);
    if (!isDeepStrictEqual(document, action.document)) throw new DiscoveryVersionCollision();
  }
  return { bulk: response, recoveryRefresh: refreshed.body };
}

export function validateRefreshResponse(status: number, response: unknown): void {
  if (!Number.isInteger(status) || status < 200 || status >= 300 || !isRecord(response)) return writeError([response]);

  if (!completeShards(response._shards)) return writeError([response]);
}

/**
 * Write one batch to a physical index, preserving external versions and complete bodies.
 * Return only after every action is visible to search, including independently winning
 * writes behind accepted external-version conflicts.
 */
export async function writeIndexActions<Document extends SubjectDocument>(
  search: OpenSearch,
  index: string,
  actions: readonly IndexAction<Document>[],
  options: Readonly<{
    rejectConflicts?: boolean;
    writeAlias?: string;
    versionConflict?: 'reject';
    timeoutMs?: number;
  }> = {},
): Promise<void> {
  const response = await search.bulk<BulkResponse>(bulkLines(options.writeAlias ?? index, actions), {
    query: {
      ...(options.writeAlias ? { require_alias: true, wait_for_active_shards: 'all' } : {}),
      refresh: 'wait_for',
    },
    ...(options.timeoutMs === undefined ? {} : { timeoutMs: options.timeoutMs }),
  });
  const hasConflict = validateBulkResponse(response, index, actions);

  if (hasConflict) {
    // A refresh proves visibility, not which current Source/native writer won.
    if (options.rejectConflicts || options.versionConflict === 'reject') throw new IndexWriteError([response]);
    const refresh = await search.request<RefreshResponse>('POST', `/${index}/_refresh`);
    validateRefreshResponse(refresh.status, refresh.body);
  }
}

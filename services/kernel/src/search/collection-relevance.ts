import { readTextExpression } from '@rezics/search-text';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/contract.ts';
import { assertCompleteSearch } from './complete-search.ts';
import { subjectIndexName } from './indices.ts';
import { type OpenSearch, OpenSearchError, SearchUnavailableError } from './opensearch.ts';
import { completePhysicalShards } from './physical-pit.ts';
import type { SearchHit } from './query.ts';
import { admitHitPayload } from './query-payload.ts';
import { HIT_TEMPLATE, SCOPE_HIT_TEMPLATE } from './query-templates.ts';
import { compileText, type TextNode } from './text.ts';

type Shards = { total: number; successful: number; failed: number; skipped: number; failures?: unknown[] };
type Creation = { status: number; body: { pit_id?: string; _shards?: Shards } };

/** Visitor storage owns physical opens even when no result can be committed. */
export type VisitorPit = {
  deadline: number;
  open(
    target: string,
    uuid: string,
    shards: number,
    dispatch: (search: OpenSearch, timeoutMs: number) => Promise<Creation>,
  ): Promise<Creation>;
  verify(): Promise<void>;
  observed(locator: string, reader: string, expires: number): void;
};
type RelevancePage = {
  pit_id?: string;
  _shards: Shards;
  hits: {
    hits: {
      _id: string;
      _index: string;
      _score: number;
      _source: { partition: number; security_revision: number };
      sort: [number, string];
      matched_queries?: string[];
    }[];
  };
};

type RelevanceInput = {
  search: OpenSearch;
  prefix: string;
  generation: number;
  indexUuid: string;
  text: TextNode;
  ids: readonly string[];
  deadline: number;
};

const MAX_READER_BYTES = 65_536;
const KEEP_ALIVE_MS = 300_000;

function restart(): never {
  throw new ProblemError('search_restart_required');
}

export function validCollectionPit(pit: unknown): pit is string {
  // A close must name one opaque native context. OpenSearch also accepts a delete-all selector.
  return typeof pit === 'string' && pit !== '_all' && /^[A-Za-z0-9_+/=-]+$/.test(pit);
}

/** Private Library claim state. Request identity and current authorization belong to the enclosing episode. */
function decodeReader(reader: string) {
  if (typeof reader !== 'string' || Buffer.byteLength(reader) > MAX_READER_BYTES) restart();
  let fields: unknown;
  try {
    fields = JSON.parse(reader);
  } catch {
    restart();
  }
  if (!Array.isArray(fields) || fields.length !== 6) restart();
  const [template, target, uuid, shards, pit, expires] = fields as unknown[];
  if (
    template !== SCOPE_HIT_TEMPLATE ||
    typeof target !== 'string' ||
    typeof uuid !== 'string' ||
    typeof shards !== 'number' ||
    !Number.isSafeInteger(shards) ||
    shards < 1 ||
    !validCollectionPit(pit) ||
    typeof expires !== 'number' ||
    !Number.isSafeInteger(expires) ||
    expires <= Date.now()
  )
    restart();
  return { target, uuid, shards, pit, expires };
}

function complete(shards: Shards | undefined, expected: number) {
  return (
    shards?.total === expected &&
    completePhysicalShards(shards) &&
    shards.skipped === 0 &&
    (shards.failures === undefined || (Array.isArray(shards.failures) && shards.failures.length === 0))
  );
}

function lostContext(status: number, body: unknown) {
  type Reason = { type?: string };
  type Failure = { reason?: Reason };
  const { error, _shards } = (body ?? {}) as {
    error?: Reason & { root_cause?: Reason[]; failed_shards?: Failure[] };
    _shards?: { failures?: Failure[] };
  };
  const missing = (reason?: Reason) =>
    reason?.type === 'search_context_missing_exception' ||
    reason?.type === 'point_in_time_not_found_exception' ||
    reason?.type === 'index_not_found_exception';
  const lostShard = (failures?: Failure[]) => Array.isArray(failures) && failures.some((item) => missing(item?.reason));
  return (
    status === 410 ||
    (status === 404 && (!error?.type || error.type === 'resource_not_found_exception')) ||
    missing(error) ||
    (Array.isArray(error?.root_cause) && error.root_cause.some(missing)) ||
    lostShard(error?.failed_shards) ||
    lostShard(_shards?.failures)
  );
}

/** The caller supplies every authorized current match and verifies its returned revision before disclosure. */
export async function readCollectionRelevance(input: RelevanceInput): Promise<readonly SearchHit[]> {
  return (await score(input)).hits;
}

/** Only the first nonempty group may open a reader. Subsequent groups have to prove that same PIT. */
export async function readPreparedCollectionRelevance(
  input: RelevanceInput & { reader: string | null; visit?: VisitorPit },
): Promise<{ hits: readonly SearchHit[]; reader: string | null }> {
  try {
    return await score(input, { reader: input.reader, ...(input.visit && { visit: input.visit }) });
  } catch (error) {
    if (error instanceof OpenSearchError && lostContext(error.status, error.body)) restart();
    throw error;
  }
}

/** The seal survives a failed close. Abandoned contexts expire without another renewal. */
export async function closePreparedCollectionRelevance(
  search: OpenSearch,
  reader: string,
  deadline: number,
): Promise<void> {
  try {
    const { pit } = decodeReader(reader);
    const timeoutMs = deadline - Date.now();
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) return;
    await search.request('DELETE', '/_search/point_in_time', { pit_id: [pit] }, { timeoutMs });
  } catch {
    // Best effort only. Never close a different locator or retry after the caller's deadline.
  }
}

async function score(
  { search, prefix, generation, indexUuid, text, ids, deadline }: RelevanceInput,
  prepared?: { reader: string | null; visit?: VisitorPit },
) {
  const target = subjectIndexName(prefix, generation);
  if (typeof indexUuid !== 'string' || !indexUuid.trim() || indexUuid === '_na_')
    throw new SearchUnavailableError('Missing Subject index identity');
  if (!Array.isArray(ids) || ids.length > 100)
    throw new RangeError('Collection relevance requires a bounded selection');
  const keys = [...ids];
  const requested = new Set(keys);
  if (requested.size !== keys.length || keys.some((id) => routeOf(id) === null))
    throw new TypeError('Collection relevance requires distinct routed Subject IDs');
  const retained = prepared && prepared.reader !== null ? decodeReader(prepared.reader) : null;
  const visit = prepared?.visit;
  if (visit) deadline = Math.min(deadline, visit.deadline, retained?.expires ?? Infinity);
  if (retained && (retained.target !== target || retained.uuid !== indexUuid)) restart();
  if (!keys.length && !retained) return { hits: [], reader: null };

  const expression = readTextExpression(text);
  if (!expression) throw new TypeError('Collection relevance requires admitted catalogue text');
  const compiled = compileText(expression, { field: 'search_text', prefix: 't' });
  const boost = compiled.leaves
    .filter((leaf) => !leaf.negated)
    .map((leaf) => leaf.value)
    .join(' ');

  function remaining() {
    const ms = deadline - Date.now();
    if (!Number.isFinite(deadline) || ms <= 0)
      throw new SearchUnavailableError('Collection relevance deadline expired');
    return ms;
  }

  // A complete response from fewer shards than this physical index owns cannot prove coverage.
  async function pinnedShards() {
    const { status, body } = await search.request<
      Record<string, { settings?: { index?: { uuid?: string; number_of_shards?: number | string } } }>
    >('GET', `/${target}/_settings`, undefined, {
      query: { filter_path: '*.settings.index.uuid,*.settings.index.number_of_shards,error,status' },
      timeoutMs: remaining(),
    });
    const settings = body?.[target]?.settings?.index;
    if (prepared && (status === 404 || (settings?.uuid && settings.uuid !== indexUuid))) restart();
    if (status !== 200 || settings?.uuid !== indexUuid || Object.keys(body).length !== 1)
      throw new SearchUnavailableError('Collection relevance index identity changed or is unavailable');
    const raw = settings.number_of_shards;
    const count = typeof raw === 'string' && /^[1-9][0-9]*$/.test(raw) ? Number(raw) : raw;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 1)
      throw new SearchUnavailableError('Collection relevance shard count is unavailable');
    return count;
  }

  const shards = await pinnedShards();
  if (retained && (retained.shards !== shards || retained.expires <= Date.now())) restart();
  let pit = retained?.pit;
  if (visit && pit) await visit.verify();
  if (prepared && !pit) {
    const dispatch = (client: OpenSearch, timeoutMs: number) =>
      client.request<Creation['body']>('POST', `/${target}/_search/point_in_time`, undefined, {
        query: { keep_alive: '5m', allow_partial_pit_creation: false },
        timeoutMs,
        ...(visit && { maxResponseBytes: 80 * 1024 }),
      });
    const opened = visit ? await visit.open(target, indexUuid, shards, dispatch) : await dispatch(search, remaining());
    if (
      opened.status !== 200 ||
      !validCollectionPit(opened.body?.pit_id) ||
      'error' in opened.body ||
      !complete(opened.body._shards, shards)
    )
      throw new SearchUnavailableError('Collection relevance could not pin every shard');
    pit = opened.body.pit_id;
  }

  // Bound renewal from before dispatch. An empty group still proves the PIT with a match-none filter.
  // Size zero can report early termination even for a complete native search.
  const expires = Date.now() + KEEP_ALIVE_MS;
  const reader = pit ? JSON.stringify([SCOPE_HIT_TEMPLATE, target, indexUuid, shards, pit, expires]) : null;
  if (reader && Buffer.byteLength(reader) > MAX_READER_BYTES)
    throw new SearchUnavailableError('Collection relevance reader exceeds its allowance');
  const { status, body } = await search.request<RelevancePage>(
    'POST',
    pit ? '/_search/template' : `/${target}/_search/template`,
    {
      id: prefix + (pit ? SCOPE_HIT_TEMPLATE : HIT_TEMPLATE),
      params: {
        ...(pit && { pit: { id: pit, keep_alive: '5m' } }),
        query: compiled.query,
        has_query: true,
        filter: keys.length ? { terms: { id: keys } } : { match_none: {} },
        has_filter: true,
        boost: JSON.stringify(boost),
        has_boost: true,
        sort: [{ _score: 'desc' }, { id: 'asc' }],
        size: Math.max(1, requested.size),
        has_after: false,
        has_overflow: false,
      },
    },
    {
      query: { allow_partial_search_results: false, request_cache: false, search_type: 'dfs_query_then_fetch' },
      timeoutMs: remaining(),
    },
  );
  if (pit && lostContext(status, body)) restart();
  assertCompleteSearch(body);
  if (status !== 200 || 'error' in body || !complete(body._shards, shards))
    throw new SearchUnavailableError('Collection relevance did not cover every shard');
  // A different locator has no independent proof of the same shard readers. Never adopt or delete it.
  if (pit && body.pit_id !== pit) restart();
  admitHitPayload(body, { sort: 'relevance', size: requested.size, generation }, prefix);
  if (body.hits.hits.length !== requested.size) {
    // A later authorized match absent from this immutable reader cannot appear by retrying it.
    if (retained) restart();
    throw new SearchUnavailableError('Collection relevance did not cover every requested Subject');
  }

  const hits = body.hits.hits.map((hit): SearchHit => {
    if (!requested.has(hit._id) || hit._score !== hit.sort[0] || hit._score < 0)
      throw new SearchUnavailableError('Collection relevance returned an unexpected Subject or score');
    return {
      id: hit._id,
      index: hit._index,
      partition: hit._source.partition,
      securityRevision: hit._source.security_revision,
      matched: [...(hit.matched_queries ?? [])],
      sort: [...hit.sort],
    };
  });
  if ((await pinnedShards()) !== shards) {
    if (prepared) restart();
    throw new SearchUnavailableError('Collection relevance shard count changed');
  }
  remaining();
  if (pit && expires <= Date.now()) restart();
  if (pit && reader) visit?.observed(pit, reader, expires);
  return { hits, reader };
}

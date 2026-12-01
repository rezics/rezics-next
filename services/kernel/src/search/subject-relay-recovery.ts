import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { assertCompleteSearch } from './complete-search.ts';
import { bulkLines, type IndexAction, type SubjectDocument } from './document.ts';
import { OpenSearchError, SearchUnavailableError, type OpenSearch } from './opensearch.ts';
import { IndexWriteError, retainIndexWriteItem, retainIndexWriteItems } from './write-actions.ts';

type SubjectRelaySubmission =
  | { kind: 'response'; items: (string | null)[]; failure?: IndexWriteError }
  | { kind: 'not_sent'; items: string[]; failure: OpenSearchError };

export const initialSubjectRelayRejectionProof = 'initial_index_not_sent';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function encodeRelayReceipt(action: IndexAction, bulk: unknown): string {
  return JSON.stringify({ op: action.op, version: String(action.version), bulk });
}

/** OpenSearch charges <http_request> before calling its bulk handler. Other failures can follow mutation. */
export async function submitSubjectRelay(
  search: OpenSearch,
  index: string,
  writeAlias: string,
  actions: readonly IndexAction[],
  { previousOutcomeUncertain = false }: { previousOutcomeUncertain?: boolean } = {},
): Promise<SubjectRelaySubmission> {
  let bulk: unknown;
  try {
    bulk = await search.bulk(bulkLines(writeAlias, actions), {
      query: { require_alias: true, wait_for_active_shards: 'all', refresh: 'wait_for' },
    });
  } catch (error) {
    if (
      previousOutcomeUncertain ||
      !(error instanceof OpenSearchError) ||
      error.status !== 429 ||
      error.type !== 'circuit_breaking_exception' ||
      !/^\[(parent|in_flight_requests)\] Data too large, data for \[<http_request>\]/.test(error.reason ?? '')
    )
      throw error;
    return {
      kind: 'not_sent',
      items: actions.map((action) =>
        JSON.stringify({
          rejected: 'http_request',
          ...(action.op === 'index' && { proof: initialSubjectRelayRejectionProof }),
          action: { ...action, version: String(action.version) },
        }),
      ),
      failure: error,
    };
  }
  if (isRecord(bulk) && bulk.errors === true) return retainPartialSubjectReceipts(bulk, index, actions);
  const items = retainIndexWriteItems(bulk, index, actions);
  return {
    kind: 'response',
    items: actions.map((action, i) => encodeRelayReceipt(action, items[i])),
  };
}

function retainPartialSubjectReceipts(
  response: Record<string, unknown>,
  index: string,
  actions: readonly IndexAction[],
): SubjectRelaySubmission {
  const { items } = response;
  if (!Array.isArray(items) || items.length !== actions.length) throw new IndexWriteError([response]);
  const receipts = actions.map((action, offset) => {
    const item: unknown = items[offset];
    if (!isRecord(item) || Object.keys(item).length !== 1) throw new IndexWriteError(items);
    const result = item[action.op];
    if (!isRecord(result) || result._id !== action.id || result._index !== index) throw new IndexWriteError(items);
    if (result.error === undefined)
      return encodeRelayReceipt(action, retainIndexWriteItem({ errors: false, items: [item] }, index, action));

    const { error, status } = result;
    if (
      typeof status !== 'number' ||
      !Number.isInteger(status) ||
      status < 400 ||
      status >= 600 ||
      !isRecord(error) ||
      typeof error.type !== 'string' ||
      !error.type.length ||
      typeof error.reason !== 'string' ||
      !error.reason.length ||
      (error.index !== undefined && error.index !== index) ||
      ['_version', 'result', '_shards', '_seq_no', '_primary_term', 'forced_refresh'].some((key) =>
        Object.hasOwn(result, key),
      )
    )
      throw new IndexWriteError(items);
    // Failed siblings have no receipt, even when the engine gives a definite item error.
    return null;
  });
  if (receipts.every((receipt) => receipt !== null)) throw new IndexWriteError(items);
  return { kind: 'response', items: receipts, failure: new IndexWriteError(items) };
}

export function decodeRejectedSubjectRelay(stored: string): IndexAction {
  return decodeRelayAction(stored, 'http_request');
}

export const subjectRelayRetryState = 'http_request_retry';
export const subjectRelayReadyState = 'ready_to_send';

export function retainSubjectRelayReady(action: Extract<IndexAction, { op: 'index' }>): string {
  if (action.version < 1n || action.version > BigInt(Number.MAX_SAFE_INTEGER))
    throw new SearchUnavailableError('Invalid retained Subject relay ready action');
  return JSON.stringify({ rejected: subjectRelayReadyState, action: { ...action, version: String(action.version) } });
}

export function decodeSubjectRelayReady(stored: string): Extract<IndexAction, { op: 'index' }> {
  const action = decodeRelayAction(stored, subjectRelayReadyState);
  if (action.op !== 'index' || action.version > BigInt(Number.MAX_SAFE_INTEGER))
    throw new SearchUnavailableError('Invalid retained Subject relay ready action');
  return action;
}

export function retainSubjectRelayRetry(action: Extract<IndexAction, { op: 'index' }>): string {
  return JSON.stringify({ rejected: subjectRelayRetryState, action: { ...action, version: String(action.version) } });
}

export function decodeSubjectRelayRetry(stored: string): Extract<IndexAction, { op: 'index' }> {
  const action = decodeRelayAction(stored, subjectRelayRetryState);
  if (action.op !== 'index') throw new SearchUnavailableError('Invalid retained Subject relay retry');
  return action;
}

function decodeRelayAction(stored: string, state: string): IndexAction {
  const { rejected, action } = JSON.parse(stored);
  if (
    rejected !== state ||
    !action ||
    typeof action.version !== 'string' ||
    !/^[1-9]\d{0,15}$/.test(action.version) ||
    (action.op !== 'delete' && (action.op !== 'index' || action.document?.id !== action.id))
  )
    throw new SearchUnavailableError('Invalid retained Subject relay rejection');
  return { ...action, version: BigInt(action.version) };
}

export function subjectRelayIntent(action: IndexAction): string {
  return `${action.version}:${action.op === 'delete' ? 'delete' : documentDigest(action.document)}`;
}

function documentDigest(document: unknown): string {
  const json = canonicalize(document);
  if (json === undefined) throw new SearchUnavailableError('Search relay has an invalid original document');
  return createHash('sha256').update(json).digest('hex');
}

export class SubjectRelayProofPending extends SearchUnavailableError {
  constructor(
    message: string,
    readonly missingIds?: readonly string[],
  ) {
    super(message);
  }
}

function needsReplay(document: unknown, index: string, id: string, originalVersion: bigint): boolean | undefined {
  if (!isRecord(document)) return undefined;
  if (document._index !== index || document._id !== id || 'error' in document) return undefined;
  if (document.found === false) return true;
  const version = document._version;
  if (document.found !== true || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1)
    return undefined;
  return BigInt(version) < originalVersion;
}

/** Return ordered absent or older candidates after validating the entire realtime response. */
export async function findSubjectRelayReplayCandidates(
  search: OpenSearch,
  index: string,
  versions: ReadonlyMap<string, bigint>,
): Promise<string[]> {
  const entries = [...versions];
  if (!entries.length) return [];
  const metadataOnly = { query: { realtime: true, refresh: false, _source: false } };
  if (entries.length === 1) {
    const [id, version] = entries[0]!;
    const { status, body } = await search
      .request<{ found?: boolean }>('GET', `/${index}/_doc/${id}`, undefined, metadataOnly)
      .catch((error: unknown) => {
        if (!(error instanceof OpenSearchError) || error.status !== 404) throw error;
        return { status: 404, body: error.body as { found?: boolean } };
      });
    if ((status === 404 && body?.found === false) || (status === 200 && body?.found === true)) {
      if (needsReplay(body, index, id, version)) return [id];
    }
    return [];
  }

  const { status, body } = await search.request<{ docs?: unknown[] }>(
    'POST',
    `/${index}/_mget`,
    { ids: entries.map(([id]) => id) },
    metadataOnly,
  );
  if (status !== 200 || !Array.isArray(body?.docs) || body.docs.length !== entries.length) return [];
  const candidates: string[] = [];
  for (const [offset, [id, version]] of entries.entries()) {
    const eligible = needsReplay(body.docs[offset], index, id, version);
    if (eligible === undefined) return [];
    if (eligible) candidates.push(id);
  }
  return candidates;
}

/** Bind one current index action to the exact original version and body. */
export function matchSubjectRelayReplay(
  current: IndexAction,
  version: bigint,
  intent: string | null,
  retryAction: string | null,
): Extract<IndexAction, { op: 'index' }> | undefined {
  if (current.op !== 'index') return;
  const action = { ...current, version };
  if (subjectRelayIntent(action) !== intent) return;
  if (retryAction === null) return action;
  const retained = decodeSubjectRelayRetry(retryAction);
  if (retained.id === current.id && subjectRelayIntent(retained) === intent) return retained;
}

/** Each expected entry is keyed by its original dispatch row. A delete needs an actual bulk receipt. */
export async function proveSubjectRelayDispatch(
  search: OpenSearch,
  index: string,
  expected: ReadonlyMap<string, string>,
): Promise<{ actions: Map<string, IndexAction>; missingIds: string[]; unconfirmedDeleteIds: string[] }> {
  const actions = new Map<string, IndexAction>();
  const indexIntents = new Map<string, string>();
  const unconfirmedDeleteIds: string[] = [];
  for (const [id, intent] of expected) {
    const deletion = /^([1-9]\d{0,15}):delete$/.exec(intent);
    if (!deletion) {
      indexIntents.set(id, intent);
      continue;
    }
    if (!Number.isSafeInteger(Number(deletion[1])))
      throw new SubjectRelayProofPending('Search relay original delete has an invalid version');
    unconfirmedDeleteIds.push(id);
  }
  if (!indexIntents.size) return { actions, missingIds: [], unconfirmedDeleteIds };
  const observed = await search.request<{
    hits?: { hits?: { _id: string; _index: string; _version: number; _source: unknown }[] };
  }>(
    'POST',
    `/${index}/_search`,
    {
      size: indexIntents.size,
      version: true,
      track_total_hits: false,
      query: { ids: { values: [...indexIntents.keys()] } },
    },
    { query: { allow_partial_search_results: false } },
  );
  assertCompleteSearch(observed.body);
  const hits = observed.body.hits?.hits;
  if (observed.status !== 200 || !Array.isArray(hits) || hits.length > indexIntents.size)
    throw new SubjectRelayProofPending('Search relay original dispatch is not visible');
  const seen = new Set<string>();
  for (const hit of hits) {
    // A retained successful bulk receipt fixes the exact external version even for a writer predating intent hashes.
    const identity = indexIntents.get(hit?._id);
    const originalVersion = Number(/^([1-9]\d{0,15})(?::[a-f0-9]{64})?$/.exec(identity ?? '')?.[1]);
    if (
      !hit ||
      hit._index !== index ||
      !Number.isSafeInteger(hit._version) ||
      hit._version < 1 ||
      !Number.isSafeInteger(originalVersion) ||
      hit._source === null ||
      typeof hit._source !== 'object' ||
      Array.isArray(hit._source) ||
      seen.has(hit._id)
    )
      throw new SubjectRelayProofPending('Search relay visible winner conflicts with its original dispatch');
    seen.add(hit._id);
    // A predecessor in the refresh view does not establish absence at the live write boundary.
    if (hit._version < originalVersion) continue;
    if (
      hit._version !== originalVersion ||
      (identity !== String(hit._version) && identity !== `${hit._version}:${documentDigest(hit._source)}`)
    )
      throw new SubjectRelayProofPending('Search relay visible winner conflicts with its original dispatch');
    actions.set(hit._id, {
      op: 'index',
      id: hit._id,
      version: BigInt(hit._version),
      document: hit._source as SubjectDocument,
    });
  }
  // An absent or older item still requires a separate live read before replay.
  return { actions, missingIds: [...indexIntents.keys()].filter((id) => !actions.has(id)), unconfirmedDeleteIds };
}

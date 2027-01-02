import { FilterError, parseFilter, parseSubjectFilter, walkDiscoveryFilter, type SubjectFilter } from '@rezics/filter';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { parseRetryAfterDeadline } from '../problem.ts';
import { isSubjectFacetPage, searchCursor } from '../subject-facets.ts';
import { AgentError, closed, language, result, type AgentContext } from './runtime.ts';
import { curie, reviewDigest } from './subject-preview.ts';

export function subjectFilterInput(description: string) {
  return t.Optional(t.Object({}, { additionalProperties: true, minProperties: 1, maxProperties: 1, description }));
}

const selection = {
  text: t.Optional(t.String({ pattern: '\\S', maxLength: 512 })),
  language: t.Optional(language),
  typeId: t.Optional(curie),
  filter: subjectFilterInput(
    'Native Subject condition in place of typeId. Combine type, statement or saved with and/or/not. A collection must be required by every match. ' +
      'Example {"and":[{"type":{"in":["rezics:CreativeAsset"]}},{"statement":{"property":"schema:keywords","in":["<tag UUID>"]}}]}. ' +
      'Use in or range, with optional qualifiers on that statement. Use inverse:true for links from selected IDs.',
  ),
  limit: t.Optional(t.Integer({ minimum: 1, maximum: 20 })),
  cursor: t.Optional(searchCursor),
};

export const facetInput = t.Object({ ...selection, propertyId: t.Union([t.Literal('type'), curie]) }, closed);

export const searchInput = t.Object(
  {
    ...selection,
    properties: t.Optional(
      t.Array(curie, {
        minItems: 1,
        maxItems: 4,
        uniqueItems: true,
        description:
          'Preview up to four fields marked cardFact by subject_describe. Use subject_inspect for other fields.',
      }),
    ),
    spoilerThreshold: t.Optional(t.Integer({ minimum: 0, maximum: 2 })),
    sort: t.Optional(
      t.Union([
        t.Literal('relevance'),
        t.Literal('name'),
        t.Literal('id'),
        t.Literal('collections'),
        t.Literal('rating'),
      ]),
    ),
  },
  closed,
);

type Search = Static<typeof searchInput>;

function invalid(message: string) {
  return new AgentError(message, { code: 'invalid_arguments', next: 'inspect_schema' });
}

export function requireCollectionRead(host: AgentContext, operation: string) {
  if (!host.canUseAction(operation, 'collection:read'))
    throw new AgentError('This operation needs a Collection read grant for the selected scope.', {
      code: 'collection_read_unavailable',
      next: 'check_access',
    });
}

export function subjectCondition(
  host: AgentContext,
  operation: 'subject.search' | 'subject.facets' | 'subject.suggest',
  { filter, typeId }: Search,
  requireLibrary?: () => void,
) {
  if (typeId && filter) throw invalid('Use typeId alone or put the Type inside filter.');
  if (!filter && !typeId) return;
  try {
    // Use the same closed, bounded grammar as Kernel. Never drop a rejected predicate and retry as text.
    const parsed = parseSubjectFilter(filter ?? { type: { in: [typeId] } });
    const condition = parsed.kind === 'collection' ? parsed.residual : parsed.filter;
    const nodes = condition ? Array.from(walkDiscoveryFilter(condition)) : [];
    const owner = nodes.some((node) => 'owner' in node);
    if (
      operation === 'subject.suggest' &&
      (owner || nodes.some((node) => 'statement' in node && 'inverse' in node.statement))
    )
      throw invalid(
        'Prefix suggestions cannot apply owner or inverse conditions. Keep the filter and use subject_search.',
      );
    if (parsed.kind === 'collection') requireCollectionRead(host, operation);
    if (owner) {
      if (!requireLibrary) throw invalid('Private owner conditions are unavailable for this read.');
      requireLibrary();
      if (!host.canUseAction(operation, 'library_entry:list'))
        throw new AgentError('The selected owner condition needs a Library read grant.', {
          code: 'library_read_unavailable',
          next: 'check_access',
        });
    }
    return parsed;
  } catch (error) {
    if (error instanceof FilterError)
      throw invalid(
        'Invalid Subject filter (' + error.errors[0]!.code + '). Check the native condition and its limits.',
      );
    throw error;
  }
}

// Facets carry one required scope separately. An OR or negated Realm has no equivalent scoped request.
function facetCondition(parsed?: SubjectFilter) {
  if (!parsed) return {};
  if (parsed.kind === 'catalogue') return { filter: parsed.filter };
  if (parsed.kind === 'collection') {
    const { collectionId, residual } = parsed;
    return {
      scope: { kind: parsed.kind, id: collectionId } as const,
      ...(residual && { filter: residual, conditions: residual }),
    };
  }
  const clauses = 'and' in parsed.filter ? parsed.filter.and : [parsed.filter];
  const realms = clauses.filter((node) => 'realm' in node);
  const rest = clauses.filter((node) => !('realm' in node));
  if (realms.length !== 1) throw invalid('Use one required Realm at the top level for facet discovery.');
  const scope = { kind: parsed.kind, id: realms[0]!.realm.id } as const;
  if (!rest.length) return { scope };
  try {
    const filter = parseFilter(rest.length === 1 ? rest[0] : { and: rest });
    return { scope, filter, conditions: filter };
  } catch (error) {
    if (error instanceof FilterError) throw invalid('This Realm condition cannot be expressed as a facet request.');
    throw error;
  }
}

export async function facets(host: AgentContext, input: Static<typeof facetInput>) {
  const { propertyId, text, language = 'en', limit = 10, cursor } = input;
  if (cursor?.startsWith(visitPrefix)) throw restart();
  const requested = [{ property: propertyId, size: limit, ...(cursor && { cursor }) }];
  const response = await host.kernel().subjects.$facets.post({
    ...facetCondition(subjectCondition(host, 'subject.facets', input)),
    ...(text && { text }),
    languages: [language],
    facets: requested,
  });
  const page = result(response);
  if (response.status !== 200 || !isSubjectFacetPage(requested, page))
    throw new AgentError('Invalid facet page. Restart the same query from the first page.', {
      code: 'invalid_facet_response',
      next: 'restart_selection',
    });
  const { values, next } = page.facets[0]!;
  return { propertyId, values, asOf: page.as_of, nextCursor: next };
}

export type CollectionSearchMode = 'direct' | 'guest' | 'account';

// Native Search cursors are base64url. A local handle must never become a native position.
const visitPrefix = 'collection.';
const preparingLifetime = 5 * 60_000;
const cursorLifetime = 15 * 60_000;
const visitLimit = 12;
type Position = {
  readonly nonce: string;
  readonly selection: string;
  readonly cursor: string | undefined;
  readonly cursorExpiry: number;
  expires: number;
  retryAt: number;
  pending: boolean;
  preparing?: 'owner' | 'visitor';
};

function restart() {
  return new AgentError('Restart the search with the intended reader and selection, without a cursor.', {
    code: 'search_restart_required',
    next: 'restart_selection',
  });
}

class SearchRetry extends AgentError {
  constructor(
    error: AgentError,
    readonly retryCursor: string,
  ) {
    super(
      'Collection search did not return a page. Wait for any retry delay and use retryCursor as cursor with the same selection.',
      { ...error.toJSON(), next: 'retry_same_request' },
      error.cause && { cause: error.cause },
    );
  }
  override toJSON() {
    return { ...super.toJSON(), retryCursor: this.retryCursor };
  }
}

function preparation(headers: Headers, signedIn: boolean, retryAfter: string | null): Position['preparing'] {
  if (!retryAfter || !/^\d+$/.test(retryAfter)) return;
  const cache = headers
    .get('cache-control')
    ?.toLowerCase()
    .split(/\s*,\s*/);
  if (!cache?.includes('private') || !cache.includes('no-store') || cache.includes('public')) return;
  const marker = headers.get('search-preparation');
  if (marker === 'collection' && signedIn) return 'owner';
  if (marker === 'visitor') return 'visitor';
}

// Only a verified native Problem and the corresponding HTTP headers can confirm an advance.
function recoverPage(
  error: unknown,
  headers: Headers | undefined,
  mode: CollectionSearchMode,
  handle: string,
  visit?: Position,
) {
  if (!(error instanceof AgentError) || !error.cause) throw error;
  const failure = error.cause;
  const problem = failure.kind === 'problem' ? failure.problem : undefined;
  if (!visit) {
    if (problem?.code === 'unsupported_query' && !problem.errors?.length)
      throw new AgentError(
        'This host cannot continue ordered Collection searches. Reopen the same selection in one MCP or SDK session with a fixed reader.',
        { ...error.toJSON(), next: 'open_search_session' },
        { cause: failure },
      );
    throw error;
  }
  if (problem?.code === 'invalid_request' && problem.errors?.some(({ pointer }) => pointer === '/cursor'))
    throw new AgentError(
      'Restart this Collection search without a cursor.',
      { ...error.toJSON(), next: 'restart_selection' },
      { cause: failure },
    );
  if (!problem?.retryable && failure.kind !== 'transport' && failure.status !== 503) throw error;
  const now = Date.now();
  if (now >= visit.expires) throw restart();
  const deadline = parseRetryAfterDeadline(failure.retryAfter, now);
  const progress =
    headers &&
    deadline !== undefined &&
    problem?.code === 'index_not_ready' &&
    problem.effect_status === 'not_applicable'
      ? preparation(headers, mode === 'account', failure.retryAfter)
      : undefined;
  visit.retryAt = Math.max(deadline ?? now, progress === 'owner' ? now + 1000 : now);
  if (progress) {
    if (visit.preparing && visit.preparing !== progress) throw restart();
    visit.preparing = progress;
    visit.expires = Math.min(visit.cursorExpiry, now + preparingLifetime);
  }
  if (visit.retryAt >= visit.expires)
    throw new AgentError('Wait for the retry delay and restart this search without a cursor.', {
      ...error.toJSON(),
      next: 'restart_selection',
    });
  visit.pending = false;
  if (!progress) throw new SearchRetry(error, handle);
  return { preparing: true, mode: progress, cursor: handle, retryAfterSeconds: (visit.retryAt - now) / 1000 };
}

/** A dispatcher has one trusted origin and reader. Identical openings still need independent visits. */
export function createSubjectSearch(host: AgentContext, mode: CollectionSearchMode) {
  const positions = new Map<string, Position>();

  function acquire(selection: string, handle: string, first: boolean) {
    const now = Date.now();
    for (const [key, position] of positions) if (position.expires <= now) positions.delete(key);
    if (first) {
      if (positions.size >= visitLimit) {
        const oldest = [...positions].find(([, position]) => !position.pending);
        if (!oldest) throw new AgentError('Wait for a pending Collection search to complete.');
        positions.delete(oldest[0]);
      }
      const bytes = crypto.getRandomValues(new Uint8Array(32));
      const nonce = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      positions.set(handle, {
        nonce,
        selection,
        cursor: undefined,
        cursorExpiry: Infinity,
        expires: now + preparingLifetime,
        retryAt: 0,
        pending: false,
      });
    }
    const position = positions.get(handle);
    if (!position || position.selection !== selection) throw restart();
    if (position.pending) throw new AgentError('This Collection page is already being read. Wait for its result.');
    if (now < position.retryAt)
      throw new AgentError('Wait before retrying this Collection page.', {
        code: 'retry_later',
        next: 'retry_same_request',
        retryAfterSeconds: Math.ceil((position.retryAt - now) / 1000),
      });
    position.pending = true;
    return position;
  }

  return async function search(input: Search, requireLibrary?: () => void) {
    const { text, language, cursor, properties, sort, spoilerThreshold, limit = 10 } = input;
    const parsed = subjectCondition(host, 'subject.search', input, requireLibrary);
    if (!text && !parsed) throw invalid('Supply text, typeId or filter.');
    const collection = parsed?.kind === 'collection';
    const visiting = collection && mode !== 'direct';
    if (cursor && visiting !== cursor.startsWith(visitPrefix)) throw restart();
    // The parser reconstructs the tree. Snapshot the remaining list before hashing or awaiting a credential.
    const body = {
      ...(text && { text }),
      descriptions: true,
      emptyRecovery: false as const,
      limit,
      languages: [language ?? 'en'],
      ...(parsed && { filter: parsed.filter }),
      ...(properties && { properties: [...properties] }),
      ...(sort && { sort }),
      ...(spoilerThreshold !== undefined && { spoilerThreshold }),
    };
    const handle = cursor ?? (visiting ? visitPrefix + crypto.randomUUID() : '');
    const visit = visiting ? acquire(await reviewDigest(body), handle, !cursor) : undefined;
    const native = visit ? visit.cursor : cursor;
    let headers: Headers | undefined;
    try {
      const response = await host.kernel().subjects.$search.post(
        { ...body, ...(native && { cursor: native }) },
        visit
          ? {
              headers: { 'Search-Visit': visit.nonce },
              fetch: { signal: AbortSignal.timeout(Math.min(30_000, Math.max(0, visit.expires - Date.now()))) },
            }
          : undefined,
      );
      headers = response.response?.headers;
      const page = searchResult(response);
      if (response.status !== 200 || !('subjects' in page)) {
        if (visit) throw restart();
        throw new AgentError('Subject search unavailable. Retry the same query.');
      }
      if (
        collection &&
        (!Array.isArray(page.subjects) ||
          page.subjects.length > limit ||
          (page.next !== null &&
            (!Value.Check(searchCursor, page.next) || page.next === native || page.next.startsWith(visitPrefix))))
      )
        throw restart();
      const items = page.subjects.map(({ id, type, labels, descriptions, facts }) => ({
        id,
        type,
        labels,
        descriptions,
        facts,
      }));
      let nextCursor = page.next;
      if (visit) {
        const now = Date.now();
        if (now >= visit.expires) throw restart();
        if (page.next !== null) {
          nextCursor = visitPrefix + crypto.randomUUID();
          const expires = now + cursorLifetime;
          positions.set(nextCursor, {
            ...visit,
            cursor: page.next,
            cursorExpiry: expires,
            expires,
            retryAt: 0,
            pending: false,
          });
        }
      }
      return { items, asOf: page.as_of, freshness: page.freshness, nextCursor };
    } catch (error) {
      if (!collection) throw error;
      return recoverPage(error, headers, mode, handle, visit);
    } finally {
      // Only a retry may keep this exact position. Success replaces it, even when the next page is empty.
      if (visit?.pending) positions.delete(handle);
    }
  };
}

// Expose only the known card slot index. Native error pointers may contain untrusted field names.
function searchResult<T>(response: { status: number; data: T | null }) {
  try {
    return result(response);
  } catch (error) {
    if (!(error instanceof AgentError) || error.cause?.kind !== 'problem') throw error;
    const { problem } = error.cause;
    if (problem.code !== 'unsupported_query') throw error;
    const index = /^\/properties\/([0-3])$/.exec(problem.errors?.[0]?.pointer ?? '')?.[1];
    if (!index) throw error;
    throw new AgentError(
      'Unsupported card property at properties[' +
        index +
        ']. Request cardFact fields from subject_describe or read the field through subject_inspect.',
      { ...error.toJSON(), next: 'inspect_schema' },
      { cause: error.cause },
    );
  }
}

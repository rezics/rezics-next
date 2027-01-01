import canonicalize from 'canonicalize';
import {
  MAX_PAGE_READS,
  MAX_PAGE_COST,
  MAX_PAGE_DOCUMENTS,
  pageDocumentReferences,
  parsePublicPageFilter,
  parseSubjectReviewQuery,
  type SubjectReviewQuery,
  readCost,
  type PageDocumentRead,
} from '@rezics/composition';
import { checkDocument, serializeDocument } from '@rezics/document';
import { createHash } from 'node:crypto';
import { CONTENT_DOCUMENT_BYTES } from '../content/contract/index.ts';
import { SESSION_HEADER } from '../http/request.ts';
import { ProblemError, problemResponse } from '../http/problem.ts';
import type { FieldError } from '../http/problem.ts';
import { bindDispatchDeadline, deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { bookTypeListRequest } from '../search/request.ts';
import type { BookCatalogueReader } from '../search/http/catalogue-search.ts';
import { runComposedPageReads } from '../search/composed-book-reads.ts';
import { validateSearchLimit } from '../search/hits.ts';
import { withPublicStatementReader, type PublicInverseVisit } from '../semantic/public-page-reader.ts';
export { publicInverseVisit } from '../semantic/public-page-reader.ts';
import { type SessionComponent, decodeSession, encodeSession, mergeSession } from '../tokens/session.ts';
import type { KeyRing } from '../tokens/seal.ts';

export { MAX_PAGE_READS } from '@rezics/composition';

export type PageRead =
  | Exclude<import('@rezics/composition').PageRead, { kind: 'search' }>
  | { kind: 'search'; body: object; cursor?: string };

export class PageReadError extends Error {
  readonly errors: FieldError[];

  constructor(errors: FieldError[]) {
    super('Page reads are invalid');
    this.name = 'PageReadError';
    this.errors = [...errors].sort((left, right) =>
      left.pointer < right.pointer ? -1 : left.pointer > right.pointer ? 1 : 0,
    );
  }
}

/** Request-local accounting includes probes, redirect hops and every native document operation. */
export class PageReadBudget {
  reads = 0;
  cost = 0;
  private heldReads = 0;
  private heldCost = 0;
  reserve(reads: number, cost: number): () => void {
    this.admit(reads, cost);
    this.heldReads += reads;
    this.heldCost += cost;
    return () => {
      this.heldReads -= reads;
      this.heldCost -= cost;
    };
  }
  admit(reads: number, cost: number): void {
    if (this.reads + this.heldReads + reads > MAX_PAGE_READS || this.cost + this.heldCost + cost > MAX_PAGE_COST)
      throw new PageReadError([{ pointer: '/reads', code: 'out_of_range' }]);
  }
  charge(cost: number): void {
    this.admit(1, cost);
    this.reads++;
    this.cost += cost;
  }
}

type SessionKeys = { ring: KeyRing; scope: string };
type ForwardedCredentials = { authorization: string | null; session: string | null; language: string | null };
type PageResult = { status: number; body: unknown; headers?: Record<string, string> };
// Only the configured Zone reader can bind these descriptors to admitted sources.
type ZoneOnlyRead = { kind: 'bookFeed' | 'bookEditorial' | 'eventTimeline' };
type StandaloneRead = Exclude<PageRead, ZoneOnlyRead>;
type PreparedRead<Descriptor extends PageRead = StandaloneRead> = {
  key: string;
  descriptor: Descriptor;
  canonical: string;
};
type DispatchResult = { result: PageResult; tokens: string[] };

const KEY_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![\s\S])/;
const CURIE_PATTERN = /^[a-z][a-z0-9]*:[A-Za-z][A-Za-z0-9_]*$/;
const HANDLE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function escapePointerSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1');
}

function addError(errors: FieldError[], pointer: string, code: FieldError['code']): void {
  errors.push({ pointer, code });
}

function unknownFields(
  descriptor: Record<string, unknown>,
  allowed: readonly string[],
  pointer: string,
  errors: FieldError[],
) {
  for (const key of Object.keys(descriptor)) {
    if (!allowed.includes(key)) addError(errors, `${pointer}/${escapePointerSegment(key)}`, 'unknown_field');
  }
}

/** Own JSON data only: canonicalization must never invoke hooks or discard malformed inputs. */
function copyJSON(value: unknown, pointer: string, ancestors = new Set<object>()): unknown {
  const invalid = (): never => {
    throw new PageReadError([{ pointer, code: 'invalid_type' }]);
  };
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : invalid();
  if (typeof value !== 'object') return invalid();
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (
    (array ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) ||
    ancestors.has(value)
  )
    return invalid();
  ancestors.add(value);
  try {
    const entries: [string, unknown][] = [];
    for (const key of Reflect.ownKeys(value)) {
      if (array && key === 'length') continue;
      if (typeof key !== 'string') return invalid();
      const fieldPointer = `${pointer}/${escapePointerSegment(key)}`;
      const field = Object.getOwnPropertyDescriptor(value, key)!;
      if (!field.enumerable || !Object.hasOwn(field, 'value'))
        throw new PageReadError([{ pointer: fieldPointer, code: 'invalid_type' }]);
      if (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= value.length)) return invalid();
      entries.push([key, copyJSON(field.value, fieldPointer, ancestors)]);
    }
    if (array) {
      if (entries.length !== value.length) return invalid();
      return entries.map(([, item]) => item);
    }
    return Object.fromEntries(entries);
  } finally {
    ancestors.delete(value);
  }
}

function zoneOnlyRead(descriptor: { kind?: unknown }): descriptor is ZoneOnlyRead {
  return descriptor.kind === 'bookFeed' || descriptor.kind === 'bookEditorial' || descriptor.kind === 'eventTimeline';
}

function validateReads(reads: unknown): PreparedRead<PageRead>[] {
  const errors: FieldError[] = [];
  if (!isObject(reads)) {
    throw new PageReadError([{ pointer: '/reads', code: 'invalid_type' }]);
  }

  if (Object.keys(reads).length > MAX_PAGE_READS)
    throw new PageReadError([{ pointer: '/reads', code: 'out_of_range' }]);
  // Take custody before any await, validation or dedup can observe a different input.
  try {
    reads = copyJSON(reads, '/reads');
  } catch (error) {
    if (error instanceof PageReadError) throw error;
    throw new PageReadError([{ pointer: '/reads', code: 'invalid_type' }]);
  }
  const entries = Object.entries(reads as Record<string, unknown>);

  const prepared: PreparedRead<PageRead>[] = [];
  for (const [key, descriptor] of entries) {
    const pointer = `/reads/${escapePointerSegment(key)}`;
    if (!KEY_PATTERN.test(key)) addError(errors, pointer, 'invalid_format');
    if (!isObject(descriptor)) {
      addError(errors, pointer, 'invalid_type');
      continue;
    }

    if (zoneOnlyRead(descriptor)) {
      addError(errors, `${pointer}/kind`, 'unsupported');
      continue;
    }

    let canonicalDescriptor: PageRead | undefined;
    if (descriptor.kind === 'subject') {
      unknownFields(descriptor, ['kind', 'id', 'context'], pointer, errors);
      if (typeof descriptor.id !== 'string' || !UUID_PATTERN.test(descriptor.id)) {
        addError(errors, `${pointer}/id`, 'invalid_format');
      } else {
        canonicalDescriptor = {
          kind: 'subject',
          id: descriptor.id,
          ...(typeof descriptor.context === 'string' ? { context: descriptor.context } : {}),
        };
      }
    } else if (descriptor.kind === 'relatedWorks') {
      unknownFields(descriptor, ['kind', 'id', 'context', 'limit', 'cursor', 'preview'], pointer, errors);
      if (typeof descriptor.id !== 'string' || !UUID_PATTERN.test(descriptor.id))
        addError(errors, pointer + '/id', 'invalid_format');
      else if (typeof descriptor.preview !== 'boolean') addError(errors, pointer + '/preview', 'invalid_type');
      else if (
        typeof descriptor.limit !== 'number' ||
        !Number.isInteger(descriptor.limit) ||
        descriptor.limit < 1 ||
        descriptor.limit > 12
      )
        addError(errors, pointer + '/limit', 'out_of_range');
      else
        canonicalDescriptor = {
          kind: descriptor.kind,
          id: descriptor.id,
          limit: descriptor.limit,
          preview: descriptor.preview,
        };
    } else if (descriptor.kind === 'links' || descriptor.kind === 'relations') {
      unknownFields(
        descriptor,
        ['kind', 'id', 'context', 'property', 'filter', 'type', 'limit', 'cursor'],
        pointer,
        errors,
      );
      const idValid = typeof descriptor.id === 'string' && UUID_PATTERN.test(descriptor.id);
      if (!idValid) addError(errors, `${pointer}/id`, 'invalid_format');
      const propertyValid = typeof descriptor.property === 'string' && CURIE_PATTERN.test(descriptor.property);
      if (!propertyValid) addError(errors, `${pointer}/property`, 'invalid_format');
      const filterValid =
        descriptor.filter === undefined ||
        (typeof descriptor.filter === 'string' && UUID_PATTERN.test(descriptor.filter));
      if (!filterValid) addError(errors, `${pointer}/filter`, 'invalid_format');
      const typeValid =
        descriptor.type === undefined || (typeof descriptor.type === 'string' && CURIE_PATTERN.test(descriptor.type));
      if (!typeValid) addError(errors, `${pointer}/type`, 'invalid_format');
      const limitValid =
        Number.isInteger(descriptor.limit) && (descriptor.limit as number) >= 1 && (descriptor.limit as number) <= 24;
      if (!limitValid) addError(errors, `${pointer}/limit`, 'out_of_range');
      if (idValid && propertyValid && filterValid && typeValid && limitValid) {
        canonicalDescriptor = {
          kind: descriptor.kind,
          id: descriptor.id as string,
          property: descriptor.property as string,
          ...(descriptor.filter === undefined ? {} : { filter: descriptor.filter as string }),
          ...(descriptor.type === undefined ? {} : { type: descriptor.type as string }),
          limit: descriptor.limit as number,
        };
      }
    } else if (descriptor.kind === 'collections') {
      unknownFields(descriptor, ['kind', 'id', 'limit'], pointer, errors);
      const idValid = typeof descriptor.id === 'string' && UUID_PATTERN.test(descriptor.id);
      if (!idValid) addError(errors, `${pointer}/id`, 'invalid_format');
      const limitValid =
        Number.isInteger(descriptor.limit) && (descriptor.limit as number) >= 1 && (descriptor.limit as number) <= 6;
      if (!limitValid) addError(errors, `${pointer}/limit`, 'out_of_range');
      if (idValid && limitValid)
        canonicalDescriptor = { kind: 'collections', id: descriptor.id as string, limit: descriptor.limit as number };
    } else if (descriptor.kind === 'reactions') {
      unknownFields(descriptor, ['kind', 'id'], pointer, errors);
      if (typeof descriptor.id !== 'string' || !UUID_PATTERN.test(descriptor.id)) {
        addError(errors, `${pointer}/id`, 'invalid_format');
      } else {
        canonicalDescriptor = { kind: 'reactions', id: descriptor.id };
      }
    } else if (descriptor.kind === 'account') {
      unknownFields(descriptor, ['kind', 'handle'], pointer, errors);
      if (typeof descriptor.handle !== 'string' || !HANDLE_PATTERN.test(descriptor.handle)) {
        addError(errors, `${pointer}/handle`, 'invalid_format');
      } else {
        canonicalDescriptor = { kind: 'account', handle: descriptor.handle };
      }
    } else if (descriptor.kind === 'accountThreads' || descriptor.kind === 'subjectThreads') {
      unknownFields(
        descriptor,
        descriptor.kind === 'subjectThreads'
          ? ['kind', 'id', 'place', 'board', 'threadKind', 'limit', 'cursor', 'sort', 'reviewQuery']
          : ['kind', 'id', 'threadKind', 'limit'],
        pointer,
        errors,
      );
      const idValid = typeof descriptor.id === 'string' && UUID_PATTERN.test(descriptor.id);
      if (!idValid) addError(errors, `${pointer}/id`, 'invalid_format');
      const kindValid = descriptor.threadKind === 'discussion' || descriptor.threadKind === 'review';
      if (!kindValid) addError(errors, `${pointer}/threadKind`, 'invalid_format');
      const limitValid =
        Number.isInteger(descriptor.limit) && (descriptor.limit as number) >= 1 && (descriptor.limit as number) <= 20;
      if (!limitValid) addError(errors, `${pointer}/limit`, 'out_of_range');
      if (idValid && kindValid && limitValid) {
        canonicalDescriptor = {
          kind: 'accountThreads',
          id: descriptor.id as string,
          threadKind: descriptor.threadKind as 'discussion' | 'review',
          limit: descriptor.limit as number,
        };
        if (descriptor.kind === 'subjectThreads') {
          const sort = descriptor.sort;
          if (sort !== undefined && sort !== 'newest' && sort !== 'oldest')
            addError(errors, `${pointer}/sort`, 'invalid_format');
          let reviewQuery: SubjectReviewQuery | undefined;
          if (descriptor.reviewQuery !== undefined) {
            try {
              reviewQuery = parseSubjectReviewQuery(descriptor.reviewQuery);
              if (descriptor.threadKind !== 'review' || !reviewQuery)
                addError(errors, `${pointer}/reviewQuery`, 'unsupported');
            } catch {
              addError(errors, `${pointer}/reviewQuery`, 'invalid_format');
            }
          }
          if (typeof descriptor.place !== 'string' || !UUID_PATTERN.test(descriptor.place))
            addError(errors, `${pointer}/place`, 'invalid_format');
          else {
            const board = typeof descriptor.board === 'string' ? descriptor.board : undefined;
            if (descriptor.board !== undefined && (board === undefined || !UUID_PATTERN.test(board)))
              addError(errors, `${pointer}/board`, 'invalid_format');
            else
              canonicalDescriptor = {
                ...canonicalDescriptor,
                kind: 'subjectThreads',
                place: descriptor.place,
                ...(board === undefined ? {} : { board }),
                ...(sort === 'newest' || sort === 'oldest' ? { sort } : {}),
                ...(reviewQuery ? { reviewQuery } : {}),
              };
          }
        }
      }
    } else if (descriptor.kind === 'accountPosts' || descriptor.kind === 'accountCollections') {
      unknownFields(descriptor, ['kind', 'id', 'limit'], pointer, errors);
      const idValid = typeof descriptor.id === 'string' && UUID_PATTERN.test(descriptor.id);
      if (!idValid) addError(errors, `${pointer}/id`, 'invalid_format');
      const maxLimit = descriptor.kind === 'accountPosts' ? 20 : 24;
      const limitValid =
        Number.isInteger(descriptor.limit) &&
        (descriptor.limit as number) >= 1 &&
        (descriptor.limit as number) <= maxLimit;
      if (!limitValid) addError(errors, `${pointer}/limit`, 'out_of_range');
      if (idValid && limitValid) {
        canonicalDescriptor = {
          kind: descriptor.kind,
          id: descriptor.id as string,
          limit: descriptor.limit as number,
        };
      }
    } else if (descriptor.kind === 'members') {
      unknownFields(descriptor, ['kind', 'source', 'filter', 'sort', 'limit', 'cursor'], pointer, errors);
      const source = descriptor.source;
      let valid = isObject(source);
      if (isObject(source)) {
        const fields =
          source.kind === 'collection'
            ? ['kind', 'id']
            : source.kind === 'everything'
              ? ['kind']
              : ['kind', 'profileId', 'stateSetId', 'stateId'];
        unknownFields(source, fields, `${pointer}/source`, errors);
        if (source.kind === 'collection') valid = typeof source.id === 'string' && UUID_PATTERN.test(source.id);
        else if (source.kind === 'state')
          valid = ['profileId', 'stateSetId', 'stateId'].every(
            (key) => typeof source[key] === 'string' && /^[a-z][a-z0-9_.-]{0,63}(?![\s\S])/.test(source[key] as string),
          );
        else valid = source.kind === 'everything';
      }
      if (!valid) addError(errors, `${pointer}/source`, 'invalid_format');
      if (descriptor.sort !== 'id') addError(errors, `${pointer}/sort`, 'invalid_format');
      if (!Number.isInteger(descriptor.limit) || (descriptor.limit as number) < 1 || (descriptor.limit as number) > 24)
        addError(errors, `${pointer}/limit`, 'out_of_range');
      if (descriptor.filter !== undefined && (typeof descriptor.filter !== 'string' || descriptor.filter.length > 8192))
        addError(errors, `${pointer}/filter`, 'invalid_type');
      if (valid) canonicalDescriptor = descriptor as PageRead;
    } else if (descriptor.kind === 'search') {
      unknownFields(descriptor, ['kind', 'body', 'cursor'], pointer, errors);
      if (!isObject(descriptor.body)) {
        addError(errors, `${pointer}/body`, 'invalid_type');
      } else {
        if (Object.hasOwn(descriptor.body, 'cursor')) addError(errors, `${pointer}/body/cursor`, 'unknown_field');
        // Reject public owner leaves before any descriptor in the aggregate can dispatch.
        if (descriptor.body.filter !== undefined) {
          try {
            parsePublicPageFilter(descriptor.body.filter);
          } catch {
            addError(errors, `${pointer}/body/filter`, 'invalid_format');
          }
        }
        try {
          validateSearchLimit(descriptor.body.limit);
        } catch {
          addError(errors, `${pointer}/body/limit`, 'out_of_range');
        }
        canonicalDescriptor = { kind: 'search', body: descriptor.body };
      }
    } else {
      addError(errors, `${pointer}/kind`, 'invalid_format');
    }

    if (canonicalDescriptor === undefined) continue;
    if (
      canonicalDescriptor.kind === 'subject' ||
      canonicalDescriptor.kind === 'relatedWorks' ||
      canonicalDescriptor.kind === 'links' ||
      canonicalDescriptor.kind === 'relations'
    ) {
      if (descriptor.context !== undefined) {
        if (typeof descriptor.context !== 'string' || !UUID_PATTERN.test(descriptor.context))
          addError(errors, `${pointer}/context`, 'invalid_format');
        else canonicalDescriptor = { ...canonicalDescriptor, context: descriptor.context };
      }
    }
    if (
      canonicalDescriptor.kind === 'links' ||
      canonicalDescriptor.kind === 'relations' ||
      canonicalDescriptor.kind === 'relatedWorks' ||
      canonicalDescriptor.kind === 'subjectThreads' ||
      canonicalDescriptor.kind === 'search' ||
      canonicalDescriptor.kind === 'members'
    ) {
      if (descriptor.cursor !== undefined) {
        if (
          typeof descriptor.cursor !== 'string' ||
          descriptor.cursor.length === 0 ||
          (canonicalDescriptor.kind === 'subjectThreads' && descriptor.cursor.length > 4096)
        )
          addError(errors, `${pointer}/cursor`, 'invalid_format');
        else canonicalDescriptor = { ...canonicalDescriptor, cursor: descriptor.cursor };
      }
    }
    let canonical: string | undefined;
    let normalized: unknown;
    try {
      canonical = canonicalize(canonicalDescriptor);
      if (canonical !== undefined) normalized = JSON.parse(canonical) as unknown;
    } catch {
      canonical = undefined;
    }
    if (canonical === undefined) {
      addError(errors, canonicalDescriptor.kind === 'search' ? `${pointer}/body` : pointer, 'invalid_type');
      continue;
    }

    if (!isObject(normalized) || normalized.kind !== canonicalDescriptor.kind) {
      addError(errors, pointer, 'invalid_type');
      continue;
    }
    if (normalized.kind === 'search' && canonicalDescriptor.kind === 'search') {
      if (!isObject(normalized.body)) {
        addError(errors, `${pointer}/body`, 'invalid_type');
        continue;
      }
      if (Object.hasOwn(normalized.body, 'cursor') && !Object.hasOwn(canonicalDescriptor.body, 'cursor')) {
        addError(errors, `${pointer}/body/cursor`, 'unknown_field');
        continue;
      }
    }
    prepared.push({ key, descriptor: normalized as PageRead, canonical });
  }

  if (errors.length > 0) throw new PageReadError(errors);
  return prepared;
}

function requestFor(
  url: URL,
  descriptor: StandaloneRead,
  credentials: ForwardedCredentials,
  includeReviewTotals = false,
): Request {
  const headers = new Headers();
  if (credentials.authorization !== null) headers.set('authorization', credentials.authorization);
  if (credentials.session !== null) headers.set(SESSION_HEADER, credentials.session);
  if (credentials.language !== null) headers.set('accept-language', credentials.language);

  const init: RequestInit = { method: descriptor.kind === 'search' ? 'POST' : 'GET', headers, redirect: 'manual' };
  if (descriptor.kind === 'search') {
    headers.set('content-type', 'application/json');
    init.body = JSON.stringify({ ...descriptor.body, ...(descriptor.cursor ? { cursor: descriptor.cursor } : {}) });
  } else if (descriptor.kind === 'links' || descriptor.kind === 'relations') {
    url.pathname = `/v1/subjects/${descriptor.id}/${descriptor.kind}`;
    url.searchParams.set('property', descriptor.property);
    if (descriptor.filter !== undefined) url.searchParams.set('filter', descriptor.filter);
    if (descriptor.type !== undefined) url.searchParams.set('type', descriptor.type);
    url.searchParams.set('limit', String(descriptor.limit));
  } else if (descriptor.kind === 'members') {
    if (descriptor.source.kind !== 'collection') throw new Error('Unbound viewer-self member source');
    url.pathname = `/v1/collections/${descriptor.source.id}/members`;
    url.searchParams.set('sort', descriptor.sort);
    url.searchParams.set('view', 'FULL');
    url.searchParams.set('limit', String(descriptor.limit));
    if (descriptor.filter !== undefined) url.searchParams.set('filter', descriptor.filter);
  } else if (descriptor.kind === 'collections') {
    url.pathname = `/v1/subjects/${descriptor.id}/collections`;
    url.searchParams.set('limit', String(descriptor.limit));
  } else if (descriptor.kind === 'reactions') {
    url.pathname = `/v1/subjects/${descriptor.id}/reactions`;
  } else if (descriptor.kind === 'account') {
    url.pathname = '/v1/accounts';
    url.searchParams.set('handle', descriptor.handle);
  } else if (descriptor.kind === 'accountThreads' || descriptor.kind === 'subjectThreads') {
    url.pathname = `/v1/${descriptor.kind === 'subjectThreads' ? 'subjects' : 'accounts'}/${descriptor.id}/threads`;
    if (descriptor.kind === 'subjectThreads') {
      url.searchParams.set('place', descriptor.place);
      if (descriptor.sort) url.searchParams.set('sort', descriptor.sort);
      if (descriptor.reviewQuery?.q !== undefined) url.searchParams.set('q', descriptor.reviewQuery.q);
      if (descriptor.reviewQuery?.reviewTagId !== undefined)
        url.searchParams.set('reviewTagId', descriptor.reviewQuery.reviewTagId);
      if (descriptor.reviewQuery?.ratingQuestionId !== undefined)
        url.searchParams.set('ratingQuestionId', descriptor.reviewQuery.ratingQuestionId);
      if (descriptor.reviewQuery?.stars !== undefined)
        url.searchParams.set('stars', String(descriptor.reviewQuery.stars));
      if (includeReviewTotals && descriptor.threadKind === 'review' && descriptor.cursor === undefined)
        url.searchParams.set('reviewTotal', '1');
    }
    url.searchParams.set('kind', descriptor.threadKind);
    url.searchParams.set('limit', String(descriptor.limit));
  } else if (descriptor.kind === 'accountPosts') {
    url.pathname = `/v1/accounts/${descriptor.id}/posts`;
    url.searchParams.set('limit', String(descriptor.limit));
  } else if (descriptor.kind === 'accountCollections') {
    url.pathname = `/v1/accounts/${descriptor.id}/collections`;
    url.searchParams.set('view', 'BASIC');
    url.searchParams.set('limit', String(descriptor.limit));
  }
  if (
    (descriptor.kind === 'subject' || descriptor.kind === 'links' || descriptor.kind === 'relations') &&
    descriptor.context
  )
    url.searchParams.set('context', descriptor.context);
  if (
    (descriptor.kind === 'links' ||
      descriptor.kind === 'relations' ||
      descriptor.kind === 'subjectThreads' ||
      descriptor.kind === 'members') &&
    descriptor.cursor
  )
    url.searchParams.set('cursor', descriptor.cursor);
  return new Request(url, init);
}

function readToken(response: Response, tokens: string[]): void {
  const token = response.headers.get(SESSION_HEADER);
  if (token !== null) tokens.push(token);
}

type OwnedBody = {
  reader: ReadableStreamDefaultReader<Uint8Array>;
  cancellation?: Promise<void>;
};

/** One signal and body owner survive headers, redirect hops and complete body consumption. */
export class PageReadLifetime {
  readonly deadline: number;
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  private readonly bodies = new Map<Response, OwnedBody>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly cancelIncoming = () =>
    this.abort(new ProblemError(this.now() >= this.deadline ? 'deadline_exceeded' : 'dependency_unavailable'));

  constructor(
    private readonly incoming: Request,
    deadline: number | undefined,
    private readonly now: () => number,
  ) {
    if (deadline !== undefined && !Number.isFinite(deadline)) throw new TypeError('Page deadline must be finite');
    // An absent ambient deadline adds no new budget to compatible standalone callers.
    this.deadline = Math.min(
      deadline ?? Infinity,
      deadlineFor(1, () => Infinity),
    );
    incoming.signal.addEventListener('abort', this.cancelIncoming, { once: true });
    if (incoming.signal.aborted) this.cancelIncoming();
    const expire = () => {
      if (this.signal.aborted) return;
      const remaining = this.deadline - this.now();
      if (remaining <= 0) this.abort(new ProblemError('deadline_exceeded'));
      else this.timer = setTimeout(expire, Math.min(remaining, 2_147_483_647));
    };
    if (Number.isFinite(this.deadline)) expire();
  }

  private cancel(body: OwnedBody): Promise<void> {
    if (!body.cancellation) {
      body.cancellation = body.reader.cancel(this.signal.reason);
      // Observe rejection immediately, but retain it for the owner awaiting close.
      void body.cancellation.catch(() => {});
    }
    return body.cancellation;
  }

  private abort(error: ProblemError): void {
    if (!this.signal.aborted) this.controller.abort(error);
    for (const body of this.bodies.values()) void this.cancel(body);
  }

  check(): void {
    if (!this.signal.aborted && this.now() >= this.deadline) this.abort(new ProblemError('deadline_exceeded'));
    this.signal.throwIfAborted();
  }

  private own(response: Response): OwnedBody | undefined {
    let body = this.bodies.get(response);
    if (!body && response.body) {
      body = { reader: response.body.getReader() };
      this.bodies.set(response, body);
      if (this.signal.aborted) void this.cancel(body);
    }
    return body;
  }

  async dispatch(dispatch: (request: Request) => Promise<Response>, request: Request): Promise<Response> {
    this.check();
    const incoming = new Request(request, { signal: this.signal });
    this.check();
    // Keep settlement when an injected dispatcher cannot stop on cancellation; never race away its custody.
    const response = await dispatch(bindDispatchDeadline(incoming, this.deadline));
    this.own(response);
    this.check();
    return response;
  }

  async close(response: Response): Promise<void> {
    const body = this.bodies.get(response);
    if (!body) return;
    try {
      await this.cancel(body);
    } finally {
      body.reader.releaseLock();
      this.bodies.delete(response);
    }
  }

  async result(response: Response): Promise<PageResult> {
    const body = this.own(response);
    let text = '';
    try {
      this.check();
      if (body) {
        const decoder = new TextDecoder();
        while (true) {
          this.check();
          const chunk = await body.reader.read();
          this.check();
          if (chunk.done) {
            text += decoder.decode();
            break;
          }
          text += decoder.decode(chunk.value, { stream: true });
        }
      }
    } finally {
      await this.close(response);
    }
    this.check();
    const retry = response.headers.get('retry-after');
    const result = {
      status: response.status,
      body: text === '' ? null : (JSON.parse(text) as unknown),
      ...(retry ? { headers: { 'retry-after': retry } } : {}),
    };
    this.check();
    return result;
  }

  async dispose(): Promise<void> {
    try {
      const closed = await Promise.allSettled([...this.bodies.keys()].map((response) => this.close(response)));
      for (const result of closed) if (result.status === 'rejected') throw result.reason;
    } finally {
      clearTimeout(this.timer);
      this.incoming.signal.removeEventListener('abort', this.cancelIncoming);
    }
  }
}

export async function withPageReadLifetime<T>(
  incoming: Request,
  deadline: number | undefined,
  run: (lifetime: PageReadLifetime) => Promise<T>,
  now: () => number = Date.now,
): Promise<T> {
  const lifetime = new PageReadLifetime(incoming, deadline, now);
  try {
    let result: T;
    try {
      lifetime.check();
      result = await (Number.isFinite(lifetime.deadline)
        ? withRequestDeadline(lifetime.deadline, () => run(lifetime))
        : run(lifetime));
    } finally {
      await lifetime.dispose();
    }
    lifetime.check();
    return result;
  } catch (error) {
    lifetime.check();
    throw error;
  }
}

async function executeRead(
  read: PreparedRead,
  origin: string,
  credentials: ForwardedCredentials,
  dispatch: (request: Request) => Promise<Response>,
  lifetime: PageReadLifetime,
  includeReviewTotals = false,
  verifyOverviewAddress = false,
): Promise<DispatchResult> {
  const descriptor = read.descriptor;
  const initialPath =
    descriptor.kind === 'search'
      ? '/v1/subjects:search'
      : descriptor.kind === 'account'
        ? '/v1/accounts'
        : descriptor.kind === 'accountThreads' ||
            descriptor.kind === 'accountPosts' ||
            descriptor.kind === 'accountCollections'
          ? `/v1/accounts/${descriptor.id}`
          : descriptor.kind === 'members'
            ? '/v1/collections'
            : `/v1/subjects/${descriptor.id}`;
  const tokens: string[] = [];
  let response = await dispatch(requestFor(new URL(initialPath, origin), descriptor, credentials, includeReviewTotals));
  lifetime.check();
  readToken(response, tokens);
  let expectedSubject = descriptor.kind === 'subject' ? descriptor.id : undefined;

  if (descriptor.kind === 'subject' && response.status === 308) {
    const location = response.headers.get('location');
    if (location !== null) {
      let target: URL | undefined;
      try {
        target = new URL(location, new URL(initialPath, origin));
      } catch {
        // An invalid Location leaves the original redirect response as the result.
      }
      if (
        target?.origin === origin &&
        target.username === '' &&
        target.password === '' &&
        target.search === '' &&
        target.hash === '' &&
        /^\/v1\/subjects\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(target.pathname) &&
        // URL parsing normalizes dot segments and empty query/fragment markers; refuse those too.
        (location === target.pathname || location === `${origin}${target.pathname}`)
      ) {
        if (verifyOverviewAddress) {
          const observed = await lifetime.result(response);
          const redirect = isObject(observed.body) ? observed.body.redirect : undefined;
          const to = target.pathname.slice('/v1/subjects/'.length);
          if (!isObject(redirect) || redirect.from !== descriptor.id || redirect.to !== to || to === descriptor.id)
            return { result: observed, tokens };
          expectedSubject = to;
        } else await lifetime.close(response);
        lifetime.check();
        response = await dispatch(requestFor(target, read.descriptor, credentials));
        lifetime.check();
        readToken(response, tokens);
      }
    }
  }

  const result = await lifetime.result(response);
  if (verifyOverviewAddress && expectedSubject && result.status === 200) {
    const subject = isObject(result.body) ? result.body.subject : undefined;
    if (!isObject(subject) || subject.id !== expectedSubject) throw new ProblemError('dependency_unavailable');
  }
  return { result, tokens };
}

/** The same search canonical used by `readPage`, including language overlay and admitted limit. */
export function preparePageRead(
  descriptor: PageRead,
  languages?: readonly string[],
): { descriptor: StandaloneRead; canonical: string } {
  if (zoneOnlyRead(descriptor)) throw new PageReadError([{ pointer: '/reads', code: 'unsupported' }]);
  if (descriptor.kind !== 'search') return { descriptor, canonical: canonicalize(descriptor)! };
  const prepared: PageRead = {
    ...descriptor,
    kind: 'search',
    body: {
      ...descriptor.body,
      limit: validateSearchLimit((descriptor.body as Record<string, unknown>).limit),
      ...(languages === undefined ? {} : { languages: [...languages] }),
    },
  };
  return { descriptor: prepared, canonical: canonicalize(prepared)! };
}

type PublicInverse = { visit: PublicInverseVisit; unlikely: (property: string) => boolean };

function inverseGroup(reads: readonly PreparedRead[], { visit, unlikely }: PublicInverse) {
  if (
    reads.some(
      ({ descriptor: d }) =>
        (d.kind !== 'links' &&
          d.kind !== 'relations' &&
          d.kind !== 'relatedWorks' &&
          d.kind !== 'subjectThreads' &&
          d.kind !== 'collections') ||
        d.id !== visit.subject,
    )
  )
    return;
  const eligible = reads.filter((read): read is PreparedRead<Extract<StandaloneRead, { kind: 'links' }>> => {
    const d = read.descriptor;
    return (
      d.kind === 'links' &&
      d.context === visit.context &&
      d.type === undefined &&
      d.filter === undefined &&
      d.cursor === undefined &&
      d.property !== 'schema:exampleOfWork'
    );
  });
  // Keep likely populated lists parallel. One normal list can carry the
  // negative probes, even when it has a different limit or returns a cursor.
  const candidates = eligible.filter(({ descriptor }) => unlikely(descriptor.property));
  const first = eligible.find((read) => !candidates.includes(read)) ?? candidates.shift();
  if (!first || !candidates.length) return;
  const selection = [first, ...candidates].map(({ descriptor: { property, limit } }) => ({ property, limit }));
  if (new Set(selection.map(({ property }) => property)).size !== selection.length) return;
  return { first, peers: candidates, visit, selection };
}

function coveredLinksPage({ status, body, headers }: PageResult) {
  return (
    status === 200 &&
    !headers &&
    isObject(body) &&
    Object.keys(body).length === 3 &&
    Array.isArray(body.links) &&
    (body.next === null || typeof body.next === 'string') &&
    isObject(body.freshness) &&
    Object.keys(body.freshness).length === 3 &&
    body.freshness.consistency === 'eventual' &&
    body.freshness.target_seconds === 10 &&
    body.freshness.caught_up === true
  );
}

export async function readPage(options: {
  relatedWorks?: (
    descriptor: Extract<PageRead, { kind: 'relatedWorks' }>,
    language: string | null,
    seen: readonly SessionComponent[],
  ) => Promise<
    { body: unknown; component: SessionComponent } | { error: 'invalid_cursor' | 'stale_cursor' } | undefined
  >;
  inverse?: PublicInverse;
  bookCatalogue?: BookCatalogueReader;
  dispatch: (request: Request) => Promise<Response>;
  incoming: Request;
  /** Original absolute page deadline; an earlier ambient request deadline also applies. */
  deadline?: number;
  reads: Record<string, PageRead>;
  /** Set only by the configured literary Subject page after resolving its native identity. */
  includeReviewTotals?: boolean;
  /** Bind the original and its sole successor before using a Subject for a canonical address. */
  verifyOverviewAddress?: boolean;
  session: SessionKeys;
  languages?: readonly string[];
  documents?: PageDocumentRead;
  observed?: ReadonlyMap<string, PageResult>;
  budget?: PageReadBudget;
  /** Native owner discovery. The HTTP owner binds the current principal; clients supply no account ID. */
  resolveBuiltin?: (
    source: Exclude<Extract<PageRead, { kind: 'members' }>['source'], { kind: 'collection' }>,
  ) => Promise<{ id: string } | null>;
}): Promise<{ results: Record<string, PageResult>; session: string | null; documents: Record<string, unknown> }> {
  return withPageReadLifetime(options.incoming, options.deadline, (lifetime) => executePageReads(options, lifetime));
}

async function executePageReads(options: Parameters<typeof readPage>[0], lifetime: PageReadLifetime) {
  const reads = validateReads(options.reads).map((read) => {
    const prepared = preparePageRead(read.descriptor, options.languages);
    return { ...read, descriptor: prepared.descriptor, canonical: prepared.canonical };
  });
  const unique = new Map<string, PreparedRead>();
  for (const read of reads) if (!unique.has(read.canonical)) unique.set(read.canonical, read);

  const budget = options.budget ?? new PageReadBudget();
  const observed = new Map(options.observed);
  let descriptor: PageDocumentRead | undefined;
  if (options.documents) {
    const snapshot = copyJSON(options.documents, '/documents');
    if (
      !isObject(snapshot) ||
      Object.keys(snapshot).some((key) => !['kind', 'id', 'context', 'properties'].includes(key)) ||
      snapshot.kind !== 'documents' ||
      typeof snapshot.id !== 'string' ||
      !UUID_PATTERN.test(snapshot.id) ||
      (snapshot.context !== undefined &&
        (typeof snapshot.context !== 'string' || !UUID_PATTERN.test(snapshot.context))) ||
      !Array.isArray(snapshot.properties) ||
      !snapshot.properties.every((property) => typeof property === 'string' && CURIE_PATTERN.test(property))
    )
      throw new PageReadError([{ pointer: '/documents', code: 'invalid_format' }]);
    descriptor = {
      kind: 'documents',
      id: snapshot.id,
      ...(typeof snapshot.context === 'string' ? { context: snapshot.context } : {}),
      properties: snapshot.properties,
    };
  }
  const nativeCost = (read: PreparedRead) =>
    read.descriptor.kind === 'search'
      ? validateSearchLimit((read.descriptor.body as Record<string, unknown>).limit)
      : readCost(read.descriptor);
  const origin = new URL(options.incoming.url).origin;
  const credentials = {
    authorization: options.incoming.headers.get('authorization'),
    session: options.incoming.headers.get(SESSION_HEADER),
    language: options.languages?.join(',') ?? options.incoming.headers.get('accept-language'),
  };
  const tokens: string[] = [];
  const forwardToken = (token: string | null) => {
    lifetime.check();
    if (token === null) return;
    let components =
      credentials.session === null
        ? []
        : (decodeSession(options.session.ring, options.session.scope, credentials.session) ?? []);
    for (const component of decodeSession(options.session.ring, options.session.scope, token) ?? [])
      components = mergeSession(components, component);
    const session = encodeSession(options.session.ring, options.session.scope, components);
    lifetime.check();
    tokens.push(token);
    credentials.session = session;
  };
  const guards: Array<() => Promise<void>> = [];
  const execute = async (read: PreparedRead, dispatch = options.dispatch): Promise<DispatchResult> => {
    lifetime.check();
    const descriptor = read.descriptor;
    if (descriptor.kind === 'relatedWorks') {
      budget.charge(nativeCost(read));
      const seen = credentials.session
        ? (decodeSession(options.session.ring, options.session.scope, credentials.session) ?? [])
        : [];
      const page = await options.relatedWorks?.(descriptor, credentials.language, seen).catch(() => undefined);
      lifetime.check();
      if (!page) return { result: { status: 503, body: { code: 'dependency_unavailable' } }, tokens: [] };
      if ('error' in page)
        return {
          result: { status: page.error === 'invalid_cursor' ? 400 : 409, body: { code: page.error } },
          tokens: [],
        };
      forwardToken(encodeSession(options.session.ring, options.session.scope, [page.component]));
      return { result: { status: 200, body: page.body }, tokens: [] };
    }
    if (options.bookCatalogue && descriptor.kind === 'search') {
      const request = bookTypeListRequest(descriptor.body, descriptor.cursor);
      if (request) {
        budget.charge(nativeCost(read));
        try {
          const body = await options.bookCatalogue(request);
          lifetime.check();
          return { result: { status: 200, body }, tokens: [] };
        } catch (error) {
          lifetime.check();
          const response = problemResponse(error, { method: 'POST', id: Bun.randomUUIDv7(), readOnly: true });
          return { result: await lifetime.result(response), tokens: [] };
        }
      }
    }
    if (descriptor.kind === 'members' && descriptor.source.kind !== 'collection') {
      const concealed = (): DispatchResult => ({ result: { status: 404, body: { code: 'not_found' } }, tokens: [] });
      if (!options.resolveBuiltin)
        return {
          result: await lifetime.result(
            problemResponse(new ProblemError('dependency_unavailable'), { method: 'GET', id: 'page' }),
          ),
          tokens: [],
        };
      const resolve = async () => {
        lifetime.check();
        budget.charge(1);
        const source = await options.resolveBuiltin!(
          descriptor.source as Exclude<typeof descriptor.source, { kind: 'collection' }>,
        );
        lifetime.check();
        return source;
      };
      try {
        const source = await resolve();
        if (!source) return concealed();
        let result: DispatchResult;
        {
          const bound: PageRead = { ...descriptor, source: { kind: 'collection', id: source.id } };
          result = await executeRead(
            { ...read, descriptor: bound },
            origin,
            credentials,
            async (request) => {
              lifetime.check();
              budget.charge(descriptor.limit);
              const response = await lifetime.dispatch(options.dispatch, request);
              forwardToken(response.headers.get(SESSION_HEADER));
              return response;
            },
            lifetime,
          );
        }
        guards.push(async () => {
          try {
            const current = await resolve();
            if (!current) result.result = concealed().result;
            else if (current.id !== source.id)
              result.result = await lifetime.result(
                problemResponse(new ProblemError('dependency_unavailable'), { method: 'GET', id: 'page' }),
              );
          } catch (error) {
            lifetime.check();
            if (!(error instanceof ProblemError)) throw error;
            result.result = await lifetime.result(problemResponse(error, { method: 'GET', id: 'page' }));
          }
        });
        return result;
      } catch (error) {
        lifetime.check();
        if (!(error instanceof ProblemError)) throw error;
        return { result: await lifetime.result(problemResponse(error, { method: 'GET', id: 'page' })), tokens: [] };
      }
    }
    return executeRead(
      read,
      origin,
      credentials,
      async (request) => {
        lifetime.check();
        budget.charge(nativeCost(read));
        const response = await lifetime.dispatch(dispatch, request);
        forwardToken(response.headers.get(SESSION_HEADER));
        return response;
      },
      lifetime,
      options.includeReviewTotals,
      options.verifyOverviewAddress,
    );
  };
  if (descriptor) {
    const subject: PageRead = {
      kind: 'subject',
      id: descriptor.id,
      ...(descriptor.context ? { context: descriptor.context } : {}),
    };
    const canonical = canonicalize(subject)!;
    if (!observed.has(canonical)) {
      const result = await withPublicStatementReader(() => execute({ key: 'subject', descriptor: subject, canonical }));
      lifetime.check();
      observed.set(canonical, result.result);
    }
  }
  const subjectResult = descriptor
    ? observed.get(
        canonicalize({
          kind: 'subject',
          id: descriptor.id,
          ...(descriptor.context ? { context: descriptor.context } : {}),
        })!,
      )
    : undefined;
  const subject =
    subjectResult?.status === 200 && isObject(subjectResult.body) ? subjectResult.body.subject : undefined;
  const references =
    descriptor && isObject(subject) && subject.id === descriptor.id
      ? pageDocumentReferences(subject, descriptor.properties, options.languages?.[0] ?? 'en')
      : [];
  const documentIds = [...new Set(references.map((reference) => reference.document))];
  const distinctReads = [...unique.values()].filter((read) => !observed.has(read.canonical));
  // This is the effective dependent plan. Reject it as a whole before any body/list execution; never truncate values.
  lifetime.check();
  if (documentIds.length > MAX_PAGE_DOCUMENTS) throw new PageReadError([{ pointer: '/reads', code: 'out_of_range' }]);
  budget.admit(
    distinctReads.length +
      documentIds.length +
      distinctReads.filter((read) => read.descriptor.kind === 'members' && read.descriptor.source.kind !== 'collection')
        .length *
        2,
    distinctReads.reduce(
      (sum, read) =>
        sum +
        nativeCost(read) +
        (read.descriptor.kind === 'members' && read.descriptor.source.kind !== 'collection' ? 2 : 0),
      0,
    ) + documentIds.length,
  );
  const completed = new Array<DispatchResult | undefined>(distinctReads.length);
  // Admit every key first. The native group occupies one of four workers.
  // Retain the original dispatch and session forwarding for every miss.
  const group = options.inverse ? inverseGroup(distinctReads, options.inverse) : undefined;
  await withPublicStatementReader(async () => {
    const run = (batch: readonly PreparedRead[]) =>
      runComposedPageReads(
        batch,
        async (read, position) => {
          const index = group ? distinctReads.indexOf(read) : position;
          if (!group || read !== group.first) {
            completed[index] = await execute(read);
            return;
          }
          const observed = await execute(read, (request) =>
            group.visit.dispatch(request, options.dispatch, group.selection),
          );
          completed[index] = observed;
          lifetime.check();
          const token = observed.tokens[0];
          if (!coveredLinksPage(observed.result) || !token) return;
          const proof = group.visit.use(decodeSession(options.session.ring, options.session.scope, token) ?? []);
          if (!proof) return;
          for (const peer of group.peers) {
            if (!proof.properties.includes(peer.descriptor.property)) continue;
            budget.charge(nativeCost(peer));
            completed[distinctReads.indexOf(peer)] = {
              result: { status: 200, body: structuredClone(proof.body) },
              tokens: [],
            };
          }
        },
        () => lifetime.check(),
      );
    const deferred: readonly PreparedRead[] | undefined = group?.peers;
    await run(deferred ? distinctReads.filter((read) => !deferred.includes(read)) : distinctReads);
    if (group) {
      const missing = group.peers.filter((peer) => !completed[distinctReads.indexOf(peer)]);
      if (missing.length) await run(missing);
    }
  });

  const byCanonical = new Map(observed);
  for (let index = 0; index < distinctReads.length; index++) {
    byCanonical.set(distinctReads[index]!.canonical, completed[index]!.result);
  }

  const documents: Record<string, unknown> = {};
  const subjectCanonical = descriptor
    ? canonicalize({
        kind: 'subject' as const,
        id: descriptor.id,
        ...(descriptor.context ? { context: descriptor.context } : {}),
      })
    : undefined;
  const setSubjectResult = (result: PageResult) => {
    if (subjectCanonical) byCanonical.set(subjectCanonical, result);
  };
  const failDocument = async () => {
    setSubjectResult(
      await lifetime.result(problemResponse(new ProblemError('dependency_unavailable'), { method: 'GET', id: 'page' })),
    );
  };
  for (const id of documentIds) {
    lifetime.check();
    budget.charge(1);
    const headers = new Headers();
    if (credentials.authorization !== null) headers.set('authorization', credentials.authorization);
    if (credentials.session !== null) headers.set(SESSION_HEADER, credentials.session);
    const response = await lifetime.dispatch(
      options.dispatch,
      new Request(new URL(`/v1/documents/${id}`, origin), {
        headers,
        redirect: 'manual',
      }),
    );
    forwardToken(response.headers.get(SESSION_HEADER));
    if (response.status === 404) {
      await lifetime.close(response);
      lifetime.check();
      continue;
    }
    const result = await lifetime.result(response);
    if (result.status !== 200) {
      setSubjectResult(result);
      break;
    }
    const document = isObject(result.body) ? result.body.document : undefined;
    const selectedReference = references.find((value) => value.document === id);
    if (
      !selectedReference ||
      !isObject(document) ||
      document.id !== id ||
      document.subjectId !== descriptor?.id ||
      document.candidateId !== selectedReference.candidate ||
      document.language !== selectedReference.language ||
      document.digest !== selectedReference.digest
    ) {
      await failDocument();
      break;
    }
    if (document.availability !== 'available') continue;
    if (!checkDocument(document.body)) {
      await failDocument();
      break;
    }
    const canonical = serializeDocument(document.body);
    if (
      Buffer.byteLength(canonical) > CONTENT_DOCUMENT_BYTES ||
      createHash('sha256').update(canonical).digest('hex') !== document.digest
    ) {
      await failDocument();
      break;
    }
    for (const reference of references) {
      if (
        document.id === reference.document &&
        document.subjectId === descriptor?.id &&
        document.candidateId === reference.candidate &&
        document.language === reference.language &&
        document.digest === reference.digest
      )
        documents[reference.candidate] = document;
    }
  }

  for (const guard of guards) {
    lifetime.check();
    await guard();
  }
  lifetime.check();
  for (let index = 0; index < distinctReads.length; index++) {
    if (distinctReads[index]!.descriptor.kind === 'members')
      byCanonical.set(distinctReads[index]!.canonical, completed[index]!.result);
  }

  const resultEntries = reads.map(({ key, canonical }) => [key, byCanonical.get(canonical)!] as const);
  const results = Object.fromEntries(resultEntries) as Record<string, PageResult>;

  return {
    results,
    documents,
    session: tokens.length ? credentials.session : null,
  };
}

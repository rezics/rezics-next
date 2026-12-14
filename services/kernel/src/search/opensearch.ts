import { SearchUnavailableError } from './operation-outcomes.ts';
import type { Span } from '@opentelemetry/api';
import { endKernelDependency, kernelTelemetryEnabled, startKernelDependency } from '../telemetry.ts';
export { SearchUnavailableError } from './operation-outcomes.ts';

// Exact physical reads only. Inventory and alias readers must retain every returned index key.
export const INDEX_UUID_QUERY = Object.freeze({ filter_path: '*.settings.index.uuid,error,status' });

export type SearchQuery = Record<string, string | number | boolean>;

/** Internal physical byte reservation and absolute caller deadline. The meter returns no verdict. */
export type SearchRequestWork = Readonly<{ bytes: number; deadline: number; settle(bytes: number): void }>;
export type SearchRequestOptions = {
  query?: SearchQuery;
  /** Internal native task group used to drain an explicitly retired reader. */
  opaqueId?: string;
  timeoutMs?: number;
  work?: SearchRequestWork;
  /** Lower the native response byte ceiling for a contract with a smaller reply. */
  maxResponseBytes?: number;
  /** Check the exact successful bytes before the native response is parsed. */
  verifySuccessfulResponse?: (headers: Headers, body: Uint8Array) => void;
  /** Internal owner cancellation; callers still await the request's terminal result. */
  signal?: AbortSignal;
};

/** An instrumented transport can attach iterator counts from a checked profile of the same PIT query. */
export type OpenSearch = {
  /** The native transport can verify the analyzer and account for every search_text input. */
  bookRankTerms?: true;
  /** The app's OpenSearch distribution checks each shard and the current index within one Book PIT request. */
  boundBookPit?: true;
  /** Single-node native reader comparison. Each serving claim still owns its own observation. */
  discoveryReaderLease?: true;
  request<T = unknown>(
    method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
    path: string,
    body?: unknown,
    options?: SearchRequestOptions,
  ): Promise<{ status: number; body: T; measuredIteratorSteps?: number }>;
  bulk<T = unknown>(
    lines: readonly unknown[],
    options?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<T>;
  /** Exact native bigint NDJSON; optional only for historical Subject-only test transports. */
  bulkRaw?<T = unknown>(
    body: string,
    options?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal },
  ): Promise<T>;
  /** Exact original JSON source proof for a keyed write already behind a refresh barrier. */
  verifyRefreshedSource?(
    expected: Readonly<{ index: string; id: string; version: bigint; source: string }>,
    options?: Pick<SearchRequestOptions, 'timeoutMs' | 'signal'>,
  ): Promise<void>;
};

export class OpenSearchError extends Error {
  status: number;
  type: string | null;
  reason: string | null;
  body: unknown;

  constructor(status: number, body: unknown) {
    const error = body && typeof body === 'object' ? (body as { error?: unknown }).error : undefined;
    const details = error && typeof error === 'object' ? (error as { type?: unknown; reason?: unknown }) : undefined;
    const type = typeof details?.type === 'string' ? details.type : null;
    const reason = typeof details?.reason === 'string' ? details.reason : null;
    // Native diagnostics are internal metadata, never the error's printable message.
    super(`OpenSearch request failed with HTTP ${status}`);
    this.name = 'OpenSearchError';
    this.status = status;
    this.type = type;
    this.reason = reason;
    this.body = body;
  }
}

/** A successful HTTP response crossed the bounded native transport allowance. */
export class OpenSearchResponseTooLargeError extends SearchUnavailableError {}

const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const SOURCE_FIELD = Buffer.from(',"_source":');
type SourceProof = Parameters<NonNullable<OpenSearch['verifyRefreshedSource']>>[0];

export function parseOpenSearchJson(text: string): unknown {
  // Preserve native integers outside the JS safe range without touching quoted strings.
  const exact = /\d{16}/.test(text)
    ? text.replace(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (token) =>
        /^-?\d+$/.test(token) && !Number.isSafeInteger(Number(token)) ? JSON.stringify(token) : token,
      )
    : text;
  return JSON.parse(exact);
}

/** Unfiltered document GET puts the stored JSON source after its identity metadata. */
async function verifyDocumentStream(response: Response, controller: AbortController, proof: SourceProof) {
  if (!response.body) throw new SearchUnavailableError();
  const reader = response.body.getReader();
  try {
    const expected = Buffer.from(proof.source + '}');
    const header = Buffer.alloc(4096);
    let headerBytes = 0;
    let compared = 0;
    let verifiedHeader = false;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      let bytes = value;
      if (!verifiedHeader) {
        const copied = Math.min(bytes.length, header.length - headerBytes);
        header.set(bytes.subarray(0, copied), headerBytes);
        const end = headerBytes + copied;
        const field = header.subarray(0, end).indexOf(SOURCE_FIELD, Math.max(0, headerBytes - SOURCE_FIELD.length));
        if (field < 0) {
          if (end === header.length) throw new SearchUnavailableError();
          headerBytes = end;
          continue;
        }
        const metadata = parseOpenSearchJson(
          new TextDecoder('utf-8', { fatal: true }).decode(header.subarray(0, field)) + '}',
        ) as { found?: boolean; _index?: string; _id?: string; _version?: string | number } | null;
        if (
          metadata?.found !== true ||
          metadata._index !== proof.index ||
          metadata._id !== proof.id ||
          String(metadata._version) !== proof.version.toString()
        )
          throw new SearchUnavailableError();
        verifiedHeader = true;
        bytes = bytes.subarray(field + SOURCE_FIELD.length - headerBytes);
      }
      if (
        bytes.length > expected.length - compared ||
        !expected.subarray(compared, compared + bytes.length).equals(bytes)
      )
        throw new SearchUnavailableError();
      compared += bytes.length;
    }
    if (!verifiedHeader || compared !== expected.length) throw new SearchUnavailableError();
  } catch (error) {
    controller.abort();
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function readResponse(
  response: Response,
  controller: AbortController,
  limit: number,
  work?: SearchRequestWork,
  verify?: SearchRequestOptions['verifySuccessfulResponse'],
): Promise<string> {
  // HEAD may advertise the GET representation's length without containing any response bytes.
  if (!response.body) {
    if (response.ok && verify) verify(response.headers, new Uint8Array());
    return '';
  }
  const reader = response.body.getReader();
  try {
    const length = response.headers.get('content-length');
    const tooLarge = () => (response.ok ? new OpenSearchResponseTooLargeError() : new SearchUnavailableError());
    if (length !== null && /^\d+$/.test(length) && Number(length) > limit) throw tooLarge();

    // A single native chunk already contains the complete small response. Fragmented bodies
    // grow one destination as bytes arrive. The wire length never authorizes a larger allocation.
    let bytes: Uint8Array | undefined;
    let storage: ArrayBuffer | undefined;
    let used = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > limit - used) throw tooLarge();
      if (value.byteLength === 0) continue;
      if (!bytes) bytes = value;
      else {
        const needed = used + value.byteLength;
        if (needed > bytes.byteLength) {
          const capacity = Math.min(limit, Math.max(needed, 2 * used));
          if (storage) storage.resize(capacity);
          else {
            storage = new ArrayBuffer(capacity, { maxByteLength: limit });
            const target = new Uint8Array(storage);
            target.set(bytes);
            bytes = target;
          }
        }
        bytes.set(value, used);
      }
      used += value.byteLength;
    }
    work?.settle(used);
    const content = bytes?.subarray(0, used);
    if (response.ok && verify) verify(response.headers, content ?? new Uint8Array());
    return content ? new TextDecoder('utf-8', { fatal: true }).decode(content) : '';
  } catch (error) {
    // Abort the native producer as well as cancelling the stream before relinquishing reader ownership.
    controller.abort();
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}

function unavailableMessage(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') return 'OpenSearch request timed out';
  return 'OpenSearch is unavailable';
}

export function createOpenSearch(
  url: string,
  options: {
    boundBookPit?: true;
    discoveryReaderLease?: true;
    timeoutMs?: number;
    /** Internal tests may only lower the hard ceiling. */ maxResponseBytes?: number;
  } = {},
): OpenSearch {
  const base = new URL(url.endsWith('/') ? url : `${url}/`);
  const defaultTimeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const responseLimit = options.maxResponseBytes ?? MAX_RESPONSE_BYTES;
  if (!Number.isSafeInteger(responseLimit) || responseLimit < 1 || responseLimit > MAX_RESPONSE_BYTES)
    throw new RangeError('OpenSearch response limit must be a positive integer at most 4 MiB');

  async function execute<T>(
    method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
    path: string,
    body: string | undefined,
    contentType: string | undefined,
    requestOptions: SearchRequestOptions,
    span: Span | undefined,
    proof?: SourceProof,
  ): Promise<{ status: number; body: T }> {
    const work = requestOptions.work;
    const inputBytes = Buffer.byteLength(body ?? '', 'utf8');
    if (
      work &&
      (!Number.isSafeInteger(work.bytes) ||
        work.bytes <= inputBytes ||
        !Number.isFinite(work.deadline) ||
        work.deadline <= Date.now())
    )
      throw new SearchUnavailableError();
    work?.settle(inputBytes);
    let limit = work ? Math.min(responseLimit, work.bytes - inputBytes) : responseLimit;
    const maximum = requestOptions.maxResponseBytes;
    if (maximum !== undefined) {
      if (!Number.isSafeInteger(maximum) || maximum < 1 || maximum > MAX_RESPONSE_BYTES)
        throw new RangeError('OpenSearch response limit must be a positive integer at most 4 MiB');
      limit = Math.min(limit, maximum);
    }
    const timeoutMs = Math.min(
      requestOptions.timeoutMs ?? defaultTimeoutMs,
      work ? Math.max(1, work.deadline - Date.now()) : Infinity,
    );
    const target = new URL(path.replace(/^\/+/, ''), base);
    if (requestOptions.query) {
      for (const [key, value] of Object.entries(requestOptions.query)) target.searchParams.set(key, String(value));
    }

    const headers = new Headers({ accept: 'application/json' });
    if (contentType) headers.set('content-type', contentType);
    if (requestOptions.opaqueId !== undefined) {
      if (!/^[a-z0-9-]{1,80}$/.test(requestOptions.opaqueId)) throw new TypeError('Invalid OpenSearch task group');
      headers.set('X-Opaque-Id', requestOptions.opaqueId);
    }
    const controller = new AbortController();
    const abort = () => controller.abort(requestOptions.signal?.reason);
    if (requestOptions.signal?.aborted) abort();
    else requestOptions.signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(
      () => controller.abort(new DOMException('OpenSearch request timed out', 'TimeoutError')),
      timeoutMs,
    );
    const request: RequestInit = {
      method,
      headers,
      signal: controller.signal,
    };
    if (method !== 'HEAD' && body !== undefined) request.body = body;
    let response: Response;
    let responseText: string;
    try {
      response = await fetch(target, request);
      span?.setAttribute('http.response.status_code', response.status);
      if (proof && response.status === 200) {
        await verifyDocumentStream(response, controller, proof);
        return { status: 200, body: undefined as T };
      }
      responseText = await readResponse(response, controller, limit, work, requestOptions.verifySuccessfulResponse);
    } catch (error) {
      // Fetch/parser errors can carry configured credentials or response excerpts. Do not retain them as causes.
      if (error instanceof OpenSearchResponseTooLargeError) throw new OpenSearchResponseTooLargeError();
      throw new SearchUnavailableError(unavailableMessage(error));
    } finally {
      clearTimeout(timeout);
      requestOptions.signal?.removeEventListener('abort', abort);
    }

    if (response.status === 502 || response.status === 503 || response.status === 504) {
      throw new SearchUnavailableError(`OpenSearch is unavailable (HTTP ${response.status})`);
    }
    let responseBody: unknown;
    if (responseText) {
      try {
        responseBody = parseOpenSearchJson(responseText);
      } catch {
        if (response.status < 400) throw new SearchUnavailableError();
        // Non-JSON native errors retain their HTTP classification without retaining a raw response payload.
      }
    }
    if (response.status >= 400) throw new OpenSearchError(response.status, responseBody);
    return { status: response.status, body: responseBody as T };
  }

  function send<T>(
    method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
    path: string,
    body: string | undefined,
    contentType: string | undefined,
    requestOptions: SearchRequestOptions = {},
    proof?: SourceProof,
  ) {
    if (!kernelTelemetryEnabled()) return execute<T>(method, path, body, contentType, requestOptions, undefined, proof);
    const operation =
      /\/(?:_|%5F)(search|msearch|bulk|count|mget|refresh|alias|settings|pit)(?:\/|$)/i
        .exec(path)?.[1]
        ?.toLowerCase() ?? 'request';
    const span = startKernelDependency(`opensearch ${operation}`, {
      'db.system.name': 'opensearch',
      'db.operation.name': operation,
      'http.request.method': method,
    });
    const result = execute<T>(method, path, body, contentType, requestOptions, span, proof);
    if (!span) return result;
    return result.then(
      (value) => {
        endKernelDependency(span, false);
        return value;
      },
      (error: unknown) => {
        endKernelDependency(span, true);
        throw error;
      },
    );
  }

  return {
    bookRankTerms: true,
    ...(options.boundBookPit && { boundBookPit: options.boundBookPit }),
    ...(options.discoveryReaderLease && { discoveryReaderLease: options.discoveryReaderLease }),
    async verifyRefreshedSource(proof, requestOptions) {
      const { status } = await send(
        'GET',
        `/${encodeURIComponent(proof.index)}/_doc/${encodeURIComponent(proof.id)}`,
        undefined,
        undefined,
        { ...requestOptions, query: { realtime: false, version: proof.version.toString() } },
        proof,
      );
      if (status !== 200) throw new SearchUnavailableError();
    },
    bulkRaw<T = unknown>(
      body: string,
      requestOptions?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal },
    ) {
      return send<T>('POST', '/_bulk', body, 'application/x-ndjson', requestOptions).then((result) => result.body);
    },
    request<T = unknown>(
      method: 'GET' | 'PUT' | 'POST' | 'DELETE' | 'HEAD',
      path: string,
      body?: unknown,
      requestOptions?: SearchRequestOptions,
    ): Promise<{ status: number; body: T }> {
      let json: string | undefined;
      if (body !== undefined) json = JSON.stringify(body);
      return send<T>(method, path, json, body === undefined ? undefined : 'application/json', requestOptions);
    },

    bulk<T = unknown>(
      lines: readonly unknown[],
      requestOptions?: { query?: SearchQuery; timeoutMs?: number; signal?: AbortSignal },
    ): Promise<T> {
      const serialized = lines.map((line) => {
        const value = JSON.stringify(line);
        if (value === undefined) throw new TypeError('Bulk lines must be JSON serializable values');
        return value;
      });
      return send<T>('POST', '/_bulk', `${serialized.join('\n')}\n`, 'application/x-ndjson', requestOptions).then(
        (response) => response.body,
      );
    },
  };
}

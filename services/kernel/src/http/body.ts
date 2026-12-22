import { memoizedValue } from '../memoized.ts';
import { ProblemError } from './problem-error.ts';
import { parseStrictJson } from './strict-json.ts';

export const DEFAULT_BODY_LIMIT = 1_048_576;
export function MAX_BODY_LIMIT() {
  return memoizedValue(MAX_BODY_LIMIT, () => {
    // The private Platform listener only parses bounded JSON and has no Definitions routes.
    const { RELEASE_LIMITS } = require('@rezics/definitions') as typeof import('@rezics/definitions');
    return RELEASE_LIMITS.bytes + 65_536;
  });
}
// The owner-private native archive consumer accepts a capped 34 MiB document as base64 JSON.
export function MAX_HTTP_BODY_LIMIT() {
  return memoizedValue(MAX_HTTP_BODY_LIMIT, () => Math.max(MAX_BODY_LIMIT(), 48 * 1024 * 1024));
}
export type BodyMode = 'json' | 'raw';
type OwnedBody = Readonly<{ bytes: Uint8Array; wireBytes: number }>;
const bodies = new WeakMap<Request, OwnedBody>();
const ingress = new WeakMap<Request, { budget: IngressBodyBudget; reserved?: number; refusal?: ProblemError }>();

export class IngressBodyBudget {
  private readonly used: Int32Array;

  constructor(
    readonly limit: number,
    shared?: SharedArrayBuffer,
  ) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 0x7fffffff)
      throw new TypeError('Ingress body budget must fit in a positive signed integer');
    this.used = shared ? new Int32Array(shared, 0, 1) : new Int32Array(1);
  }

  get reserved(): number {
    return Atomics.load(this.used, 0);
  }

  reserve(bytes: number): boolean {
    if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > this.limit) return false;
    let used = this.reserved;
    while (used + bytes <= this.limit) {
      const observed = Atomics.compareExchange(this.used, 0, used, used + bytes);
      if (observed === used) return true;
      used = observed;
    }
    return false;
  }

  release(bytes: number): void {
    const previous = Atomics.sub(this.used, 0, bytes);
    if (previous < bytes) throw new Error('Ingress body reservation underflow');
  }
}

export function bindIngressBodyBudget(request: Request, budget: IngressBodyBudget): void {
  if (request.body !== null) ingress.set(request, { budget });
}

/** Charge at the read boundary so specialized parsers can keep their wire rules. */
export function reserveIngressBody(request: Request, limit: number): void {
  const entry = ingress.get(request);
  if (!entry || entry.reserved !== undefined) return;
  const declared = request.headers.get('content-length');
  const length = declared === null ? NaN : Number(declared);
  const bytes = Number.isSafeInteger(length) && length >= 0 ? Math.min(length, limit) : limit;
  if (!entry.budget.reserve(bytes)) {
    entry.refusal = new ProblemError('overloaded', { headers: { 'retry-after': '1' } });
    throw entry.refusal;
  }
  entry.reserved = bytes;
}

export function ingressBodyRefusal(request: Request): ProblemError | undefined {
  return ingress.get(request)?.refusal;
}

export function releaseIngressBody(request: Request): void {
  bodies.delete(request);
  const entry = ingress.get(request);
  if (!entry) return;
  if (entry.reserved !== undefined) entry.budget.release(entry.reserved);
  ingress.delete(request);
}

export function requestBody(request: Request): OwnedBody | undefined {
  return bodies.get(request);
}

export function bodyWireBytes(request: Request): number | undefined {
  return bodies.get(request)?.wireBytes;
}

export function bodyBytes(request: Request): Uint8Array | undefined {
  return bodies.get(request)?.bytes;
}

export async function readBoundedBody(request: Request, limit: number): Promise<Uint8Array> {
  const declared = request.headers.get('content-length');
  if (declared !== null) {
    const length = Number(declared);
    if (!Number.isSafeInteger(length) || length < 0) throw new ProblemError('invalid_request');
    if (length > limit) throw new ProblemError('content_too_large');
  }
  const reader = request.body?.getReader();
  if (!reader) {
    const empty = new Uint8Array();
    bodies.set(request, Object.freeze({ bytes: empty, wireBytes: 0 }));
    return empty;
  }
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new ProblemError('content_too_large');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const owned = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    owned.set(chunk, offset);
    offset += chunk.byteLength;
  }
  bodies.set(request, Object.freeze({ bytes: owned, wireBytes: length }));
  return owned;
}

export async function parseBoundedBody(request: Request, limit: number, mode: BodyMode): Promise<unknown> {
  if (request.body === null) {
    await readBoundedBody(request, limit);
    return undefined;
  }
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mode === 'json' && mediaType !== 'application/json' && !mediaType?.endsWith('+json'))
    throw new ProblemError('invalid_request');
  const bytes = await readBoundedBody(request, limit);
  if (mode === 'raw') return bytes;
  try {
    return parseStrictJson(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ProblemError('invalid_request');
  }
}

export function bodyLimitOf(detail: Record<string, unknown> | undefined): number {
  const limit = detail?.['x-body-limit'];
  return typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0 ? limit : DEFAULT_BODY_LIMIT;
}

export function bodyModeOf(detail: Record<string, unknown> | undefined): BodyMode {
  return detail?.['x-body-mode'] === 'raw' ? 'raw' : 'json';
}

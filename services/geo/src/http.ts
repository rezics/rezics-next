import { createHash, timingSafeEqual } from 'node:crypto';

import { GeoInputError, GeoProjectionChangedError, GeoQueryUnavailableError, type GeoPort } from './contract';

const BASE_PATH = '/internal/geo/v1/';
const MAX_REQUEST_BYTES = 8 * 1024 * 1024;
const MAX_RESPONSE_BYTES = 32 * 1024 * 1024;
const REQUEST_BODY_TIMEOUT_MS = 5_000;
const DEFAULT_TIMEOUT_MS = 12_000;

type Operation = keyof GeoPort;
type Input<Method extends Operation> = Parameters<GeoPort[Method]>[0];

class PayloadTooLarge extends Error {}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function readJson(message: Request | Response, limit: number, signal: AbortSignal): Promise<unknown> {
  const { body } = message;
  if (Number(message.headers.get('content-length')) > limit) {
    void body?.cancel().catch(() => {});
    throw new PayloadTooLarge();
  }
  if (!body) throw new Error('Missing JSON body');

  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const interrupt = () => reader.releaseLock();
  signal.addEventListener('abort', interrupt, { once: true });
  let bytes = 0;
  let text = '';
  try {
    try {
      signal.throwIfAborted();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return JSON.parse(text + decoder.decode());
        bytes += value.byteLength;
        if (bytes > limit) throw new PayloadTooLarge();
        text += decoder.decode(value, { stream: true });
      }
    } finally {
      signal.removeEventListener('abort', interrupt);
      reader.releaseLock();
    }
  } catch (error) {
    void body.cancel().catch(() => {});
    throw error;
  }
}

function requireToken(token: string): void {
  if (!/^[A-Za-z0-9._~+/-]+=*$/.test(token)) throw new Error('Invalid Geo service token configuration');
}

function hash(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function json(payload: unknown, status = 200): Response {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } });
}

function failure(error: string, status: number): Response {
  return json({ error }, status);
}

function isOperation(operation: string): operation is Operation {
  return [
    'query',
    'candidates',
    'evaluate',
    'readMany',
    'select',
    'invalidate',
    'observeProjection',
    'verifyProjection',
    'changes',
  ].includes(operation);
}

export function createGeoHttpHandler({
  port,
  token,
  ready,
}: {
  port: GeoPort;
  token: string;
  ready?: () => boolean | Promise<boolean>;
}): (request: Request) => Promise<Response> {
  requireToken(token);
  const expected = hash(token);
  return async (request) => {
    const authorization = request.headers.get('authorization');
    const supplied = authorization?.match(/^Bearer (\S+)$/i)?.[1] ?? '';
    if (!timingSafeEqual(expected, hash(supplied))) return failure('unauthorized', 401);

    const path = new URL(request.url).pathname;
    if (!path.startsWith(BASE_PATH)) return failure('not_found', 404);
    const operation = path.slice(BASE_PATH.length);
    if (operation === 'ready') {
      if (request.method !== 'GET') return failure('method_not_allowed', 405);
      try {
        return (await ready?.()) === false ? failure('unavailable', 503) : json({ status: 'ready' });
      } catch {
        return failure('unavailable', 503);
      }
    }

    if (!isOperation(operation)) return failure('not_found', 404);
    if (request.method !== 'POST') return failure('method_not_allowed', 405);
    const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
    if (mediaType !== 'application/json') return failure('unsupported_media_type', 415);

    let body: unknown;
    try {
      body = await readJson(request, MAX_REQUEST_BYTES, AbortSignal.timeout(REQUEST_BODY_TIMEOUT_MS));
    } catch (error) {
      return error instanceof PayloadTooLarge ? failure('payload_too_large', 413) : failure('invalid_input', 400);
    }
    if (!isObject(body) || !isObject(body.input)) return failure('invalid_input', 400);
    const { input, scope, marker } = body;

    try {
      switch (operation) {
        case 'query':
          if (!isObject(scope) || !Array.isArray(scope.subjectIds)) return failure('invalid_input', 400);
          return json(await port.query(input as Input<'query'>, scope as Parameters<GeoPort['query']>[1]));
        case 'candidates':
          if (marker !== undefined && !isObject(marker)) return failure('invalid_input', 400);
          return json(
            await port.candidates(input as Input<'candidates'>, marker as Parameters<GeoPort['candidates']>[1]),
          );
        case 'evaluate':
          return json(await port.evaluate(input as Input<'evaluate'>));
        case 'readMany':
          if (!Array.isArray(input.subjectIds)) return failure('invalid_input', 400);
          return json(await port.readMany(input as Input<'readMany'>));
        case 'select':
          return json(await port.select(input as Input<'select'>));
        case 'invalidate':
          return json(await port.invalidate(input as Input<'invalidate'>));
        case 'observeProjection':
          return json(await port.observeProjection());
        case 'verifyProjection':
          await port.verifyProjection(input as Input<'verifyProjection'>);
          return json({});
        case 'changes':
          return json(await port.changes(input as Input<'changes'>));
      }
    } catch (error) {
      if (error instanceof GeoInputError) return failure('invalid_input', 400);
      if (error instanceof GeoProjectionChangedError) return failure('projection_changed', 409);
      if (error instanceof GeoQueryUnavailableError) return failure('query_unavailable', 503);
      return failure('internal_error', 500);
    }
  };
}

export function createHttpGeoPort({
  baseUrl,
  token,
  fetch: fetchRequest = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  baseUrl: string | URL;
  token: string;
  fetch?: (request: Request) => Response | Promise<Response>;
  timeoutMs?: number;
}): GeoPort {
  requireToken(token);
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new Error('Invalid Geo service timeout configuration');
  }
  const url = URL.parse(baseUrl);
  if (
    !url ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  ) {
    throw new Error('Invalid Geo service origin configuration');
  }
  const prefix = new URL(BASE_PATH, url);

  async function call<Result>(operation: Operation, body: object): Promise<Result> {
    let response: Response;
    let payload: unknown;
    try {
      const signal = AbortSignal.timeout(timeoutMs);
      response = await fetchRequest(
        new Request(new URL(operation, prefix), {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal,
          redirect: 'error',
        }),
      );
      payload = await readJson(response, MAX_RESPONSE_BYTES, signal);
    } catch {
      throw new Error('Geo service request failed');
    }
    if (response.ok && isObject(payload)) return payload as Result;
    if (isObject(payload)) {
      if (response.status === 400 && payload.error === 'invalid_input') throw new GeoInputError('Invalid Geo input');
      if (response.status === 409 && payload.error === 'projection_changed') throw new GeoProjectionChangedError();
      if (response.status === 503 && payload.error === 'query_unavailable') throw new GeoQueryUnavailableError();
    }
    throw new Error('Geo service request failed');
  }

  return {
    query: (input, scope) => call('query', { input, scope }),
    candidates: (input, marker) => call('candidates', { input, marker }),
    evaluate: (input) => call('evaluate', { input }),
    readMany: (input) => call('readMany', { input }),
    select: (input) => call('select', { input }),
    invalidate: (input) => call('invalidate', { input }),
    observeProjection: () => call('observeProjection', { input: {} }),
    verifyProjection: async (marker) => {
      await call('verifyProjection', { input: marker });
    },
    changes: (input) => call('changes', { input }),
  };
}

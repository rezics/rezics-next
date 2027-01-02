import {
  INTERACTIVE_COVER_BYTES,
  interactiveBodyLimit,
  interactiveOperations,
  interactiveSchemas,
  type InteractiveCoverRequest,
  type InteractiveLaunch,
  type InteractiveOperation,
  type InteractiveRequest,
  type InteractiveResponse,
} from '@rezics/operations/interactive-post';
import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { problemCode } from '../kernel/problem-code';
import { browserObservation, browserSessionOwner, sessionCsrfToken } from '../reader/lifetime/index';
import { readBoundedBytes, readBoundedJson } from '../security/bounded-body';

type Options = { signal?: AbortSignal; idempotencyKey?: string };
let schemas: ReturnType<typeof interactiveSchemas> | undefined;

export class InteractiveError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly retryAfter?: string | null,
  ) {
    super(code);
    this.name = 'InteractiveError';
  }
}

async function post<T>(
  op: InteractiveOperation | 'launch' | 'cover',
  input: unknown,
  options: Options,
  read: (response: Response) => Promise<T>,
) {
  options.signal?.throwIfAborted();
  const owner = browserSessionOwner.getSnapshot();
  const token = sessionCsrfToken();
  if (!token || !owner.client || browserObservation(owner.client).getSnapshot().state !== 'signed-in')
    throw new InteractiveError(401, 'authentication_required');

  const headers = new Headers({ 'Content-Type': 'application/json', 'X-CSRF-Token': token });
  if (op !== 'launch' && op !== 'cover' && interactiveOperations[op] === 'write') {
    const key = options.idempotencyKey;
    if (!key?.trim() || !/^[\x20-\x7e]{1,255}$/.test(key)) throw new InteractiveError(400, 'invalid_idempotency_key');
    headers.set(IDEMPOTENCY_HEADER, JSON.stringify(key));
  }
  const controller = new AbortController();
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
  const unsubscribe = browserSessionOwner.subscribe(() => {
    if (browserSessionOwner.getSnapshot() !== owner) controller.abort();
  });
  try {
    const response = await fetch('/media/interactive/' + op, {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers,
      signal,
      body: JSON.stringify(input),
    });
    if (!response.ok) {
      const problem = await readBoundedJson(response, 32_768).catch(() => undefined);
      throw new InteractiveError(
        response.status,
        problemCode(problem) ?? 'unavailable',
        response.headers.get('retry-after'),
      );
    }
    const body = await read(response);
    if (browserSessionOwner.getSnapshot() !== owner) controller.abort();
    signal.throwIfAborted();
    return body;
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof InteractiveError) throw error;
    throw new InteractiveError(503, 'unavailable');
  } finally {
    unsubscribe();
  }
}

function responseLimit(op: InteractiveOperation) {
  if (op === 'inspect') return interactiveBodyLimit('submit');
  if (op === 'source') return interactiveBodyLimit('append');
  if (op === 'list') return 256 * 1024;
  return 32_768;
}

export async function callInteractive<K extends InteractiveOperation>(
  op: K,
  input: InteractiveRequest[K],
  options: Options = {},
): Promise<InteractiveResponse[K]> {
  if (!Object.hasOwn(interactiveOperations, op)) throw new InteractiveError(400, 'invalid_request');
  options.signal?.throwIfAborted();
  const owner = browserSessionOwner.getSnapshot();
  const { Value } = await import('typebox/value');
  if (browserSessionOwner.getSnapshot() !== owner) throw new DOMException('Session changed', 'AbortError');
  schemas ??= interactiveSchemas();
  if (!Value.Check(schemas.requests[op], input)) throw new InteractiveError(400, 'invalid_request');
  const body = await post(op, input, options, (response) => readBoundedJson(response, responseLimit(op)));
  if (!Value.Check(schemas.responses[op], body)) throw new InteractiveError(502, 'unavailable');
  return body as InteractiveResponse[K];
}

export function readInteractiveCover(input: InteractiveCoverRequest, signal: AbortSignal): Promise<Blob> {
  return post('cover', input, { signal }, async (response) => {
    if (response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'image/webp') {
      await response.body?.cancel();
      throw new InteractiveError(502, 'unavailable');
    }
    const bytes = await readBoundedBytes(response, INTERACTIVE_COVER_BYTES);
    const decoder = new TextDecoder();
    if (decoder.decode(bytes.subarray(0, 4)) !== 'RIFF' || decoder.decode(bytes.subarray(8, 12)) !== 'WEBP')
      throw new InteractiveError(502, 'unavailable');
    return new Blob([bytes], { type: 'image/webp' });
  });
}

/** The renderer receives the one-use proof only. Never put the response in query state. */
export async function launchInteractive(input: InteractiveLaunch, signal: AbortSignal) {
  const { isInteractiveAction } = await import('./transport/origin');
  const data = await post('launch', input, { signal }, (response) => readBoundedJson(response, 1024));
  if (
    !data ||
    typeof data !== 'object' ||
    !('ticket' in data) ||
    typeof data.ticket !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/.test(data.ticket) ||
    !('action' in data) ||
    typeof data.action !== 'string' ||
    !isInteractiveAction(data.action, window.location.origin)
  )
    throw new InteractiveError(502, 'unavailable');
  return { ticket: data.ticket, action: data.action };
}

import { IDEMPOTENCY_HEADER } from '@rezics/operations/protocol';
import { decodeKernelFailure, retryAfterSeconds, type KernelProblem } from './problem.ts';

export type VideoFetch = (url: string, init: RequestInit) => Promise<Response>;
export type VideoHost =
  | { origin: string; fetch: VideoFetch; token: (() => string | Promise<string>) | undefined; csrf?: never }
  | { origin: ''; fetch: VideoFetch; csrf: () => string | null; token?: never };

export class VideoClientError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly retryAfter?: number,
    readonly effectStatus?: KernelProblem['effect_status'],
  ) {
    super(code);
    this.name = 'VideoClientError';
  }
}

async function readBody(response: Response): Promise<unknown> {
  // Allow a full page of 12 submissions with plans and release histories. Count decoded bytes too.
  const limit = 4 * 1024 * 1024;
  const reader = response.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    if (Number(response.headers.get('content-length')) > limit) return null;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > limit) return null;
      text += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function reply<T>(response: Response, expectedUrl: string | undefined): Promise<T> {
  if (response.redirected || (expectedUrl && response.url && response.url !== expectedUrl)) {
    void response.body?.cancel().catch(() => {});
    throw new VideoClientError('unexpected_location', 409);
  }
  const body = await readBody(response);
  const { status, headers } = response;
  if (!response.ok) {
    const failure = decodeKernelFailure({ response, status, error: { status, value: body } });
    const effect = failure.kind === 'problem' ? failure.problem.effect_status : undefined;
    // Media host refusals can have a code without a Kernel command receipt.
    const code =
      body &&
      typeof body === 'object' &&
      'code' in body &&
      typeof body.code === 'string' &&
      /^[a-z_]{1,64}$/.test(body.code)
        ? body.code
        : 'unavailable';
    throw new VideoClientError(code, status, retryAfterSeconds(headers.get('retry-after')), effect);
  }
  if (
    status !== 200 ||
    headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/json' ||
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body)
  )
    throw new VideoClientError('invalid_response', 502);
  return body as T;
}

type Message =
  | { method: 'POST'; body: string; key: string | undefined }
  | { method: 'PUT'; body: ArrayBuffer; mediaType: string };

/** One call owns one session, including reservation readback and PUT recovery. */
export function videoSender(host: VideoHost, signal?: AbortSignal, upload = false) {
  signal?.throwIfAborted();
  const csrf = host.csrf?.();
  if (upload && host.csrf && !csrf) throw new VideoClientError('unauthorized', 401);
  const transport = host.fetch;
  const policy: RequestInit = host.csrf
    ? { credentials: 'same-origin', mode: 'same-origin', referrerPolicy: 'same-origin' }
    : { credentials: 'omit', referrerPolicy: 'no-referrer' };
  let bearer: string | undefined;
  function current() {
    signal?.throwIfAborted();
    if (host.csrf?.() !== csrf) throw new VideoClientError('session_changed', 401);
  }

  return async function send<T>(path: string, message: Message): Promise<T> {
    current();
    const url = host.origin + path;
    const headers = new Headers();
    if (message.method === 'POST') {
      headers.set('content-type', 'application/json');
      if (message.key !== undefined) {
        if (typeof message.key !== 'string' || !/^[\x20-\x7e]{1,255}$/.test(message.key))
          throw new VideoClientError('invalid_request', 400);
        headers.set(IDEMPOTENCY_HEADER, JSON.stringify(message.key));
      }
    } else headers.set('content-type', message.mediaType);
    if (csrf) headers.set('x-csrf-token', csrf);
    if (host.token) {
      try {
        bearer ??= await host.token();
      } catch {
        signal?.throwIfAborted();
        throw new VideoClientError('unauthorized', 401);
      }
      current();
      if (typeof bearer !== 'string' || !/^[\w.~+/-]+=*$/.test(bearer)) throw new VideoClientError('unauthorized', 401);
      headers.set('authorization', 'Bearer ' + bearer);
    }

    try {
      let response: Response;
      try {
        response = await transport(url, {
          ...policy,
          method: message.method,
          headers,
          body: message.body,
          ...(signal && { signal }),
          redirect: 'error',
          cache: 'no-store',
        });
      } catch {
        throw new VideoClientError('unavailable', 0);
      }
      return await reply<T>(response, host.origin ? url : undefined);
    } finally {
      current();
    }
  };
}

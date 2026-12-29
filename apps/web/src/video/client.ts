import type { VideoCallOptions, VideoClient, VideoPart, VideoRequest, VideoResponse } from '@rezics/definitions/video';
import { retryAfterSeconds } from '../kernel/retry-after.ts';
import { sessionCsrfToken } from '../reader/lifetime/index';

export class VideoClientError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    readonly retryAfter?: number,
  ) {
    super(code);
    this.name = 'VideoClientError';
  }
}

const changes = new Set<keyof VideoRequest>([
  'create',
  'edit',
  'start',
  'reserve',
  'seal',
  'cancel',
  'review',
  'publish',
  'withdraw',
  'appeal',
  'erase',
  'moderate',
  'restrict',
]);

async function send<T>(path: string, init: RequestInit, credential: string | undefined): Promise<T> {
  init.signal?.throwIfAborted();
  if ((sessionCsrfToken() ?? undefined) !== credential) throw new VideoClientError('session_changed', 401);
  const headers = new Headers(init.headers);
  if (credential) headers.set('X-CSRF-Token', credential);
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers,
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      referrerPolicy: 'same-origin',
    });
  } catch {
    init.signal?.throwIfAborted();
    throw new VideoClientError('unavailable', 0);
  }
  const body: unknown = await response.json().catch(() => null);
  init.signal?.throwIfAborted();
  if ((sessionCsrfToken() ?? undefined) !== credential) throw new VideoClientError('session_changed', 401);
  if (!response.ok) {
    const code =
      body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : 'unavailable';
    throw new VideoClientError(code, response.status, retryAfterSeconds(response.headers.get('Retry-After'), 86400));
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new VideoClientError('invalid_response', 502);
  return body as T;
}

function operation<K extends keyof VideoRequest>(name: K) {
  return (input: VideoRequest[K], options: VideoCallOptions = {}): Promise<VideoResponse[K]> => {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (changes.has(name))
      headers.set('Idempotency-Key', JSON.stringify(options.idempotencyKey ?? crypto.randomUUID()));
    return send(
      '/media/video/api/' + name,
      {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
        signal: options.signal,
      },
      sessionCsrfToken() ?? undefined,
    );
  };
}

function samePart(a: VideoPart, b: VideoPart) {
  return a.trackId === b.trackId && a.index === b.index && a.byteCount === b.byteCount && a.sha256 === b.sha256;
}

async function pause(ms: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve();
    }, ms);
    function stop() {
      clearTimeout(timer);
      reject(signal?.reason);
    }
    signal?.addEventListener('abort', stop, { once: true });
  });
}

/** A fresh reservation read reconciles a PUT whose confirmation response was lost. */
async function upload(id: string, part: VideoPart, bytes: ArrayBuffer, signal?: AbortSignal) {
  const credential = sessionCsrfToken() ?? undefined;
  if (!credential) throw new VideoClientError('unauthorized', 401);
  if (part.byteCount !== bytes.byteLength) throw new VideoClientError('invalid_part', 400);
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted();
    if (credential !== sessionCsrfToken()) throw new VideoClientError('session_changed', 401);
    try {
      const { slots } = await videoClient.reserve({ id, parts: [part] }, { signal });
      const slot = slots[0];
      const base = '/media/video/upload/' + id + '/t' + part.trackId + '-' + part.index + '.';
      if (
        !slot ||
        slots.length !== 1 ||
        !samePart(slot.part, part) ||
        !slot.url.startsWith(base) ||
        !/^(m4s|vtt|jpg|bin)$/.test(slot.url.slice(base.length))
      ) {
        throw new VideoClientError('invalid_slot', 409);
      }
      if (slot.confirmed) return;
      const result = await send<{ confirmed: boolean }>(
        slot.url,
        {
          method: 'PUT',
          headers: { 'Content-Type': slot.mediaType },
          body: bytes,
          signal,
        },
        credential,
      );
      if (result.confirmed !== true) throw new VideoClientError('invalid_response', 502);
      return;
    } catch (error) {
      if (
        attempt >= 3 ||
        !(error instanceof VideoClientError) ||
        ![0, 408, 429, 500, 502, 503, 504].includes(error.status) ||
        (error.retryAfter ?? 0) > (error.status === 429 ? 60 : 10)
      )
        throw error;
      // An authorized long encode can fill the one-minute part bucket. Backpressure the encoder while it refills.
      await pause(Math.max(250 * 2 ** attempt, 1000 * (error.retryAfter ?? 0)), signal);
    }
  }
}

export const videoClient: VideoClient = {
  capabilities: operation('capabilities'),
  list: operation('list'),
  read: operation('read'),
  create: operation('create'),
  edit: operation('edit'),
  start: operation('start'),
  reserve: operation('reserve'),
  inventory: operation('inventory'),
  seal: operation('seal'),
  cancel: operation('cancel'),
  review: operation('review'),
  preview: operation('preview'),
  master: operation('master'),
  publish: operation('publish'),
  withdraw: operation('withdraw'),
  appeal: operation('appeal'),
  appearances: operation('appearances'),
  summaries: operation('summaries'),
  resolve: operation('resolve'),
  begin: operation('begin'),
  erase: operation('erase'),
  moderate: operation('moderate'),
  policy: operation('policy'),
  restrict: operation('restrict'),
  upload,
};

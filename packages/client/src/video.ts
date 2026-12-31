import {
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  videoPartMediaType,
  videoPartName,
  type VideoCallOptions,
  type VideoClient,
  type VideoPart,
  type VideoRequest,
  type VideoResponse,
  type VideoTrack,
} from '@rezics/definitions/video';
import { VideoClientError, videoSender, type VideoFetch, type VideoHost } from './video-transport.ts';

export { VideoClientError };
export type { VideoClient, VideoCallOptions, VideoRequest, VideoResponse, VideoFetch };

export type VideoClientOptions = { origin: string } & (
  | { token: () => string | Promise<string>; fetch?: VideoFetch; authorizedFetch?: never }
  | { authorizedFetch: VideoFetch; token?: never; fetch?: never }
);

/** Bind the Web media host and one account outside all operation inputs. */
export function createVideoClient(options: VideoClientOptions): VideoClient {
  const { origin, token, authorizedFetch, fetch: transport } = options;
  const url = URL.parse(origin);
  if (url?.protocol !== 'https:' || (origin !== url.origin && origin !== url.origin + '/'))
    throw new TypeError('Expected an HTTPS Web origin');
  if (authorizedFetch !== undefined) {
    if (token !== undefined || transport !== undefined || typeof authorizedFetch !== 'function')
      throw new TypeError('Use one authorization provider');
    return client({ origin: url.origin, fetch: authorizedFetch, token: undefined });
  }
  if (typeof token !== 'function') throw new TypeError('Expected an access token provider');
  return client({ origin: url.origin, fetch: transport ?? globalThis.fetch, token });
}

/** Web owns the session throughout the visit. Relative requests never take a host or bearer. */
export function createBrowserVideoClient(
  sessionCsrfToken: () => string | null,
  transport: VideoFetch = (path, init) => fetch(path, init),
): VideoClient {
  return client({ origin: '', fetch: transport, csrf: sessionCsrfToken });
}

type Send = ReturnType<typeof videoSender>;
function post<K extends keyof VideoRequest>(send: Send, name: K, input: VideoRequest[K], key?: string) {
  const body = JSON.stringify(input);
  if (body.length > 128 * 1024 || new TextEncoder().encode(body).byteLength > 128 * 1024)
    throw new VideoClientError('content_too_large', 413);
  return send<VideoResponse[K]>('/media/video/api/' + name, { method: 'POST', body, key });
}

function client(host: VideoHost): VideoClient {
  function operation<K extends keyof VideoRequest>(name: K, mode: 'read' | 'write') {
    return async (input: VideoRequest[K], options: VideoCallOptions = {}) => {
      const send = videoSender(host, options.signal);
      const key = mode === 'write' ? (options.idempotencyKey ?? crypto.randomUUID()) : undefined;
      return post(send, name, input, key);
    };
  }
  return {
    capabilities: operation('capabilities', 'read'),
    eligibility: operation('eligibility', 'read'),
    list: operation('list', 'read'),
    read: operation('read', 'read'),
    create: operation('create', 'write'),
    edit: operation('edit', 'write'),
    start: operation('start', 'write'),
    reserve: operation('reserve', 'write'),
    inventory: operation('inventory', 'read'),
    seal: operation('seal', 'write'),
    cancel: operation('cancel', 'write'),
    review: operation('review', 'write'),
    preview: operation('preview', 'read'),
    master: operation('master', 'read'),
    publish: operation('publish', 'write'),
    withdraw: operation('withdraw', 'write'),
    appeal: operation('appeal', 'write'),
    trash: operation('trash', 'write'),
    retire: operation('retire', 'write'),
    moderate: operation('moderate', 'write'),
    policy: operation('policy', 'read'),
    restrict: operation('restrict', 'write'),
    appearances: operation('appearances', 'read'),
    summaries: operation('summaries', 'read'),
    resolve: operation('resolve', 'read'),
    begin: operation('begin', 'read'),
    async upload(id, part, bytes, signal) {
      const send = videoSender(host, signal, true);
      await uploadPart(send, id, part, bytes, signal);
    },
  };
}

const revisionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Muxed segments use video media types and preview frames use the poster type.
const initKinds: VideoTrack['kind'][] = ['video', 'audio'];
const partKinds: VideoTrack['kind'][] = [...initKinds, 'poster', 'subtitle', 'master'];

function checkedSlot(id: string, part: VideoPart, { slots }: VideoResponse['reserve']) {
  const slot = Array.isArray(slots) && slots.length === 1 ? slots[0] : undefined;
  const { trackId, index, byteCount, sha256 } = part;
  const kinds = index === 0 ? initKinds : partKinds;
  if (
    !slot?.part ||
    slot.part.trackId !== trackId ||
    slot.part.index !== index ||
    slot.part.byteCount !== byteCount ||
    slot.part.sha256 !== sha256 ||
    typeof slot.confirmed !== 'boolean' ||
    !kinds.some(
      (kind) =>
        slot.url === '/media/video/upload/' + id + '/' + videoPartName({ kind, trackId, index }) &&
        slot.mediaType === videoPartMediaType({ kind, index }),
    )
  )
    throw new VideoClientError('invalid_slot', 409);
  return slot;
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

async function uploadPart(send: Send, id: string, input: VideoPart, bytes: ArrayBuffer, signal?: AbortSignal) {
  const { trackId, index, byteCount, sha256 } = input;
  if (
    typeof id !== 'string' ||
    !revisionId.test(id) ||
    !Number.isInteger(trackId) ||
    trackId < 1 ||
    trackId > VIDEO_MAX_TRACKS ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > VIDEO_MAX_PARTS ||
    byteCount !== bytes.byteLength ||
    !byteCount ||
    byteCount > VIDEO_MAX_PART_BYTES ||
    typeof sha256 !== 'string' ||
    !/^[0-9a-f]{64}$/.test(sha256)
  )
    throw new VideoClientError('invalid_part', 400);
  const part = { trackId, index, byteCount, sha256 };
  const key = crypto.randomUUID();
  for (let attempt = 0; ; attempt++) {
    try {
      // Replaying this reservation reads current confirmation, even if the last PUT reply was lost.
      const slot = checkedSlot(id, part, await post(send, 'reserve', { id, parts: [part] }, key));
      if (slot.confirmed) return;
      const result = await send<{ confirmed: boolean }>(slot.url, {
        method: 'PUT',
        body: bytes,
        mediaType: slot.mediaType,
      });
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
      // A long encode can fill the one-minute part bucket. Hold the producer while it refills.
      await pause(Math.max(250 * 2 ** attempt, 1000 * (error.retryAfter ?? 0)), signal);
    }
  }
}

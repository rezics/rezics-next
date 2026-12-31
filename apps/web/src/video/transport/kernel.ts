import {
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  VIDEO_TERRITORY_HINT,
  videoPartMediaType,
  type VideoOperationRequest,
  type VideoOperationResponse,
  type VideoRequest,
} from '@rezics/definitions/video';
import { directKernelFetch } from '../../kernel/direct-fetch.ts';
import { dependencyUnavailable, MediaProblem, notFound, problem } from '../../media/kernel.ts';
import { readBoundedJson } from '../../security/bounded-body.ts';
import { viewerCredential } from '../../session/request.ts';

const access = {
  capabilities: 'read',
  eligibility: 'read',
  list: 'read',
  read: 'read',
  create: 'write',
  edit: 'write',
  start: 'write',
  reserve: 'write',
  inventory: 'read',
  seal: 'write',
  cancel: 'write',
  review: 'write',
  preview: 'read',
  master: 'read',
  publish: 'write',
  withdraw: 'write',
  appeal: 'write',
  trash: 'write',
  retire: 'write',
  moderate: 'write',
  policy: 'read',
  restrict: 'write',
  appearances: 'read',
  summaries: 'read',
  resolve: 'read',
  begin: 'read',
} satisfies Record<keyof VideoRequest, 'read' | 'write'>;

const invalid = (status = 400) => problem(status, 'invalid_request', 'Invalid Request');
export const revision = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const validEtag = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-][\w.-]{0,127}$/.test(value);
export type Slot = VideoOperationResponse['upload-admission'];
export type Playback = VideoOperationResponse['playback-admission'];

export function resourceTypes(name: string) {
  if (name === 'master.m3u8') return ['application/vnd.apple.mpegurl'];
  const match = /^t([1-9]\d?)(?:\.m3u8|-(0|[1-9]\d{0,4})\.(m4s|jpg|vtt|bin))$/.exec(name);
  if (!match || Number(match[1]) > VIDEO_MAX_TRACKS) throw notFound();
  if (match[2] === undefined) return ['application/vnd.apple.mpegurl'];
  const index = Number(match[2]);
  if (index > VIDEO_MAX_PARTS || (index === 0 && match[3] !== 'm4s')) throw notFound();
  if (match[3] === 'm4s')
    return [videoPartMediaType({ kind: 'audio', index }), videoPartMediaType({ kind: 'video', index })];
  const kind = match[3] === 'bin' ? 'master' : match[3] === 'jpg' ? 'poster' : 'subtitle';
  return [videoPartMediaType({ kind, index })];
}

export function checkAdmission(value: Slot, name: string, packageRevisionId?: string) {
  const id = typeof value?.key === 'string' ? value.key.split('/')[1] : undefined;
  if (
    !id ||
    !revision.test(id) ||
    (packageRevisionId !== undefined && id !== packageRevisionId) ||
    value.key !== 'v/' + id + '/' + name ||
    !Number.isSafeInteger(value.byteCount) ||
    value.byteCount < 1 ||
    value.byteCount > VIDEO_MAX_PART_BYTES ||
    typeof value.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.sha256) ||
    !resourceTypes(name).includes(value.mediaType)
  )
    throw dependencyUnavailable();
}

// Selection, Studio readback of a ready package, and resource delivery.
const offersMedia = new Set<keyof VideoOperationRequest>([
  'resolve',
  'summaries',
  'begin',
  'preview',
  'master',
  'playback-admission',
  'list',
  'read',
  'review',
  'appeal',
  'publish',
  'withdraw',
  'moderate',
]);

// Use only the country attached by the host. Never forward a viewer-supplied
// country header, even when requesting a list without any playable resources.
export function videoCountry(request: Request) {
  const country = (request as Request & { cf?: { country?: string } }).cf?.country;
  return country && country !== 'XX' && /^[A-Z]{2}$/.test(country) ? country : undefined;
}

async function post(request: Request, origin: string, route: keyof VideoOperationRequest, body: unknown, key?: string) {
  request.signal.throwIfAborted();
  const credential = viewerCredential(request);
  const headers = new Headers({ 'content-type': 'application/json' });
  if (credential !== null) headers.set('authorization', credential);
  const country = videoCountry(request);
  if (country && offersMedia.has(route)) headers.set(VIDEO_TERRITORY_HINT, country);
  if (key !== undefined) headers.set('idempotency-key', key);
  const response = await directKernelFetch(fetch)(new URL('/v1/videos/' + route, origin), {
    method: 'POST',
    body: JSON.stringify(body),
    headers,
    signal: request.signal,
  });
  const type = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/json' && (response.ok || type !== 'application/problem+json')) {
    await response.body?.cancel();
    throw dependencyUnavailable();
  }
  return response;
}

/** Only public operations pass through this route. Admission and confirmation stay inside the Worker. */
export async function videoApi(request: Request, origin: string, operation: string) {
  if (!Object.hasOwn(access, operation)) throw notFound();
  const route = operation as keyof VideoRequest;
  if (
    request.headers.has('content-encoding') ||
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    throw invalid(415);
  const key = request.headers.get('idempotency-key');
  if (access[route] === 'write' && !key) throw invalid();
  if (key !== null && !/^"(?:[\x20-\x21\x23-\x5b\x5d-\x7e]|\\["\\]){1,255}"$/.test(key)) throw invalid();
  let body: unknown;
  try {
    body = await readBoundedJson(request, 128 * 1024);
  } catch (error) {
    throw invalid(error instanceof RangeError ? 413 : 400);
  }
  if (body === null || typeof body !== 'object' || Array.isArray(body)) throw invalid();
  const response = await post(request, origin, route, body, key ?? undefined);
  const headers = new Headers({
    'cache-control': 'private, no-store',
    'content-type': response.ok ? 'application/json' : 'application/problem+json',
    'x-content-type-options': 'nosniff',
  });
  const retry = response.headers.get('retry-after');
  if (retry) headers.set('retry-after', retry);
  return new Response(response.body, { status: response.status, headers });
}

export async function videoDecision<K extends 'upload-admission' | 'playback-admission' | 'confirm'>(
  request: Request,
  origin: string,
  route: K,
  input: VideoOperationRequest[K],
  key?: string,
): Promise<VideoOperationResponse[K]> {
  const response = await post(request, origin, route, input, key);
  const body = await readBoundedJson(response, 16 * 1024);
  if (!response.ok) {
    if (route === 'playback-admission' && response.status !== 429) {
      if (response.status >= 500) throw dependencyUnavailable();
      throw notFound();
    }
    const { code, title } = (body ?? {}) as { code?: unknown; title?: unknown };
    if (typeof code !== 'string' || typeof title !== 'string') throw dependencyUnavailable();
    const retry = response.headers.get('retry-after');
    throw new MediaProblem(problem(response.status, code, title).problem, retry ? { 'retry-after': retry } : undefined);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw dependencyUnavailable();
  const fields = route === 'confirm' ? ['confirmed'] : ['key', 'byteCount', 'sha256', 'mediaType'];
  if (route === 'playback-admission') fields.push('etag', 'territories');
  if (Object.keys(body).length !== fields.length || !fields.every((field) => Object.hasOwn(body, field)))
    throw dependencyUnavailable();
  return body as VideoOperationResponse[K];
}

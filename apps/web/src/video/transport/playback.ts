import { byteRange, matchesIfMatch, matchesIfNoneMatch, matchesIfRange } from '../../media/conditions.ts';
import { notFound } from '../../media/kernel.ts';
import { checkAdmission, validEtag, videoDecision, type Playback } from './kernel.ts';
import { byteSpan, type ByteRange, type VideoStore } from './storage.ts';

export type VideoCache = {
  open(): Promise<Pick<Cache, 'match' | 'put'>>;
  retain(write: Promise<void>): void;
};

function allowedTerritory(request: Request, { territories }: Playback) {
  if (
    !Array.isArray(territories) ||
    territories.length > 249 ||
    !territories.every((value) => typeof value === 'string' && /^[A-Z]{2}$/.test(value))
  )
    return false;
  if (!territories.length) return true;
  // Headers from the viewer never establish a country.
  const country = (request as Request & { cf?: { country?: string } }).cf?.country;
  return Boolean(country && country !== 'XX' && territories.includes(country));
}

async function bytes(
  request: Request,
  store: VideoStore,
  decision: Playback,
  range: ByteRange | undefined,
  cache?: VideoCache,
) {
  const { byteCount, key, sha256, etag } = decision;
  // Bound the lag of a slower tee reader. Masters never enter the playback cache.
  if (!cache || key.endsWith('.bin') || byteCount > 4 * 1024 * 1024) return store.get(decision, range);
  const bucket = await cache.open().catch(() => undefined);
  if (!bucket) return store.get(decision, range);
  const url = new URL('/_video/' + key + '/' + etag + '/' + sha256, request.url);
  const cacheKey = new Request(url, { headers: range ? { range: 'bytes=' + byteSpan(range) } : {} });
  const hit = await bucket.match(cacheKey).catch(() => undefined);
  const validator = '"' + sha256 + '"';
  if (hit) {
    if (
      hit.body &&
      hit.status === (range ? 206 : 200) &&
      hit.headers.get('etag') === validator &&
      hit.headers.get('content-length') === String(range?.length ?? byteCount) &&
      hit.headers.get('content-range') === (range ? 'bytes ' + byteSpan(range) + '/' + byteCount : null) &&
      !hit.headers.has('content-encoding')
    )
      return hit.body;
    await hit.body?.cancel().catch(() => {});
  }
  const body = await store.get(decision, range);
  if (range) return body;
  const [out, copy] = body.tee();
  const stored = new Response(copy, {
    headers: {
      'cache-control': 'max-age=300',
      'content-length': String(byteCount),
      'content-type': 'application/octet-stream',
      etag: validator,
    },
  });
  cache.retain(bucket.put(cacheKey, stored).catch(() => copy.cancel().catch(() => {})));
  return out;
}

export async function playVideo(
  request: Request,
  origin: string,
  store: VideoStore,
  handle: string,
  name: string,
  cache?: VideoCache,
) {
  // Resolve the exact handle, resource and current viewer before looking up bytes or even comparing validators.
  const decision = await videoDecision(request, origin, 'playback-admission', { handle, name });
  checkAdmission(decision, name);
  if (!validEtag(decision.etag) || !allowedTerritory(request, decision)) throw notFound();
  request.signal.throwIfAborted();
  const etag = '"' + decision.sha256 + '"';
  const headers = new Headers({
    etag,
    'cache-control': 'private, no-store, no-transform',
    'cross-origin-resource-policy': 'same-origin',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
    'content-security-policy': "default-src 'none'; sandbox",
    'accept-ranges': 'bytes',
  });
  const match = request.headers.get('if-match');
  if (match !== null && !matchesIfMatch(match, etag)) return new Response(null, { status: 412, headers });
  if (matchesIfNoneMatch(request.headers.get('if-none-match'), etag))
    return new Response(null, { status: 304, headers });
  const { byteCount } = decision;
  const ifRange = request.headers.get('if-range');
  const range =
    request.method === 'GET' && (ifRange === null || matchesIfRange(ifRange, etag))
      ? byteRange(request.headers.get('range'), byteCount)
      : undefined;
  if (range === 'unsatisfiable') {
    headers.set('content-range', 'bytes */' + byteCount);
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-type', decision.mediaType);
  headers.set('content-length', String(range?.length ?? byteCount));
  headers.set('content-disposition', (name.endsWith('.bin') ? 'attachment' : 'inline') + '; filename="' + name + '"');
  if (range) headers.set('content-range', 'bytes ' + byteSpan(range) + '/' + byteCount);
  if (request.method === 'HEAD') {
    const object = await store.head(decision.key);
    if (
      !object ||
      object.byteCount !== byteCount ||
      object.etag !== decision.etag ||
      (object.sha256 !== undefined && object.sha256 !== decision.sha256)
    )
      throw notFound();
    return new Response(null, { headers });
  }
  const body = await bytes(request, store, decision, range, cache);
  return new Response(body, { status: range ? 206 : 200, headers });
}

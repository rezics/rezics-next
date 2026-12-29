import { VIDEO_MAX_PART_BYTES } from '@rezics/definitions/video';
import { resourceTypes, revision, validEtag } from './kernel.ts';
import { byteSpan } from './storage.ts';

export function nativeVideoPrefix(value: string) {
  const [, id = ''] = value.split('/');
  return revision.test(id) && value === 'v/' + id + '/';
}

const failure = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

/** The token-guarded native S3 fixture uses the Worker bucket. It has no production route. */
export async function nativeVideoStorage(request: Request, media: R2Bucket, key: string) {
  const [, id, name] = key.split('/');
  if (!id || !revision.test(id) || !name || 'v/' + id + '/' + name !== key) return failure(404);
  try {
    resourceTypes(name);
  } catch {
    return failure(404);
  }
  try {
    if (request.method === 'DELETE') {
      await media.delete(key);
      return new Response(null, { status: 204 });
    }
    if (request.method === 'PUT') {
      const sha256 = request.headers.get('x-amz-content-sha256') ?? '';
      const length = Number(request.headers.get('content-length'));
      if (
        !request.body ||
        !name.endsWith('.m3u8') ||
        !Number.isInteger(length) ||
        length < 1 ||
        length > VIDEO_MAX_PART_BYTES ||
        request.headers.get('if-none-match') !== '*' ||
        request.headers.get('x-amz-meta-sha256') !== sha256 ||
        !/^[0-9a-f]{64}$/.test(sha256)
      )
        return failure(400);
      const object = await media.put(key, request.body, {
        onlyIf: new Headers({ 'if-none-match': '*' }),
        sha256,
        customMetadata: { sha256 },
        httpMetadata: { contentType: 'application/vnd.apple.mpegurl' },
      });
      if (!object) return failure(412);
      return new Response(null, { headers: { etag: object.httpEtag, 'cache-control': 'no-store' } });
    }
    if (request.method === 'HEAD') {
      const object = await media.head(key);
      if (!object) return failure(404);
      const headers = new Headers({
        'content-length': String(object.size),
        etag: object.httpEtag,
        'cache-control': 'no-store',
      });
      if (object.customMetadata?.sha256) headers.set('x-amz-meta-sha256', object.customMetadata.sha256);
      return new Response(null, { headers });
    }
    if (request.method !== 'GET') return failure(405);
    const span = /^bytes=(\d+)-(\d+)$/.exec(request.headers.get('range') ?? '');
    const etag = /^"([^"]+)"$/.exec(request.headers.get('if-match') ?? '')?.[1];
    if (!span || !validEtag(etag)) return failure(400);
    const offset = Number(span[1]);
    const end = Number(span[2]);
    if (end < offset || end >= VIDEO_MAX_PART_BYTES) return failure(416);
    const range = { offset, length: end - offset + 1 };
    const object = await media.get(key, { range, onlyIf: { etagMatches: etag } });
    if (!object) return failure(404);
    if (!('body' in object)) return failure(412);
    if (end >= object.size) {
      await object.body.cancel();
      return failure(416);
    }
    return new Response(object.body, {
      status: 206,
      headers: {
        'content-length': String(range.length),
        'content-range': 'bytes ' + byteSpan(range) + '/' + object.size,
        'cache-control': 'no-store',
        etag: object.httpEtag,
      },
    });
  } catch {
    return failure(503);
  }
}

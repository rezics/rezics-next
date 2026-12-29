import { LocalVideoStorage } from './local.ts';
import { parseVideoKey, validLength, VideoObjectConflict } from './port.ts';

let store: LocalVideoStorage | undefined;
const failure = (status: number) => new Response(null, { status, headers: { 'cache-control': 'no-store' } });

/** Only the loopback handler can enter here, after checking the development transport token. */
export async function localVideoRequest(request: Request, key: string): Promise<Response> {
  try {
    parseVideoKey(key);
  } catch {
    return failure(404);
  }
  try {
    store ??= new LocalVideoStorage();
    const headers = new Headers({ 'cache-control': 'no-store' });
    if (request.method === 'PUT') {
      const length = Number(request.headers.get('content-length'));
      const sha256 = request.headers.get('x-amz-content-sha256') ?? '';
      if (
        !request.body ||
        key.endsWith('.m3u8') ||
        request.headers.get('if-none-match') !== '*' ||
        !validLength(length) ||
        !/^[a-f0-9]{64}$/.test(sha256)
      )
        return failure(400);
      const created = await store.create(key, request.body, length, sha256);
      if (!created) return failure(412);
      headers.set('etag', '"' + created.etag + '"');
      return new Response(null, { status: 201, headers });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') return failure(405);
    const object = await store.head(key);
    if (!object) return failure(404);
    const { byteCount, etag, sha256 } = object;
    const condition = request.headers.get('if-match');
    if (condition !== null && condition !== '"' + etag + '"') return failure(412);
    headers.set('etag', '"' + etag + '"');
    headers.set('x-amz-meta-sha256', sha256);
    headers.set('content-length', String(byteCount));
    if (request.method === 'HEAD') return new Response(null, { headers });
    const range = request.headers.get('range');
    let offset = 0;
    let length = byteCount;
    if (range !== null) {
      const span = /^bytes=(\d+)-(\d+)$/.exec(range);
      if (!span) return failure(416);
      offset = Number(span[1]);
      const end = Number(span[2]);
      if (end < offset || end >= byteCount) return failure(416);
      length = end - offset + 1;
      headers.set('content-range', 'bytes ' + offset + '-' + end + '/' + byteCount);
      headers.set('content-length', String(length));
    }
    const body = await store.stream(key, { offset, length, etag });
    return new Response(body, { status: range === null ? 200 : 206, headers });
  } catch (error) {
    return failure(error instanceof VideoObjectConflict ? 400 : 503);
  }
}

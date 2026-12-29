import { VIDEO_MAX_PART_BYTES } from '@rezics/definitions/video';
import { dependencyUnavailable, problem } from '../../media/kernel.ts';
import type { LocalMediaBindings } from '../../media/storage.ts';
import { validEtag, type Slot } from './kernel.ts';

export type ByteRange = { offset: number; length: number };
type Stored = { byteCount: number; etag: string; sha256?: string | undefined };
type Version = Pick<Slot, 'key' | 'byteCount'> & { etag: string };

export type VideoStore = {
  head(key: string): Promise<Stored | null>;
  create(slot: Slot, stream: ReadableStream<Uint8Array>): Promise<Stored | null>;
  get(version: Version, range?: ByteRange): Promise<ReadableStream<Uint8Array>>;
};

export type VideoEnv = Partial<
  LocalMediaBindings & { MEDIA: Pick<R2Bucket, 'head' | 'put' | 'get'>; KERNEL_ORIGIN: string }
>;

export function byteSpan(range: ByteRange) {
  return range.offset + '-' + (range.offset + range.length - 1);
}

export function hex(digest: ArrayBuffer) {
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

function stored(object: R2Object): Stored {
  const digest = object.checksums?.sha256;
  return { byteCount: object.size, etag: object.etag, sha256: digest ? hex(digest) : undefined };
}

function r2Store(bucket: NonNullable<VideoEnv['MEDIA']>): VideoStore {
  return {
    async head(key) {
      const object = await bucket.head(key);
      return object ? stored(object) : null;
    },
    async create(slot, stream) {
      const object = await bucket.put(slot.key, stream, {
        onlyIf: new Headers({ 'if-none-match': '*' }),
        sha256: slot.sha256,
        // S3 HEAD exposes custom metadata. The binding checks the same digest before committing it.
        customMetadata: { sha256: slot.sha256 },
        httpMetadata: { contentType: slot.mediaType },
      });
      return object ? stored(object) : null;
    },
    async get({ key, etag, byteCount }, range) {
      const object = await bucket.get(key, { onlyIf: { etagMatches: etag }, ...(range ? { range } : {}) });
      if (!object || !('body' in object)) throw dependencyUnavailable();
      const actual = object.range;
      if (
        object.etag !== etag ||
        object.size !== byteCount ||
        (!range &&
          actual !== undefined &&
          (!('offset' in actual) || actual.offset !== 0 || actual.length !== byteCount)) ||
        (range &&
          (!actual || !('offset' in actual) || actual.offset !== range.offset || actual.length !== range.length))
      ) {
        await object.body.cancel();
        throw dependencyUnavailable();
      }
      return object.body;
    },
  };
}

function localStore(bindings: LocalMediaBindings): VideoStore {
  const endpoint = new URL(bindings.LOCAL_MEDIA_ORIGIN);
  if (endpoint.protocol !== 'http:' || endpoint.hostname !== '127.0.0.1') throw dependencyUnavailable(503);
  const send = async (key: string, method: string, options: RequestInit = {}) => {
    const headers = new Headers(options.headers);
    headers.set('x-local-media-key', bindings.LOCAL_MEDIA_TOKEN);
    const response = await fetch(endpoint.origin + '/_local/media/' + key, {
      ...options,
      method,
      headers,
      redirect: 'manual',
    });
    if (!response.ok) {
      await response.body?.cancel();
      if (method === 'HEAD' && response.status === 404) return null;
      if (method === 'PUT' && response.status === 412) return null;
      if (method === 'PUT' && response.status === 400) throw problem(400, 'invalid_request', 'Invalid Request');
      throw dependencyUnavailable();
    }
    return response;
  };
  const tag = (response: Response) => {
    const value = /^"([^"]+)"$/.exec(response.headers.get('etag') ?? '')?.[1];
    if (!validEtag(value)) throw dependencyUnavailable();
    return value;
  };
  return {
    async head(key) {
      const response = await send(key, 'HEAD');
      if (!response) return null;
      const byteCount = Number(response.headers.get('content-length'));
      if (
        response.status !== 200 ||
        !Number.isSafeInteger(byteCount) ||
        byteCount < 1 ||
        byteCount > VIDEO_MAX_PART_BYTES
      )
        throw dependencyUnavailable();
      return { byteCount, etag: tag(response), sha256: response.headers.get('x-amz-meta-sha256') ?? undefined };
    },
    async create(slot, stream) {
      const response = await send(slot.key, 'PUT', {
        body: stream,
        headers: {
          'content-type': slot.mediaType,
          'if-none-match': '*',
          'x-amz-content-sha256': slot.sha256,
        },
      });
      if (!response) return null;
      await response.body?.cancel();
      if (response.status !== 201) throw dependencyUnavailable();
      return { byteCount: slot.byteCount, etag: tag(response), sha256: slot.sha256 };
    },
    async get({ key, byteCount, etag }, range) {
      const response = await send(key, 'GET', {
        headers: { 'if-match': '"' + etag + '"', ...(range ? { range: 'bytes=' + byteSpan(range) } : {}) },
      });
      if (
        !response?.body ||
        response.status !== (range ? 206 : 200) ||
        response.headers.get('etag') !== '"' + etag + '"' ||
        response.headers.get('content-length') !== String(range?.length ?? byteCount) ||
        response.headers.get('content-range') !== (range ? 'bytes ' + byteSpan(range) + '/' + byteCount : null)
      ) {
        await response?.body?.cancel();
        throw dependencyUnavailable();
      }
      return response.body;
    },
  };
}

export function videoStore(env: VideoEnv): VideoStore {
  const { LOCAL_MEDIA_ORIGIN, LOCAL_MEDIA_TOKEN } = env;
  if (LOCAL_MEDIA_ORIGIN || LOCAL_MEDIA_TOKEN) {
    if (!LOCAL_MEDIA_ORIGIN || !LOCAL_MEDIA_TOKEN) throw dependencyUnavailable(503);
    return localStore({ LOCAL_MEDIA_ORIGIN, LOCAL_MEDIA_TOKEN });
  }
  if (!env.MEDIA) throw dependencyUnavailable(503);
  return r2Store(env.MEDIA);
}

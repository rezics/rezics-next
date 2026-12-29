import { MediaStorageError, R2Transport, type R2StorageOptions } from '../../r2-transport.ts';
import {
  checkedPage,
  checkedRead,
  manifest,
  parseVideoKey,
  reconcilePlaylist,
  validLength,
  VideoObjectConflict,
  type VideoObject,
  type VideoPage,
  type VideoRead,
  type VideoStorage,
} from './port.ts';

function metadata(key: string, size: unknown, validator: unknown, sha256: string | null): VideoObject {
  const etag = typeof validator === 'string' && /^"([\w.-]{1,128})"$/.exec(validator)?.[1];
  if (
    typeof size !== 'string' ||
    !/^[1-9]\d*$/.test(size) ||
    !validLength(Number(size)) ||
    !etag ||
    (sha256 !== null && !/^[a-f0-9]{64}$/.test(sha256))
  )
    throw new MediaStorageError();
  return { key, byteCount: Number(size), etag, sha256 };
}

export class S3VideoStorage implements VideoStorage {
  readonly #transport: R2Transport;

  constructor(options: R2StorageOptions) {
    this.#transport = new R2Transport(options);
  }

  async head(key: string) {
    parseVideoKey(key);
    return this.#transport.request(key, { method: 'HEAD' }, async ({ headers, status }) => {
      if (status === 404) return null;
      if (status !== 200 || headers.has('content-range')) throw new MediaStorageError();
      return metadata(key, headers.get('content-length'), headers.get('etag'), headers.get('x-amz-meta-sha256'));
    });
  }

  async read(key: string, options: VideoRead) {
    checkedRead(key, options);
    const { etag, offset, length } = options;
    const span = String(offset) + '-' + (offset + length - 1);
    const headers = { 'if-match': '"' + etag + '"', range: 'bytes=' + span, 'accept-encoding': 'identity' };
    const data = await this.#transport.request(key, { method: 'GET', headers }, async (response, signal) => {
      if ([404, 412, 416].includes(response.status)) return null;
      const range = response.headers.get('content-range');
      const total = Number(range?.split('/')[1]);
      if (
        response.status !== 206 ||
        response.headers.get('etag') !== headers['if-match'] ||
        range !== 'bytes ' + span + '/' + total ||
        !validLength(total) ||
        offset + length > total ||
        response.headers.get('content-length') !== String(length)
      )
        throw new MediaStorageError();
      return this.#transport.readBody(response, length, signal);
    });
    if (!data) throw new VideoObjectConflict();
    return data;
  }

  async put(key: string, bytes: Uint8Array, { mediaType }: { mediaType: string }) {
    const { body, sha256 } = manifest(key, bytes, mediaType);
    const length = String(body.byteLength);
    const headers = {
      'content-length': length,
      'content-type': mediaType,
      'if-none-match': '*',
      'x-amz-content-sha256': sha256,
      'x-amz-meta-sha256': sha256,
    };
    const result = await this.#transport.request(key, { method: 'PUT', headers, body }, async (response) => {
      if (response.status === 412) return null;
      if (response.status !== 200) throw new MediaStorageError();
      return metadata(key, length, response.headers.get('etag'), sha256);
    });
    return result ?? reconcilePlaylist(this, key, body.byteLength, sha256);
  }

  async list(prefix: string, cursor: string | null = null, limit = 64): Promise<VideoPage> {
    const { continuation } = checkedPage(prefix, cursor, limit);
    const { contents, next } = await this.#transport.list(prefix, limit, continuation);
    const keys = new Set<string>();
    const objects = contents.map(({ Key, Size, ETag }) => {
      try {
        if (typeof Key !== 'string') throw new MediaStorageError();
        const key = decodeURIComponent(Key);
        parseVideoKey(key);
        if (!key.startsWith(prefix) || keys.has(key)) throw new MediaStorageError();
        keys.add(key);
        return metadata(key, Size, ETag, null);
      } catch {
        throw new MediaStorageError();
      }
    });
    return { objects, cursor: next === undefined ? null : prefix + next };
  }

  async purge(prefix: string, cursor: string | null = null, limit = 64) {
    // Validate the entire selected page before deleting. A partial failure leaves the previous cursor replayable.
    const page = await this.list(prefix, cursor, limit);
    for (const { key } of page.objects) {
      await this.#transport.request(key, { method: 'DELETE' }, async ({ status }) => {
        if (status !== 204 && status !== 200) throw new MediaStorageError();
      });
    }
    return { deleted: page.objects.length, cursor: page.cursor };
  }
}

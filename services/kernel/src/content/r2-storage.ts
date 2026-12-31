import { createHash } from 'node:crypto';
import { routeOf } from '../route/route.ts';
import type { MediaStorage } from './media-storage.ts';
import {
  ERROR_BYTES,
  MediaStorageError,
  parseXml,
  record,
  R2Transport,
  type R2StorageOptions,
} from './r2-transport.ts';

export { MediaStorageError, type R2StorageOptions } from './r2-transport.ts';

const MAX_KEYS = 100_000;
const MAX_PAGES = 10_000;
const encoder = new TextEncoder();

function mediaPrefix(value: string): string {
  const parts = value.split('/');
  if (parts.length !== 3 || parts[0] !== 'm' || parts[2] !== '' || routeOf(parts[1]!) === null)
    throw new RangeError('Expected exactly one routable media object prefix');
  return value;
}

function mediaKey(key: string): string {
  const parts = key.split('/');
  mediaPrefix(`${parts[0]}/${parts[1]}/`);
  if (
    parts.length < 3 ||
    parts.slice(2).some((part) => !part || part === '.' || part === '..' || /%2e/i.test(part)) ||
    /[\\\x00-\x1f\x7f]/.test(key) ||
    encoder.encode(key).byteLength > 1024
  )
    throw new RangeError('Invalid media object key');
  // Reject unpaired surrogates rather than allowing replacement during URL encoding.
  encodeURIComponent(key);
  return key;
}

export class R2Storage implements MediaStorage {
  #transport: R2Transport;
  #limit: number;

  constructor(options: R2StorageOptions) {
    this.#transport = new R2Transport(options);
    this.#limit = options.maxObjectBytes;
  }

  async get(key: string): Promise<Uint8Array | null> {
    mediaKey(key);
    return this.#transport.request(key, { method: 'GET' }, async (response, signal) => {
      if (response.status === 404) {
        const error = record(parseXml(await this.#transport.read(response, ERROR_BYTES, signal)).Error);
        if (error.Code === 'NoSuchKey') return null;
        throw new MediaStorageError();
      }
      if (response.status !== 200) throw new MediaStorageError();
      return this.#transport.read(response, this.#limit, signal);
    });
  }

  async put(key: string, bytes: Uint8Array, options: { mediaType: string }): Promise<void> {
    mediaKey(key);
    if (bytes.byteLength > this.#limit || !/^[\w!#$&^.+-]+\/[\w!#$&^.+-]+$/.test(options.mediaType))
      throw new RangeError('Invalid media bytes or content type');
    const body = new Uint8Array(bytes);
    const headers = {
      'content-type': options.mediaType,
      'content-length': String(body.byteLength),
      // SigV4 payload hash, not an R2-unsupported x-amz-checksum-* header or database evidence.
      'x-amz-content-sha256': createHash('sha256').update(body).digest('hex'),
    };
    await this.#transport.request(key, { method: 'PUT', headers, body }, async (response) => {
      if (response.status !== 200) throw new MediaStorageError();
    });
  }

  async prefixEmpty(prefix: string): Promise<boolean> {
    const { contents, next } = await this.#transport.list(mediaPrefix(prefix), 1);
    return contents.length === 0 && next === undefined;
  }

  async deletePrefix(prefix: string): Promise<void> {
    mediaPrefix(prefix);
    const keys = new Set<string>();
    const tokens = new Set<string>();
    let token: string | undefined;
    // Validate the complete listing before any mutation, including all later pages.
    for (let pages = 0; ; pages++) {
      if (pages >= MAX_PAGES) throw new MediaStorageError();
      const { contents, next } = await this.#transport.list(prefix, 1000, token);
      for (const { Key } of contents) {
        if (typeof Key !== 'string') throw new MediaStorageError();
        let key: string;
        try {
          key = mediaKey(decodeURIComponent(Key));
        } catch {
          throw new MediaStorageError();
        }
        if (!key.startsWith(prefix)) throw new MediaStorageError();
        keys.add(key);
        if (keys.size > MAX_KEYS) throw new MediaStorageError();
      }
      if (next !== undefined && tokens.has(next)) throw new MediaStorageError();
      token = next;
      if (token === undefined) break;
    }
    // Concurrency is fixed at one; no deletion continues after success or failure returns.
    for (const key of keys) {
      await this.#transport.request(key, { method: 'DELETE' }, async (response) => {
        if (response.status !== 204 && response.status !== 200) throw new MediaStorageError();
      });
    }
  }
}

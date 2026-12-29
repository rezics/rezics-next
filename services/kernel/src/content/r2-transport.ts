import { AwsClient } from 'aws4fetch';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

export interface R2StorageOptions {
  /** Account S3 origin, for example https://account.r2.cloudflarestorage.com. */
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** Trusted host transport; must honor Request.signal. Redirects are disabled. */
  fetch: (request: Request) => Promise<Response>;
  maxObjectBytes: number;
  requestTimeoutMs?: number;
}

/** Jobs must retain their durable pending fence when any provider operation fails. */
export class MediaStorageError extends Error {
  readonly retryable = true;
  constructor() {
    // Never include provider bodies, URLs, signed requests or underlying error causes.
    super('Media storage operation failed; pending work can be retried');
    this.name = 'MediaStorageError';
  }
}

const LIST_BYTES = 2 * 1024 * 1024;
export const ERROR_BYTES = 64 * 1024;
const parser = new XMLParser({
  parseTagValue: false,
  trimValues: false,
  ignoreAttributes: true,
  isArray: (name) => name === 'Contents',
});

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new MediaStorageError();
  return value as Record<string, unknown>;
}

export function parseXml(bytes: Uint8Array): Record<string, unknown> {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  // Reject declarations with entity expansion before handing XML to the maintained parser.
  if (/<!DOCTYPE|<!ENTITY/i.test(text) || XMLValidator.validate(text) !== true) throw new MediaStorageError();
  return record(parser.parse(text));
}

function positiveInteger(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) throw new RangeError('Storage limits must be positive integers');
}

/** Thin host adapter: aws4fetch owns SigV4; no Worker binding or upload staging flow. */
export class R2Transport {
  #aws: AwsClient;
  #base: string;
  #fetch: R2StorageOptions['fetch'];
  #timeout: number;

  constructor(options: R2StorageOptions) {
    let endpoint: URL;
    try {
      endpoint = new URL(options.endpoint);
    } catch {
      throw new RangeError('Invalid R2 endpoint');
    }
    if (
      (endpoint.protocol !== 'https:' &&
        !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname))) ||
      endpoint.username ||
      endpoint.password ||
      endpoint.search ||
      endpoint.hash ||
      endpoint.pathname !== '/' ||
      !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(options.bucket) ||
      !options.accessKeyId ||
      !options.secretAccessKey ||
      typeof options.fetch !== 'function'
    )
      throw new RangeError('Invalid R2 configuration');
    positiveInteger(options.maxObjectBytes);
    positiveInteger(options.requestTimeoutMs ?? 30_000);
    this.#base = `${endpoint.origin}/${options.bucket}`;
    this.#timeout = options.requestTimeoutMs ?? 30_000;
    this.#fetch = options.fetch;
    // sign() supports explicit transport injection; AwsClient.fetch() uses global fetch.
    // No adapter retries: the durable job retries failed operations, including partial purges.
    this.#aws = new AwsClient({
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      service: 's3',
      region: 'auto',
      retries: 0,
    });
  }

  async request<T>(
    key: string | URLSearchParams,
    init: RequestInit,
    consume: (response: Response, signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const url = new URL(this.#base);
    if (typeof key === 'string') url.pathname += '/' + key.split('/').map(encodeURIComponent).join('/');
    else url.search = key.toString();
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let response: Response | undefined;
    try {
      const request = await this.#aws.sign(url, { ...init, redirect: 'manual', signal: controller.signal });
      // Background work has a full transport budget. A confirmation HEAD also
      // shares the caller's remaining request time, including time spent signing.
      const remaining = cappedDeadlineFor(this.#timeout) - Date.now();
      if (remaining <= 0) throw new MediaStorageError();
      timer = setTimeout(() => controller.abort(), remaining);
      response = await this.#fetch(request);
      controller.signal.throwIfAborted();
      return await consume(response, controller.signal);
    } catch {
      // Transport exceptions can contain credentials; expose only this stable, safe error.
      throw new MediaStorageError();
    } finally {
      clearTimeout(timer);
      controller.abort();
      await response?.body?.cancel().catch(() => {});
    }
  }

  async read(response: Response, limit: number, signal: AbortSignal): Promise<Uint8Array> {
    if (response.headers.has('content-range')) throw new MediaStorageError();
    return this.readBody(response, limit, signal);
  }

  async readBody(response: Response, limit: number, signal: AbortSignal): Promise<Uint8Array> {
    const length = response.headers.get('content-length');
    if (
      (length !== null && (!/^(0|[1-9][0-9]*)$/.test(length) || Number(length) > limit)) ||
      (response.headers.has('content-encoding') && response.headers.get('content-encoding') !== 'identity')
    )
      throw new MediaStorageError();
    const reader = response.body?.getReader();
    if (!reader) {
      if (length !== null && length !== '0') throw new MediaStorageError();
      return new Uint8Array();
    }
    const abort = () => {
      void reader.cancel().catch(() => {});
    };
    signal.addEventListener('abort', abort, { once: true });
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        signal.throwIfAborted();
        const { done, value } = await reader.read();
        signal.throwIfAborted();
        if (done) break;
        if (!(value instanceof Uint8Array)) throw new MediaStorageError();
        if (value.byteLength === 0) continue;
        size += value.byteLength;
        if (size > limit) throw new MediaStorageError();
        chunks.push(value);
      }
      if (length !== null && size !== Number(length)) throw new MediaStorageError();
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return bytes;
    } finally {
      signal.removeEventListener('abort', abort);
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }

  async list(
    prefix: string,
    limit: number,
    token?: string,
  ): Promise<{
    contents: Record<string, unknown>[];
    next?: string;
  }> {
    const query = new URLSearchParams({
      'list-type': '2',
      prefix,
      'encoding-type': 'url',
      'max-keys': String(limit),
    });
    if (token !== undefined) query.set('continuation-token', token);
    return this.request(query, { method: 'GET' }, async (response, signal) => {
      if (response.status !== 200) throw new MediaStorageError();
      const list = record(parseXml(await this.read(response, LIST_BYTES, signal)).ListBucketResult);
      const entries = list.Contents === undefined ? [] : list.Contents;
      if (
        list.EncodingType !== 'url' ||
        typeof list.Prefix !== 'string' ||
        decodeURIComponent(list.Prefix) !== prefix ||
        !['true', 'false'].includes(list.IsTruncated as string) ||
        list.CommonPrefixes !== undefined ||
        !Array.isArray(entries) ||
        entries.length > limit ||
        typeof list.KeyCount !== 'string' ||
        !/^(0|[1-9][0-9]*)$/.test(list.KeyCount) ||
        Number(list.KeyCount) !== entries.length
      )
        throw new MediaStorageError();
      const contents = entries.map(record);
      const next = list.NextContinuationToken;
      if (list.IsTruncated === 'false') {
        if (next !== undefined) throw new MediaStorageError();
        return { contents };
      }
      if (typeof next !== 'string' || !next || next.length > 4096 || next === token) throw new MediaStorageError();
      return { contents, next };
    });
  }
}

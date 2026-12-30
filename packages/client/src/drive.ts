import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import {
  DRIVE_CHUNK_BYTES,
  isDriveRead,
  type DriveCall,
  type DriveOperation,
  type DriveRequest,
  type DriveResponse,
  type DriveUpload,
  type DriveVersion,
} from '@rezics/operations/drive';
import type { KernelClient } from './index.ts';

export type { DriveCall, DriveUpload, DriveVersion } from '@rezics/operations/drive';

export class DriveError extends Error {
  constructor(readonly status: number) {
    super(`Drive request failed (${status}).`);
    this.name = 'DriveError';
  }
}

type Client = Pick<KernelClient, 'drive'>;
async function send<K extends DriveOperation>(
  route: unknown,
  operation: K,
  input: DriveRequest[K],
  key?: string,
): Promise<DriveResponse[K]> {
  const fetch = { cache: 'no-store', redirect: 'error' } as const;
  const options = isDriveRead(operation)
    ? { fetch }
    : { fetch, headers: { 'idempotency-key': JSON.stringify(key ?? crypto.randomUUID()) } };
  const endpoint = route as {
    post(body: DriveRequest[K], config: typeof options): Promise<{ status: number; data: unknown }>;
  };
  const reply = await endpoint.post(input, options);
  if (reply.status !== 200 || reply.data == null) throw new DriveError(reply.status);
  return reply.data as DriveResponse[K];
}

export function exchange<K extends DriveOperation>(client: Client, operation: K, input: DriveRequest[K], key?: string) {
  return send(
    operation === 'publish' && 'anonymous' in input && input.anonymous
      ? client.drive.publishAnonymous
      : client.drive[operation],
    operation,
    input,
    key,
  );
}
export function publicExchange<K extends 'read' | 'resolve'>(client: Client, operation: K, input: DriveRequest[K]) {
  return send(client.drive.public[operation], operation, input);
}

function encode(bytes: Uint8Array) {
  let value = '';
  for (let i = 0; i < bytes.length; i += 0x4000) value += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  return btoa(value);
}
export async function digestFile(file: Blob, signal?: AbortSignal) {
  const hash = sha256.create();
  for (let offset = 0; offset < file.size; offset += DRIVE_CHUNK_BYTES) {
    signal?.throwIfAborted();
    hash.update(new Uint8Array(await file.slice(offset, offset + DRIVE_CHUNK_BYTES).arrayBuffer()));
  }
  return bytesToHex(hash.digest());
}
export type DriveUploadOptions = {
  name: string;
  parentId: string | null;
  replace?: { id: string; revision: number };
  resume?: DriveUpload;
  onProgress?: (bytes: number, upload: DriveUpload) => void;
  signal?: AbortSignal;
  key?: string;
};

/** Verify the reselected file before sending a later chunk. The server acknowledges only a contiguous prefix. */
export async function uploadFile(call: DriveCall, file: Blob, options: DriveUploadOptions): Promise<DriveVersion> {
  if (!file.size || file.size > 128 * 1024 ** 3) throw new DriveError(413);
  return writeFile(call, file.size, await digestFile(file, options.signal), options, async (index, end) => {
    const bytes = new Uint8Array(await file.slice(index * DRIVE_CHUNK_BYTES, end).arrayBuffer());
    return { base64: encode(bytes), sha256: bytesToHex(sha256(bytes)) };
  });
}

/** Copy one immutable version without streaming its bytes through the browser. */
export function copyFile(call: DriveCall, version: DriveVersion, options: Omit<DriveUploadOptions, 'replace'>) {
  return writeFile(call, version.bytes, version.sha256, options, async () => ({ sourceVersionId: version.id }));
}

async function writeFile(
  call: DriveCall,
  size: number,
  digest: string,
  options: DriveUploadOptions,
  part: (index: number, end: number) => Promise<{ base64: string; sha256: string } | { sourceVersionId: string }>,
) {
  const { signal, name, parentId, replace, resume, onProgress } = options;
  signal?.throwIfAborted();
  let current = resume
    ? resume.nextIndex * DRIVE_CHUNK_BYTES >= size
      ? resume
      : await call('status', { id: resume.id })
    : await call(
        'begin',
        { name, parentId, bytes: size, sha256: digest, ...(replace ? { replace } : {}) },
        options.key,
      );
  if (current.bytes !== size || current.sha256 !== digest || current.name !== name || current.parentId !== parentId)
    throw new DriveError(409);
  const { id } = current;
  onProgress?.(Math.min(size, current.nextIndex * DRIVE_CHUNK_BYTES), current);
  for (let index = current.nextIndex; index * DRIVE_CHUNK_BYTES < size; index++) {
    signal?.throwIfAborted();
    const end = Math.min(size, (index + 1) * DRIVE_CHUNK_BYTES);
    const data = await part(index, end);
    signal?.throwIfAborted();
    const { nextIndex } = await call('append', { id, index, ...data }, id + '-' + index);
    if (nextIndex !== index + 1) throw new DriveError(409);
    current = { ...current, nextIndex };
    onProgress?.(end, current);
  }
  signal?.throwIfAborted();
  const version = await call('complete', { id }, id + '-complete');
  if (version.bytes !== size || version.sha256 !== digest) throw new DriveError(422);
  return version;
}

/** Backpressure limits each download to one part in flight. Never commit a corrupt final chunk. */
export function downloadStream(
  call: (op: 'read', input: DriveRequest['read']) => Promise<DriveResponse['read']>,
  version: DriveVersion,
  shareId?: string,
): ReadableStream<Uint8Array> {
  let index = 0;
  const hash = sha256.create();
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const part = await call('read', { versionId: version.id, index, ...(shareId ? { shareId } : {}) });
        const bytes = Uint8Array.from(atob(part.base64), (c) => c.charCodeAt(0));
        const left = version.bytes - index * DRIVE_CHUNK_BYTES;
        if (
          part.index !== index ||
          left < 1 ||
          bytes.length !== Math.min(left, DRIVE_CHUNK_BYTES) ||
          bytesToHex(sha256(bytes)) !== part.sha256
        )
          throw new DriveError(422);
        index++;
        hash.update(bytes);
        const last = left === bytes.length;
        if (last && bytesToHex(hash.digest()) !== version.sha256) throw new DriveError(422);
        controller.enqueue(bytes);
        if (last) controller.close();
      },
    },
    { highWaterMark: 0 },
  );
}

import { encoded32, identifier } from './content';
import {
  checksum,
  chunkBytes,
  chunkCount,
  chunkOverhead,
  validChunkSize,
  type Attachment,
  type Batch,
  type Revision,
} from './protocol';
import type { Transfer } from './client';
import type { Remote } from './sync';

export type ObjectStore = {
  get(key: string): Promise<string | undefined>;
  put(key: string, data: string): Promise<void>;
};

export function chunkKey(vault: string, version: string, index: number) {
  if (!identifier(vault) || !identifier(version) || !Number.isSafeInteger(index) || index < 0)
    throw Error('Invalid attachment address.');
  return 'c/o/' + vault + '/' + version + '/' + index;
}

function encode(bytes: Uint8Array) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
function decode(data: string) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function cipher(file: Attachment, index: number, iv: Uint8Array<ArrayBuffer>) {
  const context = ['rezics-vault-attachment-v2', file.vault, file.item, file.version, file.id, file.size, index];
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(JSON.stringify(context)) };
}

function length(size: number, index: number) {
  return Math.min(size - index * chunkBytes, chunkBytes);
}

// Read exactly one authenticated chunk per request from the consumer. Never open the whole file
// when projecting a revision or allocating a download destination.
export async function* readAttachment(store: ObjectStore, file: Attachment) {
  const key = await crypto.subtle.importKey('raw', decode(file.key), 'AES-GCM', false, ['decrypt']);
  for (let index = 0; index < chunkCount(file.size); index++) {
    const data = await store.get(chunkKey(file.vault, file.version, index));
    if (data === undefined) throw Error('The local attachment is incomplete.');
    const expected = length(file.size, index) + chunkOverhead;
    if (data.length !== 4 * Math.ceil(expected / 3)) throw Error('Invalid attachment length.');
    const sealed = decode(data);
    if (sealed.length !== expected) throw Error('Invalid attachment length.');
    const bytes = await crypto.subtle.decrypt(cipher(file, index, sealed.subarray(0, 12)), key, sealed.subarray(12));
    yield new Uint8Array(bytes);
  }
}

async function* slices(source: File) {
  for (let index = 0; index < chunkCount(source.size); index++) {
    const start = index * chunkBytes;
    yield new Uint8Array(await source.slice(start, start + chunkBytes).arrayBuffer());
  }
}

// New bytes, restores and transfers into a different protection boundary receive
// a fresh file key. Metadata edits can retain a direct parent's file version.
export async function writeAttachment(
  store: ObjectStore,
  vault: string,
  row: Pick<Revision, 'id' | 'item'>,
  source: File | Attachment,
  check?: () => void,
  attachmentId?: string,
) {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const file: Attachment = {
    id: 'revision' in source ? source.id : (attachmentId ?? crypto.randomUUID()),
    name: source.name,
    type: source.type,
    size: source.size,
    vault,
    item: row.item,
    revision: row.id,
    version: row.id,
    key: encode(raw),
  };
  const chunks: string[] = [];
  const input = 'revision' in source ? readAttachment(store, source) : slices(source);
  check?.();
  for await (const bytes of input) {
    const index = chunks.length;
    if (bytes.length !== length(file.size, index)) throw Error('The file changed while reading it.');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(cipher(file, index, iv), key, bytes);
    const sealed = new Uint8Array(iv.length + encrypted.byteLength);
    sealed.set(iv);
    sealed.set(new Uint8Array(encrypted), iv.length);
    const data = encode(sealed);
    chunks.push(await checksum(data));
    check?.();
    await store.put(chunkKey(vault, row.id, index), data);
    check?.();
  }
  return { file, chunks };
}

type Progress = (transfer: Transfer) => void;
function* objects(vault: string, batches: Batch[]) {
  for (const batch of batches) {
    for (const { id, item, fileVersion, chunks, ciphertext } of batch.revisions) {
      if (chunks === undefined && fileVersion === undefined) continue;
      if (
        !ciphertext ||
        !identifier(vault) ||
        !identifier(id) ||
        !identifier(item) ||
        !identifier(fileVersion) ||
        !Array.isArray(chunks) ||
        !chunks.length ||
        !chunks.every(encoded32)
      )
        throw Error('Invalid attachment manifest.');
      yield { batch: batch.id, id, item, fileVersion, chunks, path: '/vaults/' + vault + '/objects/' + id };
    }
  }
}

// Check the public ciphertext checksum even while locked. The author signature and AES-GCM
// authentication are verified on unlock and on opening the file, respectively.
async function verify(data: string | undefined, digest: string, index: number, count: number) {
  if (
    typeof data !== 'string' ||
    data.length > Math.ceil((chunkBytes + chunkOverhead) / 3) * 4 ||
    (await checksum(data)) !== digest
  )
    throw Error('Missing or damaged attachment chunk.');
  if (!validChunkSize(decode(data).length, index, count)) throw Error('Invalid attachment chunk size.');
  return data;
}

export async function uploadObjects(
  store: ObjectStore,
  api: Remote,
  vault: string,
  batches: Batch[],
  progress: Progress,
) {
  for (const { batch, id, item, fileVersion, chunks, path } of objects(vault, batches)) {
    if (fileVersion !== id) continue;
    if (!identifier(batch)) throw Error('Invalid attachment operation.');
    const status = await api.request<{ accepted: true } | { chunks: [number, string][] }>(
      path + '?item=' + item + '&batch=' + batch,
    );
    // Only the subsequent commit receipt can acknowledge the batch.
    if ('accepted' in status) continue;
    const staged = new Map(status.chunks);
    for (const [index, digest] of chunks.entries()) {
      if (staged.get(index) === digest) continue;
      if (staged.has(index)) throw Error('The staged attachment has changed. Local copy retained.');
      progress({ phase: 'upload', completed: index, total: chunks.length });
      const data = await verify(await store.get(chunkKey(vault, id, index)), digest, index, chunks.length);
      await api.request(path + '/' + index, 'PUT', { item, parts: chunks.length, data });
    }
  }
}

export async function downloadObjects(
  store: ObjectStore,
  api: Remote,
  vault: string,
  batches: Batch[],
  progress: Progress,
) {
  const seen = new Map<string, string[]>();
  for (const { fileVersion, chunks, path } of objects(vault, batches)) {
    const previous = seen.get(fileVersion);
    if (previous) {
      if (previous.length !== chunks.length || chunks.some((digest, i) => previous[i] !== digest))
        throw Error('Conflicting attachment manifests.');
      continue;
    }
    seen.set(fileVersion, chunks);
    for (const [index, digest] of chunks.entries()) {
      const key = chunkKey(vault, fileVersion, index);
      const existing = await store.get(key);
      if (existing !== undefined) {
        // Never replace an immutable local record on the strength of an incoming page.
        await verify(existing, digest, index, chunks.length);
        continue;
      }
      progress({ phase: 'download', completed: index, total: chunks.length });
      const { data } = await api.request<{ data: string }>(path + '/' + index);
      await store.put(key, await verify(data, digest, index, chunks.length));
    }
  }
}

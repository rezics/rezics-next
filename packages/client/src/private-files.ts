import type { KernelClient } from './index.ts';

export const PRIVATE_FILE_CHUNK_BYTES = 524_288;
const quotaBytes = 8 * 1024 ** 3;
const maxBytes = 2 * 1024 ** 3;

export type PrivateFileInput = {
  snapshotId: string;
  profileId: string;
  kind: 'vn-save' | 'minecraft-world' | 'local-save';
  worldId: string | null;
  parentId: string | null;
  bytes: number;
  sha256: string;
};
export type PrivateFileSnapshot = PrivateFileInput & {
  generation: number;
  createdAt: string;
  nextChunk: number;
  state: 'uploading' | 'complete' | 'deleting';
};
export type PrivateFileList = { snapshots: PrivateFileSnapshot[]; usedBytes: number; quotaBytes: number };

type Account = { accountId: string };
type FileKey = Account & { snapshotId: string };
type ChunkKey = FileKey & { chunkIndex: string };
type Chunk = { base64: string; sha256: string };
type Ack = { done: boolean };
type Method<P, B, T> = {
  params: P;
  query: unknown;
  body: B;
  headers: B extends undefined ? unknown : { 'idempotency-key': string };
  response: {
    200: T;
    400: unknown;
    401: unknown;
    403: unknown;
    404: unknown;
    409: unknown;
    410: unknown;
    413: unknown;
    422: unknown;
    429: unknown;
    503: unknown;
  };
  error: never;
};
type FileRoutes = {
  get: Method<Account, undefined, PrivateFileList>;
  post: Method<Account, PrivateFileInput, PrivateFileSnapshot>;
  ':snapshotId': {
    chunks: { ':chunkIndex': { get: Method<ChunkKey, undefined, Chunk>; put: Method<ChunkKey, Chunk, Ack> } };
    $complete: { post: Method<FileKey, {}, PrivateFileSnapshot> };
    $retire: { post: Method<FileKey, {}, Ack> };
  };
};

/** Prefer the mounted declaration when published by the Kernel client producer. */
export type PrivateFileAccounts<Mounted> = Mounted extends { ':accountId': { 'private-files': unknown } }
  ? Mounted
  : Mounted & { ':accountId': { 'private-files': FileRoutes } };

export class PrivateFileError extends Error {
  constructor(readonly status: number) {
    super(`Private file request failed (${status}).`);
    this.name = 'PrivateFileError';
  }
}

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u;
const portable = /^[A-Za-z0-9_-]{1,128}$/u;
const digest = /^[a-f0-9]{64}$/u;

function matches(value: unknown, pattern: RegExp): value is string {
  return typeof value === 'string' && pattern.test(value);
}
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function count(value: unknown, limit: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= limit;
}
function valid(value: unknown): value is PrivateFileInput {
  return (
    object(value) &&
    matches(value.snapshotId, uuid) &&
    matches(value.profileId, portable) &&
    (((value.kind === 'vn-save' || value.kind === 'local-save') && value.worldId === null) ||
      (value.kind === 'minecraft-world' && matches(value.worldId, portable))) &&
    (value.parentId === null || (matches(value.parentId, uuid) && value.parentId !== value.snapshotId)) &&
    count(value.bytes, maxBytes) &&
    value.bytes > 0 &&
    matches(value.sha256, digest)
  );
}
function snapshot(value: unknown): PrivateFileSnapshot {
  if (
    !object(value) ||
    !valid(value) ||
    Object.keys(value).length !== 11 ||
    !count(value.generation, 2147483647) ||
    value.generation === 0 ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    !count(value.nextChunk, Math.ceil(value.bytes / PRIVATE_FILE_CHUNK_BYTES)) ||
    (value.state !== 'uploading' &&
      value.state !== 'deleting' &&
      (value.state !== 'complete' || value.nextChunk !== Math.ceil(value.bytes / PRIVATE_FILE_CHUNK_BYTES)))
  )
    throw new PrivateFileError(502);
  return {
    snapshotId: value.snapshotId,
    profileId: value.profileId,
    kind: value.kind,
    worldId: value.worldId,
    parentId: value.parentId,
    bytes: value.bytes,
    sha256: value.sha256,
    generation: value.generation,
    createdAt: value.createdAt,
    state: value.state,
    nextChunk: value.nextChunk,
  };
}

function endpoint(client: KernelClient, accountId: string) {
  if (!matches(accountId, uuid)) throw new PrivateFileError(400);
  return client.accounts({ accountId })['private-files'];
}
function file(client: KernelClient, accountId: string, snapshotId: string) {
  if (!matches(snapshotId, uuid)) throw new PrivateFileError(400);
  return endpoint(client, accountId)({ snapshotId });
}

function transport(signal?: AbortSignal): RequestInit {
  signal?.throwIfAborted();
  const timeout = AbortSignal.timeout(30_000);
  return { cache: 'no-store', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout };
}
function command(signal?: AbortSignal) {
  return { headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) }, fetch: transport(signal) };
}

function data(result: { status: number; data: unknown }): unknown {
  if (result.status !== 200) throw new PrivateFileError(result.status);
  return result.data;
}
function done(value: unknown) {
  if (!object(value) || typeof value.done !== 'boolean') throw new PrivateFileError(502);
  return value.done;
}

export async function listPrivateFiles(
  client: KernelClient,
  accountId: string,
  signal?: AbortSignal,
): Promise<PrivateFileList> {
  const result = data(await endpoint(client, accountId).get({ fetch: transport(signal) }));
  if (
    !object(result) ||
    result.quotaBytes !== quotaBytes ||
    !count(result.usedBytes, quotaBytes) ||
    !Array.isArray(result.snapshots) ||
    result.snapshots.length > 128
  )
    throw new PrivateFileError(502);
  const snapshots = result.snapshots.map(snapshot);
  if (
    snapshots.reduce((total, file) => total + file.bytes, 0) !== result.usedBytes ||
    new Set(snapshots.map((file) => file.snapshotId)).size !== snapshots.length ||
    snapshots.some((file, index) => index > 0 && snapshots[index - 1]!.generation <= file.generation)
  )
    throw new PrivateFileError(502);
  return { snapshots, usedBytes: result.usedBytes, quotaBytes };
}

export async function beginPrivateFile(
  client: KernelClient,
  accountId: string,
  input: PrivateFileInput,
  signal?: AbortSignal,
) {
  const body = structuredClone(input);
  if (!valid(body) || Object.keys(body).length !== 7) throw new PrivateFileError(400);
  const current = snapshot(data(await endpoint(client, accountId).post(body, command(signal))));
  if (
    current.state === 'deleting' ||
    Object.entries(body).some(([key, value]) => current[key as keyof PrivateFileInput] !== value)
  )
    throw new PrivateFileError(502);
  return current;
}

async function hash(bytes: Uint8Array<ArrayBuffer>) {
  const buffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function encode(bytes: Uint8Array) {
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

export async function uploadPrivateFileChunk(
  client: KernelClient,
  accountId: string,
  snapshotId: string,
  index: number,
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<void> {
  if (!count(index, 4095) || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > PRIVATE_FILE_CHUNK_BYTES)
    throw new PrivateFileError(400);
  const copy = new Uint8Array(bytes);
  const body = { base64: encode(copy), sha256: await hash(copy) };
  const target = file(client, accountId, snapshotId).chunks({ chunkIndex: String(index) });
  if (!done(data(await target.put(body, command(signal))))) throw new PrivateFileError(502);
}

export async function completePrivateFile(
  client: KernelClient,
  accountId: string,
  snapshotId: string,
  signal?: AbortSignal,
) {
  const result = snapshot(data(await file(client, accountId, snapshotId).$complete.post({}, command(signal))));
  if (result.snapshotId !== snapshotId || result.state !== 'complete') throw new PrivateFileError(502);
  return result;
}

export async function downloadPrivateFileChunk(
  client: KernelClient,
  accountId: string,
  snapshotId: string,
  index: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (!count(index, 4095)) throw new PrivateFileError(400);
  const target = file(client, accountId, snapshotId).chunks({ chunkIndex: String(index) });
  const result = data(await target.get({ fetch: transport(signal) }));
  if (
    !object(result) ||
    !matches(result.sha256, digest) ||
    typeof result.base64 !== 'string' ||
    result.base64.length > 4 * Math.ceil(PRIVATE_FILE_CHUNK_BYTES / 3)
  )
    throw new PrivateFileError(502);
  let raw: string;
  try {
    raw = atob(result.base64);
  } catch {
    throw new PrivateFileError(502);
  }
  if (!raw.length || raw.length > PRIVATE_FILE_CHUNK_BYTES || btoa(raw) !== result.base64)
    throw new PrivateFileError(502);
  const bytes = Uint8Array.from(raw, (char) => char.charCodeAt(0));
  if ((await hash(bytes)) !== result.sha256) throw new PrivateFileError(422);
  signal?.throwIfAborted();
  return bytes;
}

export async function deletePrivateFile(
  client: KernelClient,
  accountId: string,
  snapshotId: string,
  signal?: AbortSignal,
): Promise<void> {
  const target = file(client, accountId, snapshotId);
  for (let page = 0; page < 64; page++) {
    if (done(data(await target.$retire.post({}, command(signal))))) return;
  }
  throw new PrivateFileError(502);
}

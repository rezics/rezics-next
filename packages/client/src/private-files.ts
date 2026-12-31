import type { KernelClient } from './index.ts';

export const PRIVATE_FILE_CHUNK_BYTES = 524_288;
const pageSize = 128;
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
  state: 'uploading' | 'complete';
};
export type PrivateFileList = {
  snapshots: PrivateFileSnapshot[];
  usedBytes: number;
  chargedBytes: number;
  reservedBytes: number;
  quotaBytes: number | null;
};
export type PrivateFilePage = PrivateFileList & { next: number | null };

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
function valid(value: unknown): value is PrivateFileInput & Record<string, unknown> {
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
    !valid(value) ||
    Object.keys(value).length !== 11 ||
    !count(value.generation, 2147483647) ||
    value.generation === 0 ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    !count(value.nextChunk, Math.ceil(value.bytes / PRIVATE_FILE_CHUNK_BYTES)) ||
    (value.state !== 'uploading' &&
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

/** The continuation is the first generation to inspect on the next page. */
export async function listPrivateFilePage(
  client: KernelClient,
  accountId: string,
  before?: number,
  signal?: AbortSignal,
): Promise<PrivateFilePage> {
  if (before !== undefined && (!count(before, 2147483647) || !before)) throw new PrivateFileError(400);
  const query = before === undefined ? {} : { before: String(before) };
  const result = data(await endpoint(client, accountId).get({ query, fetch: transport(signal) }));
  if (
    !object(result) ||
    (result.quotaBytes !== null && !count(result.quotaBytes, Number.MAX_SAFE_INTEGER)) ||
    !count(result.usedBytes, Number.MAX_SAFE_INTEGER) ||
    !count(result.chargedBytes, result.usedBytes) ||
    !count(result.reservedBytes, Number.MAX_SAFE_INTEGER) ||
    !Array.isArray(result.snapshots) ||
    result.snapshots.length > pageSize ||
    (result.next !== null && (!count(result.next, 2147483647) || !result.next || result.snapshots.length !== pageSize))
  )
    throw new PrivateFileError(502);
  const snapshots = result.snapshots.map(snapshot);
  if (
    new Set(snapshots.map((file) => file.snapshotId)).size !== snapshots.length ||
    snapshots.some((file, i) =>
      i ? snapshots[i - 1]!.generation <= file.generation : file.generation > (before ?? 2147483647),
    ) ||
    (result.next !== null && result.next >= snapshots.at(-1)!.generation)
  )
    throw new PrivateFileError(502);
  return {
    snapshots,
    next: result.next,
    usedBytes: result.usedBytes,
    chargedBytes: result.chargedBytes,
    reservedBytes: result.reservedBytes,
    quotaBytes: result.quotaBytes,
  };
}

/** Destructive and cross-profile reviews require a complete, consistent inventory. */
export async function listPrivateFiles(
  client: KernelClient,
  accountId: string,
  signal?: AbortSignal,
): Promise<PrivateFileList> {
  const first = await listPrivateFilePage(client, accountId, undefined, signal);
  const { snapshots, quotaBytes, usedBytes, chargedBytes, reservedBytes } = first;
  let next = first.next;
  while (next !== null) {
    if (snapshots.length >= usedBytes + reservedBytes) throw new PrivateFileError(502);
    const page = await listPrivateFilePage(client, accountId, next, signal);
    if (
      page.usedBytes !== usedBytes ||
      page.chargedBytes !== chargedBytes ||
      page.reservedBytes !== reservedBytes ||
      page.quotaBytes !== quotaBytes ||
      page.snapshots[0]?.generation !== next
    )
      throw new PrivateFileError(409);
    snapshots.push(...page.snapshots);
    next = page.next;
  }
  let used = 0;
  let reserved = 0;
  for (const file of snapshots) {
    if (file.state === 'complete') used += file.bytes;
    else reserved += file.bytes;
  }
  if (
    used !== usedBytes ||
    // Only visible in-flight transfers are listed. Trash retains its reservations.
    reserved > reservedBytes ||
    new Set(snapshots.map((file) => file.snapshotId)).size !== snapshots.length
  )
    throw new PrivateFileError(502);
  return { snapshots, usedBytes, chargedBytes, reservedBytes, quotaBytes };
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
  if (Object.entries(body).some(([key, value]) => current[key as keyof PrivateFileInput] !== value))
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
  if (!done(data(await target.$retire.post({}, command(signal))))) throw new PrivateFileError(502);
}

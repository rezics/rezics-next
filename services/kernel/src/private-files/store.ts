import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { chunkBytes, quotaBytes, snapshotLimit, type Chunk, type Input, type Snapshot } from './contract.ts';
import { ArchiveHash } from './hash.ts';
import list from './list.sql';
import reserve from './reserve.sql';
import create from './create.sql';
import lock from './lock.sql';
import readChunk from './read-chunk.sql';
import append from './append.sql';
import complete from './complete.sql';
import discard from './discard-chunks.sql';
import markDeleting from './mark-deleting.sql';
import remove from './remove.sql';

export type Db = Pick<PoolClient, 'query'>;
export type Owner = { route: number; id: string };
type Row = Omit<Snapshot, 'bytes' | 'createdAt'> & { bytes: string; createdAt: Date };
type Locked = {
  state: Snapshot['state'];
  next_chunk: number;
  size_bytes: string;
  sha256: string;
  hash_state: Buffer | null;
};
export type Change = 'changed' | 'unchanged' | 'more';

export function declareFileHistory(db: Db, owner: Owner, changed: boolean) {
  const accounts = [{ accountRoute: owner.route, accountId: owner.id, roles: ACCOUNT_ROLE_BITS.owner }];
  return declareCommandHistory(db, 'access.private_file.change', {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

export async function listFiles(db: Db, owner: Owner) {
  const { rows } = await db.query<Row>(list.sql, [owner.route, owner.id]);
  if (rows.length > snapshotLimit) throw new ProblemError('dependency_unavailable');
  const snapshots = rows.map((row) => ({ ...row, bytes: Number(row.bytes), createdAt: row.createdAt.toISOString() }));
  return { snapshots, usedBytes: snapshots.reduce((sum, file) => sum + file.bytes, 0), quotaBytes };
}

export async function beginFile(db: Db, owner: Owner, input: Input, now: string): Promise<Change> {
  if ((input.kind === 'minecraft-world') !== (input.worldId !== null) || input.parentId === input.snapshotId)
    throw new ProblemError('invalid_request');
  const { snapshots, usedBytes } = await listFiles(db, owner);
  const existing = snapshots.find((file) => file.snapshotId === input.snapshotId);
  if (existing) {
    if (
      existing.state === 'deleting' ||
      Object.entries(input).some(([key, value]) => existing[key as keyof Input] !== value)
    )
      throw new ProblemError('conflict');
    return 'unchanged';
  }
  if (
    input.parentId !== null &&
    !snapshots.some(
      (file) =>
        file.snapshotId === input.parentId &&
        file.state === 'complete' &&
        file.kind === input.kind &&
        file.profileId === input.profileId &&
        file.worldId === input.worldId,
    )
  )
    throw new ProblemError('conflict');
  if (usedBytes + input.bytes > quotaBytes || snapshots.length >= snapshotLimit)
    throw new ProblemError('content_too_large');

  // The unique generation serializes competing reservations on this account inside runCommand.
  const key = [owner.route, owner.id, input.snapshotId];
  await declareFileHistory(db, owner, true);
  if (!(await db.query(reserve.sql, key)).rowCount) throw new ProblemError('conflict');
  await db.query(create.sql, [
    ...key,
    input.profileId,
    input.kind,
    input.worldId,
    input.parentId,
    input.bytes,
    input.sha256,
    now,
  ]);
  return 'changed';
}

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function storedChunk(db: Db, key: (string | number)[], index: number, retry: boolean) {
  const { rows } = await db.query<{ payload: Buffer; sha256: string }>(readChunk.sql, [...key, index, retry]);
  const chunk = rows[0];
  if (!chunk) throw new ProblemError('not_found');
  if (digest(chunk.payload) !== chunk.sha256) throw new ProblemError('private_file_integrity');
  return chunk;
}

export async function downloadChunk(db: Db, owner: Owner, id: string, index: number): Promise<Chunk> {
  const chunk = await storedChunk(db, [owner.route, owner.id, id], index, false);
  return { base64: chunk.payload.toString('base64'), sha256: chunk.sha256 };
}

export async function uploadChunk(db: Db, owner: Owner, id: string, index: number, chunk: Chunk): Promise<Change> {
  const key = [owner.route, owner.id, id];
  const file = (await db.query<Locked>(lock.sql, key)).rows[0];
  if (!file || file.state === 'deleting') throw new ProblemError('not_found');
  if (index > file.next_chunk) throw new ProblemError('conflict');
  const payload = Buffer.from(chunk.base64, 'base64');
  const remaining = Number(file.size_bytes) - index * chunkBytes;
  if (
    remaining <= 0 ||
    payload.length !== Math.min(chunkBytes, remaining) ||
    payload.toString('base64') !== chunk.base64
  )
    throw new ProblemError('invalid_request');
  if (digest(payload) !== chunk.sha256) throw new ProblemError('private_file_integrity');
  if (index < file.next_chunk) {
    const previous = await storedChunk(db, key, index, true);
    if (!previous.payload.equals(payload)) throw new ProblemError('conflict');
    return 'unchanged';
  }
  if (file.state !== 'uploading') throw new ProblemError('conflict');
  const hash = new ArchiveHash(index, file.hash_state);
  hash.update(payload);
  const last = remaining <= chunkBytes;
  if (last && Buffer.from(hash.digest()).toString('hex') !== file.sha256)
    throw new ProblemError('private_file_integrity');
  await declareFileHistory(db, owner, true);
  await db.query(append.sql, [...key, index, chunk.sha256, payload, last ? null : hash.checkpoint()]);
  return 'changed';
}

export async function completeFile(db: Db, owner: Owner, id: string): Promise<Change> {
  const key = [owner.route, owner.id, id];
  const file = (await db.query<Locked>(lock.sql, key)).rows[0];
  if (!file || file.state === 'deleting') throw new ProblemError('not_found');
  if (file.state === 'complete') return 'unchanged';
  if (file.next_chunk !== Math.ceil(Number(file.size_bytes) / chunkBytes) || file.hash_state !== null)
    throw new ProblemError('conflict');
  await declareFileHistory(db, owner, true);
  await db.query(complete.sql, key);
  return 'changed';
}

/** Cap one deletion at 32 MiB. A lost response leaves either a smaller, unreadable prefix or a spent ID. */
export async function retireFile(db: Db, owner: Owner, id: string): Promise<Change> {
  const key = [owner.route, owner.id, id];
  const file = (await db.query<Locked>(lock.sql, key)).rows[0];
  if (!file) return 'unchanged';
  const remaining = Math.max(0, file.next_chunk - 64);
  await declareFileHistory(db, owner, true);
  await db.query(discard.sql, [...key, remaining, file.next_chunk]);
  if (remaining > 0) {
    await db.query(markDeleting.sql, [...key, remaining]);
    return 'more';
  }
  await db.query(remove.sql, key);
  return 'changed';
}

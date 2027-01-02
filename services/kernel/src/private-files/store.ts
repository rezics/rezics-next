import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { claimChunk, type HeldChunk } from '../content/files/objects.ts';
import { storagePolicy } from '../content/files/policy.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { ProblemError } from '../http/problem-error.ts';
import { chunkBytes, pageSize, type Chunk, type Input, type Snapshot } from './contract.ts';
import { ArchiveHash } from '../content/files/hash.ts';
import list from './list.sql';
import usage from './usage.sql';
import find from './find.sql';
import progress from './progress.sql';
import reserve from './reserve.sql';
import create from './create.sql';
import lock from './lock.sql';
import readChunk from './read-chunk.sql';
import append from './append.sql';
import complete from './complete.sql';
import { registerTrash } from '../command/trash.ts';
import trash from './trash-file.sql';

export type Db = Pick<PoolClient, 'query'>;
export type Owner = { route: number; id: string };
type Row = Omit<Snapshot, 'bytes' | 'createdAt' | 'savedAt'> & { bytes: string; savedAt: Date; createdAt: Date };
type Locked = {
  state: Snapshot['state'];
  next_chunk: number;
  size_bytes: string;
  sha256: string;
  hash_state: Buffer | null;
};
export type Change = 'changed' | 'unchanged';

export function declareFileHistory(db: Db, owner: Owner, changed: boolean) {
  const accounts = [{ accountRoute: owner.route, accountId: owner.id, roles: ACCOUNT_ROLE_BITS.owner }];
  return declareCommandHistory(db, 'access.private_file.change', {
    response: { artifactType: 'command-receipt/v1', accounts },
    events: changed ? [{ artifactType: 'outbox-event/v1', accounts }] : [],
  });
}

function snapshot(row: Row): Snapshot {
  return {
    ...row,
    bytes: Number(row.bytes),
    savedAt: row.savedAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export async function findFile(db: Db, owner: Owner, id: string) {
  const input = { ...owner, snapshot: id };
  const row = (await db.query<Row>(find.sql, nativeQueryValues(find, input))).rows[0];
  return row && snapshot(row);
}

export async function listFiles(db: Db, owner: Owner, before = 2147483647) {
  const { rows } = await db.query<Row>(list.sql, nativeQueryValues(list, { ...owner, before }));
  const policy = await storagePolicy(db, owner.id, 'save');
  const totals = (
    await db.query<{
      files: string;
      reserved_files: string;
      used_bytes: string;
      charged_bytes: string;
      reserved_bytes: string;
    }>(usage.sql, nativeQueryValues(usage, { id: owner.id }))
  ).rows[0];
  return {
    snapshots: rows.slice(0, pageSize).map(snapshot),
    next: rows[pageSize]?.generation ?? null,
    usedFiles: Number(totals?.files ?? 0),
    reservedFiles: Number(totals?.reserved_files ?? 0),
    quotaFiles: policy.mode === 'enforce' ? policy.limitFiles : null,
    usedBytes: Number(totals?.used_bytes ?? 0),
    chargedBytes: Number(totals?.charged_bytes ?? 0),
    reservedBytes: Number(totals?.reserved_bytes ?? 0),
    quotaBytes: policy.mode === 'enforce' ? policy.limitBytes : null,
  };
}

export async function beginFile(db: Db, owner: Owner, input: Input, now: string, configured: boolean): Promise<Change> {
  if (
    (input.nativeScope !== null && input.kind !== 'local-save') ||
    (input.kind === 'minecraft-world') !== (input.worldId !== null) ||
    input.parentId === input.snapshotId
  )
    throw new ProblemError('invalid_request');
  const existing = await findFile(db, owner, input.snapshotId);
  if (existing) {
    if (Object.entries(input).some(([key, value]) => existing[key as keyof Input] !== value))
      throw new ProblemError('conflict');
    return 'unchanged';
  }
  if (!configured) throw new ProblemError('dependency_unavailable');
  if (input.parentId !== null) {
    const parent = await findFile(db, owner, input.parentId);
    if (
      parent?.state !== 'complete' ||
      parent.kind !== input.kind ||
      parent.profileId !== input.profileId ||
      parent.nativeScope !== input.nativeScope ||
      parent.worldId !== input.worldId
    )
      throw new ProblemError('conflict');
  }

  // The generation serializes competing reservations. The owner usage trigger
  // checks both file and byte budgets inside this transaction.
  const key = [owner.route, owner.id, input.snapshotId];
  await declareFileHistory(db, owner, true);
  const reserved = (await db.query<{ generation: number }>(reserve.sql, key)).rows[0];
  if (!reserved) throw new ProblemError('conflict');
  const values = { ...owner, ...input, bytes: BigInt(input.bytes), now, generation: reserved.generation };
  await db.query(create.sql, nativeQueryValues(create, values));
  return 'changed';
}

function digest(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}

export async function downloadChunk(db: Db, owner: Owner, id: string, index: number, retry = false) {
  const input = { ...owner, snapshot: id, index, retry };
  const chunk = (await db.query<HeldChunk>(readChunk.sql, nativeQueryValues(readChunk, input))).rows[0];
  if (!chunk) throw new ProblemError('not_found');
  return chunk;
}

function inspect(file: Locked | undefined, index: number, chunk: Chunk) {
  if (!file) throw new ProblemError('not_found');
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
  if (index < file.next_chunk) return;
  if (file.state !== 'uploading') throw new ProblemError('conflict');
  const hash = new ArchiveHash(index, file.hash_state, chunkBytes);
  hash.update(payload);
  const last = remaining <= chunkBytes;
  if (last && Buffer.from(hash.digest()).toString('hex') !== file.sha256)
    throw new ProblemError('private_file_integrity');
  return { payload, checkpoint: last ? null : hash.checkpoint() };
}

/** Reject wrong-length, out-of-order or corrupt writes before allocating any storage. */
export async function prepareChunk(db: Db, owner: Owner, id: string, index: number, chunk: Chunk) {
  const key = { ...owner, snapshot: id };
  const file = (await db.query<Locked>(progress.sql, nativeQueryValues(progress, key))).rows[0];
  return inspect(file, index, chunk)?.payload;
}

export async function uploadChunk(
  db: Db,
  owner: Owner,
  id: string,
  index: number,
  chunk: Chunk,
  held: HeldChunk | undefined,
): Promise<Change> {
  const file = (await db.query<Locked>(lock.sql, [owner.route, owner.id, id])).rows[0];
  const part = inspect(file, index, chunk);
  if (!part) {
    const previous = await downloadChunk(db, owner, id, index, true);
    if (previous.sha256 !== chunk.sha256) throw new ProblemError('conflict');
    return 'unchanged';
  }
  if (!held || held.sha256 !== chunk.sha256) throw new ProblemError('conflict');
  await claimChunk(db, owner.id, held);
  await declareFileHistory(db, owner, true);
  const values = { ...owner, snapshot: id, index, sha256: held.sha256, object: held.id, checkpoint: part.checkpoint };
  await db.query(append.sql, nativeQueryValues(append, values));
  return 'changed';
}

export async function completeFile(db: Db, owner: Owner, id: string): Promise<Change> {
  const key = [owner.route, owner.id, id];
  const file = (await db.query<Locked>(lock.sql, key)).rows[0];
  if (!file) throw new ProblemError('not_found');
  if (file.state === 'complete') return 'unchanged';
  if (file.next_chunk !== Math.ceil(Number(file.size_bytes) / chunkBytes) || file.hash_state !== null)
    throw new ProblemError('conflict');
  await declareFileHistory(db, owner, true);
  await db.query(complete.sql, key);
  return 'changed';
}

// A partial transfer retains its exact upload checkpoint. Withdrawal never
// reads, rewrites or discards archive bytes, even for the largest snapshot.
export async function retireFile(db: Db, owner: Owner, id: string): Promise<Change> {
  const key = [owner.route, owner.id, id];
  if (!(await db.query(trash.sql, key)).rowCount) return 'unchanged';
  await declareFileHistory(db, owner, true);
  await registerTrash(db, { route: owner.route, ownerId: owner.id, kind: 'private_file', id });
  return 'changed';
}

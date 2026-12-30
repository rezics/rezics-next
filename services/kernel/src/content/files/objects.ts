import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { newId, routeOf } from '../../route/route.ts';
import { withWritableNoticeRoute } from '../notices.ts';
import download from './record-download.sql';
import stage from './stage-object.sql';
import claim from './claim-object.sql';

export type FileStore = {
  put(key: string, bytes: Uint8Array): Promise<void>;
  read(key: string, size: number, sha256: string): Promise<Uint8Array>;
  remove(key: string): Promise<void>;
};
export type HeldChunk = Readonly<{ id: string; sha256: string; size: number }>;
export const fileChunkBytes = 1024 * 1024;

function ownerRoute(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('invalid_request');
  return route;
}

export function chunkKey(id: string) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))
    throw new RangeError('Invalid file object ID');
  return 'f/' + id.slice(-2) + '/' + id;
}

function failStorage(): never {
  throw new ProblemError('dependency_unavailable', { headers: { 'retry-after': '1' } });
}

/** The caller has already checked the file and write grant. Reserve an opaque key
 * outside their transaction, then verify the same write again before claiming.
 * Every failed attempt, including unknown provider outcomes, has a durable expiry. */
export async function stageChunk(
  pool: Pool,
  store: FileStore | undefined,
  ownerId: string,
  bytes: Uint8Array,
  deadline: number,
): Promise<HeldChunk> {
  if (!store) failStorage();
  if (!bytes.length || bytes.length > fileChunkBytes) throw new ProblemError('content_too_large');
  const route = ownerRoute(ownerId);
  const held = { id: newId(route), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const expires = Math.min(deadline, Date.now() + 60_000);
  await withWritableNoticeRoute(
    pool,
    route,
    async (db) => {
      const result = await db.query(stage.sql, nativeQueryValues(stage, { ...held, route, owner: ownerId }));
      if (result.rowCount !== 1) throw new ProblemError('forbidden');
    },
    expires,
  );
  if (Date.now() >= expires) failStorage();
  try {
    await store.put(chunkKey(held.id), bytes);
  } catch {
    failStorage();
  }
  return held;
}

/** Call in the same transaction that inserts the consumer's object_id. A Drive
 * transfer keeps the object with the retained version. Its purge takes the
 * account from the final custodian on drive_part at deletion time. */
export async function claimChunk(db: Pick<PoolClient, 'query'>, ownerId: string, held: HeldChunk, scope?: 'drive') {
  const input = { ...held, owner: ownerId, route: ownerRoute(ownerId), transferable: scope === 'drive' };
  if ((await db.query(claim.sql, nativeQueryValues(claim, input))).rowCount !== 1) throw new ProblemError('conflict');
}

export async function fetchChunk(store: FileStore | undefined, held: HeldChunk): Promise<Uint8Array> {
  if (!store || held.size < 1 || held.size > fileChunkBytes || !Number.isInteger(held.size)) failStorage();
  let data;
  try {
    data = await store.read(chunkKey(held.id), held.size, held.sha256);
  } catch {
    failStorage();
  }
  if (data.byteLength !== held.size || createHash('sha256').update(data).digest('hex') !== held.sha256)
    throw new ProblemError('private_file_integrity');
  return data;
}

/** Count admitted resource bytes after access checks, never provider retries. */
export async function recordDownload(
  pool: Pool,
  category: 'save' | 'music' | 'video' | 'drive' | 'game' | 'model' | 'package',
  id: string,
  size: number,
  deadline: number,
) {
  const route = ownerRoute(id);
  await withWritableNoticeRoute(
    pool,
    route,
    async (db) => {
      await db.query(download.sql, nativeQueryValues(download, { category, route, size }));
    },
    deadline,
  );
}

export function quotaError(error: unknown): never {
  if (error instanceof Error && 'code' in error && error.code === 'RZ413') throw new ProblemError('content_too_large');
  throw error;
}

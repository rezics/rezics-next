import type { Pool } from 'pg';
import {
  INTERACTIVE_CHUNK_BYTES,
  type InteractiveRequest,
  type InteractiveUpload,
} from '@rezics/operations/interactive-post';
import type { InteractiveWebManifest } from '@rezics/interactive-web';
import type { CommandTransaction } from '../../../command/command.ts';
import { ProblemError } from '../../../http/problem-error.ts';
import { query } from '../../video/database.ts';
import { missing, route, unavailable } from '../../video/model.ts';
import { interactiveObjectKey, sha256, type InteractiveStore } from './store.ts';
import get from './package.sql';
import lock from './lock.sql';
import parts from './parts.sql';

export type ObjectDependencies = { pool: Pool; interactiveStore?: InteractiveStore | undefined };
type Begin = { op: 'begin'; input: InteractiveRequest['begin'] & { threadId: string } };
export type Append = { op: 'append'; input: InteractiveRequest['append'] };
export type Seal = { op: 'seal'; input: InteractiveRequest['seal'] };
export type InteractiveObjectCommand = Begin | Append | Seal | { op: 'cancel'; input: InteractiveRequest['cancel'] };
export type PreparedInteractiveObject = {
  id: string;
  object_id: string;
  part_index: number;
  byte_count: number;
  sha256: string;
  manifest?: InteractiveWebManifest;
};
export type Package = {
  package_version_id: string;
  owner_id: string;
  thread_id: string;
  target: InteractiveUpload['target'];
  post_id: string | null;
  state: InteractiveUpload['state'];
  next_index: number;
  source_bytes: number;
  source_sha256: string;
  output_bytes: number;
  output_sha256: string;
  expires_at: Date | null;
};
export type Part = { part_index: number; object_id: string; byte_count: number; sha256: string };

export function upload(row: Package): InteractiveUpload {
  return {
    packageVersionId: row.package_version_id,
    threadId: row.thread_id,
    target: row.target,
    state: row.state,
    nextIndex: row.next_index,
    source: { byteCount: row.source_bytes, sha256: row.source_sha256 },
    output: { byteCount: row.output_bytes, sha256: row.output_sha256 },
    expiresAt: row.expires_at?.toISOString() ?? null,
  };
}

export async function getPackage(db: CommandTransaction, id: string, owner?: string, forUpdate = false) {
  const row = (await query<Package>(db)(forUpdate ? lock : get, { route: route(id), id })).rows[0];
  if (!row || (owner !== undefined && row.owner_id !== owner)) missing();
  return row;
}

export function expectedSize(row: Package, index: number) {
  return Math.min(INTERACTIVE_CHUNK_BYTES, row.source_bytes - index * INTERACTIVE_CHUNK_BYTES);
}

export async function readParts(db: CommandTransaction, row: Package, first: number, take: number) {
  const id = row.package_version_id;
  const { rows } = await query<Part>(db)(parts, { route: route(id), id, owner: row.owner_id, first_part: first, take });
  if (
    rows.length !== take ||
    rows.some((part, i) => part.part_index !== first + i || part.byte_count !== expectedSize(row, first + i))
  )
    unavailable();
  return rows;
}

/** Verify even when using an injected provider. No database checkout spans network IO. */
export async function fetchPart(deps: ObjectDependencies, part: Part, deadline: number) {
  if (!deps.interactiveStore || Date.now() >= deadline) unavailable();
  let bytes: Uint8Array;
  try {
    bytes = await deps.interactiveStore.read(
      interactiveObjectKey(part.object_id, part.part_index),
      part.byte_count,
      part.sha256,
    );
  } catch {
    unavailable();
  }
  if (bytes.byteLength !== part.byte_count || sha256(bytes) !== part.sha256)
    throw new ProblemError('private_file_integrity');
  return bytes;
}

export function intent(owner: string, prepared: PreparedInteractiveObject) {
  const { id, object_id, part_index, byte_count, sha256 } = prepared;
  return { route: route(id), id, owner, object_id, part_index, byte_count, sha256 };
}

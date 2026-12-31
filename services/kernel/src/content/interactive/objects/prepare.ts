import { INTERACTIVE_CHUNK_BYTES } from '@rezics/operations/interactive-post';
import { buildInteractiveWeb, InteractiveWebError, type InteractiveWebManifest } from '@rezics/interactive-web';
import type { CommandTransaction } from '../../../command/command.ts';
import { ProblemError } from '../../../http/problem-error.ts';
import { newId } from '../../../route/route.ts';
import { quotaError } from '../../files/policy.ts';
import { withWritableNoticeRoute } from '../../notices.ts';
import { epoch, query, read, requireVideoHomes } from '../../video/database.ts';
import { conflict, denied, invalid, route, unavailable } from '../../video/model.ts';
import {
  expectedSize,
  fetchPart,
  getPackage,
  intent,
  readParts,
  type Append,
  type ObjectDependencies,
  type Package,
  type Part,
  type PreparedInteractiveObject,
  type Seal,
} from './model.ts';
import { interactiveObjectKey, runtimeSlot, sha256 } from './store.ts';
import stage from './stage.sql';

type Write = Append | Seal;
function decode(command: Append) {
  const { base64, index, sha256: expected } = command.input;
  if (!Number.isInteger(index) || index < 0 || index > 16 || base64.length > 4 * Math.ceil(INTERACTIVE_CHUNK_BYTES / 3))
    invalid();
  const bytes = Buffer.from(base64, 'base64');
  if (
    !bytes.length ||
    bytes.length > INTERACTIVE_CHUNK_BYTES ||
    bytes.toString('base64') !== base64 ||
    sha256(bytes) !== expected
  )
    invalid('Invalid source part or digest');
  return bytes;
}

/** Idempotent retries also work after another request has advanced or sealed
 * the package. A retry must identify exactly the already committed part. */
export async function needsObject(db: CommandTransaction, row: Package, command: Write) {
  if (row.state === 'cancelled') conflict();
  if (command.op === 'seal') {
    if (row.next_index !== Math.ceil(row.source_bytes / INTERACTIVE_CHUNK_BYTES))
      conflict('Upload the remaining parts first');
    return row.state !== 'sealed';
  }
  const { index, sha256: digest } = command.input;
  if (index > row.next_index || expectedSize(row, index) <= 0) conflict('Unexpected source part');
  if (index === row.next_index) return true;
  const [held] = await readParts(db, row, index, 1);
  if (held!.sha256 !== digest) conflict('Source part already committed with another digest');
  return false;
}

async function rebuild(deps: ObjectDependencies, row: Package, parts: Part[], deadline: number) {
  const zip = new Uint8Array(row.source_bytes);
  for (let i = 0; i < parts.length; i += 3) {
    const batch = parts.slice(i, i + 3);
    await Promise.all(
      batch.map(async (part) => {
        const bytes = await fetchPart(deps, part, deadline);
        zip.set(bytes, part.part_index * INTERACTIVE_CHUNK_BYTES);
      }),
    );
  }
  if (sha256(zip) !== row.source_sha256) invalid('Source archive does not match the reservation');
  if (Date.now() >= deadline) unavailable();
  const { output, manifest } = await buildInteractiveWeb({ zip }).catch((error: unknown) => {
    if (error instanceof InteractiveWebError) invalid('Invalid interactive package (' + error.code + ')');
    throw error;
  });
  if (
    manifest.source.sha256 !== row.source_sha256 ||
    manifest.source.byteCount !== row.source_bytes ||
    manifest.output.sha256 !== row.output_sha256 ||
    manifest.output.byteCount !== row.output_bytes
  )
    invalid('The canonical source or rebuilt output differs from the reservation');
  return { bytes: output, manifest };
}

/** Persist the provider intent independently. The package lock is released
 * before writing bytes. A crash or losing a concurrent claim leaves a due key. */
async function stageObject(
  deps: ObjectDependencies,
  owner: string,
  command: Write,
  bytes: Uint8Array,
  deadline: number,
  manifest?: InteractiveWebManifest,
) {
  const id = command.input.packageVersionId;
  const home = route(id);
  const prepared: PreparedInteractiveObject = {
    id,
    object_id: newId(home),
    part_index: command.op === 'append' ? command.input.index : runtimeSlot,
    byte_count: bytes.byteLength,
    sha256: sha256(bytes),
    ...(manifest ? { manifest } : {}),
  };
  const expires = Math.min(deadline, Date.now() + 60_000);
  const staged = await withWritableNoticeRoute(
    deps.pool,
    home,
    async (db) => {
      await requireVideoHomes(db, owner, id);
      const row = await getPackage(db, id, owner, true);
      if (!(await needsObject(db, row, command))) return false;
      if (command.op === 'append' && bytes.byteLength !== expectedSize(row, command.input.index))
        invalid('Wrong source part size');
      if (!deps.interactiveStore) unavailable();
      const result = await query(db)(stage, { ...intent(owner, prepared), owner_route: route(owner) });
      if (result.rowCount !== 1) denied();
      return true;
    },
    expires,
  ).catch(quotaError);
  if (!staged) return;
  if (!deps.interactiveStore || Date.now() >= expires) unavailable();
  try {
    await deps.interactiveStore.put(interactiveObjectKey(prepared.object_id, prepared.part_index), bytes);
  } catch {
    unavailable();
  }
  // Source is read back in full at seal time. Check the output before making
  // either digest reviewable, even after a provider returned success.
  if (manifest) await fetchPart(deps, prepared, deadline);
  return prepared;
}

let building = 0;
export async function prepareInteractiveObject(
  deps: ObjectDependencies,
  owner: string,
  command: Write,
  deadline: number,
): Promise<PreparedInteractiveObject | undefined> {
  const id = command.input.packageVersionId;
  if (command.op === 'append') return stageObject(deps, owner, command, decode(command), deadline);
  const selected = await read(deps.pool, deadline, async (db) => {
    await epoch(db, id);
    const row = await getPackage(db, id, owner);
    if (!(await needsObject(db, row, command))) return;
    return { row, parts: await readParts(db, row, 0, row.next_index) };
  });
  if (!selected) return;
  // Do not queue large archives in process memory under concurrent requests.
  if (building >= 2) throw new ProblemError('rate_limited', { headers: { 'retry-after': '1' } });
  building++;
  try {
    const { bytes, manifest } = await rebuild(deps, selected.row, selected.parts, deadline);
    return await stageObject(deps, owner, command, bytes, deadline, manifest);
  } finally {
    building--;
  }
}

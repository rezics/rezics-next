import { MAX_INTERACTIVE_OUTPUT_BYTES, MAX_INTERACTIVE_SOURCE_BYTES } from '@rezics/interactive-web';
import type { CommandTransaction } from '../../../command/command.ts';
import { jsonObjectParameter } from '../../../database/json.ts';
import { newId } from '../../../route/route.ts';
import { query } from '../../video/database.ts';
import { conflict, invalid, route } from '../../video/model.ts';
import {
  expectedSize,
  getPackage,
  intent,
  type InteractiveObjectCommand,
  type PreparedInteractiveObject,
} from './model.ts';
import { needsObject } from './prepare.ts';
import { interactiveObjectKey, runtimeSlot } from './store.ts';
import insert from './insert.sql';
import advance from './advance.sql';
import seal from './seal.sql';
import cancel from './cancel.sql';
import claim from './claim.sql';

function checkDigest(value: { byteCount: number; sha256: string }, max: number) {
  if (
    !Number.isInteger(value.byteCount) ||
    value.byteCount < 1 ||
    value.byteCount > max ||
    !/^[0-9a-f]{64}$/.test(value.sha256)
  )
    invalid();
}

/** The outer command checks the active actor, erasure fence and destination
 * on this same transaction. No object write is made inside a command retry. */
export async function changeInteractiveObject(
  db: CommandTransaction,
  owner: string,
  command: InteractiveObjectCommand,
  at: string,
  prepared?: PreparedInteractiveObject,
): Promise<string> {
  if (command.op === 'begin') {
    const { target, threadId: thread, source, output } = command.input;
    checkDigest(source, MAX_INTERACTIVE_SOURCE_BYTES);
    checkDigest(output, MAX_INTERACTIVE_OUTPUT_BYTES);
    const home = route(thread);
    const id = newId(home);
    await query(db)(insert, {
      route: home,
      id,
      owner,
      thread,
      target: jsonObjectParameter(target),
      at,
      source_bytes: source.byteCount,
      source_sha256: source.sha256,
      output_bytes: output.byteCount,
      output_sha256: output.sha256,
    });
    return id;
  }
  const id = command.input.packageVersionId;
  const key = { route: route(id), id };
  const row = await getPackage(db, id, owner, true);
  if (command.op === 'cancel') {
    if (row.state === 'cancelled') return id;
    if (row.post_id || row.expires_at === null || (await query(db)(cancel, key)).rowCount !== 1)
      conflict('This version is held by a Post or review');
    return id;
  }
  if (!(await needsObject(db, row, command))) return id;
  if (!prepared || prepared.id !== id) conflict();
  if (command.op === 'append') {
    const index = command.input.index;
    if (
      prepared.part_index !== index ||
      prepared.byte_count !== expectedSize(row, index) ||
      prepared.sha256 !== command.input.sha256
    )
      conflict();
    if ((await query(db)(claim, intent(owner, prepared))).rowCount !== 1) conflict();
    if ((await query(db)(advance, { ...key, part_index: index })).rowCount !== 1) conflict();
  } else {
    const { manifest } = prepared;
    if (
      !manifest ||
      prepared.part_index !== runtimeSlot ||
      prepared.byte_count !== row.output_bytes ||
      prepared.sha256 !== row.output_sha256 ||
      manifest.source.sha256 !== row.source_sha256 ||
      manifest.output.sha256 !== row.output_sha256
    )
      conflict();
    if ((await query(db)(claim, intent(owner, prepared))).rowCount !== 1) conflict();
    const result = await query(db)(seal, {
      ...key,
      output_key: interactiveObjectKey(prepared.object_id, runtimeSlot),
      script_hashes: manifest.scriptHashes,
      style_hashes: manifest.styleHashes,
      manifest: jsonObjectParameter(manifest),
    });
    if (result.rowCount !== 1) conflict();
  }
  return id;
}

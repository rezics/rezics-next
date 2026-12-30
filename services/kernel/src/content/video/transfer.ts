import {
  videoPartMediaType,
  videoPartName,
  type VideoPart,
  type VideoOperationRequest,
  type VideoOperationResponse,
} from '@rezics/definitions/video';
import type { AccountActor } from '../../request/access.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { jsonArrayParameter } from '../../database/json.ts';
import { decodeCursor, encodeCursor } from '../../tokens/cursor.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { videoKey } from './storage/index.ts';
import { epoch, getSubmission, query, read } from './database.ts';
import {
  conflict,
  invalid,
  missing,
  partValue,
  trackOf,
  unavailable,
  type Part,
  type Submission,
  type VideoDependencies,
} from './model.ts';
import { assertOwner, checkCapacity, checkPart, requireTransfer } from './rules.ts';
import { canReadVideoScope, requireHostedMedia } from './authority.ts';
import reserve from './reserve.sql';
import charge from './charge.sql';
import quota from './quota.sql';
import slots from './slots.sql';
import inventory from './inventory.sql';
import confirm from './confirm.sql';

function same(row: Part, part: VideoPart) {
  return (
    row.byte_count === part.byteCount &&
    row.sha256 === part.sha256 &&
    row.track_id === part.trackId &&
    row.part_index === part.index
  );
}

function describe(s: Submission, parts: VideoPart[]) {
  if (!parts.length || parts.length > 32) invalid();
  const items = parts.map((part) => {
    const object = checkPart(s, part);
    return { part, name: videoPartName(object), mediaType: videoPartMediaType(object) };
  });
  if (new Set(items.map((item) => item.name)).size !== parts.length) invalid('Duplicate video part');
  return items;
}

async function reserved(db: CommandTransaction, s: Submission, parts: VideoPart[]) {
  const requested = describe(s, parts);
  const rows = (await query<Part>(db)(slots, { id: s.id, names: requested.map((p) => p.name) })).rows;
  const byName = new Map(rows.map((row) => [row.name, row]));
  return requested.map(({ part, name, mediaType }) => {
    const row = byName.get(name);
    if (!row || !same(row, part)) conflict('A video slot is immutable');
    return { part, url: '/media/video/upload/' + s.id + '/' + name, mediaType, confirmed: row.etag !== null };
  });
}

/** The submission lock orders budget changes, seal, cancellation and completion. */
export async function reserveVideo(db: CommandTransaction, s: Submission, parts: VideoPart[]) {
  const data = describe(s, parts).map(({ part, name }) => ({
    idx: part.index,
    track_id: part.trackId,
    name,
    byte_count: part.byteCount,
    sha256: part.sha256,
  }));
  const inserted = (await query<{ byte_count: number }>(db)(reserve, { id: s.id, parts: jsonArrayParameter(data) }))
    .rows;
  await reserved(db, s, parts);
  if (!inserted.length) return false;
  const amount = inserted.reduce((total, row) => total + row.byte_count, 0);
  checkCapacity(s, inserted.length, amount);
  if (!(await query(db)(quota, { owner: s.owner_id!, amount })).rowCount)
    conflict('Account video storage quota exceeded');
  await query(db)(charge, { route: s.route, id: s.id, parts: inserted.length, amount });
  return true;
}

async function uploadRead<T>(
  deps: VideoDependencies,
  actor: AccountActor,
  id: string,
  deadline: number,
  fn: (db: CommandTransaction, s: Submission) => Promise<T>,
  active = true,
) {
  await requireHostedMedia(deps, actor, 'video:upload', deadline);
  const s = await read(deps.pool, deadline, (db) => getSubmission(db, id));
  assertOwner(s, actor.accountId);
  if (s.state === 'erased') missing();
  if (active) requireTransfer(s, deps.clock().getTime());
  if (!(await canReadVideoScope(deps, actor, s.draft, deadline))) missing();
  if (s.plan?.tracks.some((t) => t.kind === 'master')) await requireHostedMedia(deps, actor, 'video:master', deadline);
  return read(deps.pool, deadline, async (db) => {
    const latest = await getSubmission(db, id);
    if (latest.revision !== s.revision || latest.owner_id !== s.owner_id) conflict();
    if (active) requireTransfer(latest, deps.clock().getTime());
    return fn(db, latest);
  });
}

export function reservationReadback(
  deps: VideoDependencies,
  actor: AccountActor,
  body: VideoOperationRequest['reserve'],
  deadline: number,
): Promise<VideoOperationResponse['reserve']> {
  return uploadRead(deps, actor, body.id, deadline, async (db, s) => ({ slots: await reserved(db, s, body.parts) }));
}

export function inventoryPage(
  deps: VideoDependencies,
  actor: AccountActor,
  body: VideoOperationRequest['inventory'],
  deadline: number,
): Promise<VideoOperationResponse['inventory']> {
  return uploadRead(
    deps,
    actor,
    body.id,
    deadline,
    async (db, s) => {
      const partitionEpoch = await epoch(db, body.id);
      const binding = {
        operation: 'video.inventory',
        parameters: {
          id: body.id,
          account: actor.accountId,
          client: actor.clientId,
          principal: actor.requestedBy,
          auth: actor.authnEpoch,
        },
      };
      const now = deps.clock().getTime();
      let idx = -1,
        track = 0;
      if (body.cursor) {
        const decoded = decodeCursor(deps.tokens, binding, body.cursor, now);
        if (
          !decoded.ok ||
          decoded.epoch !== partitionEpoch ||
          decoded.after.length !== 2 ||
          typeof decoded.after[0] !== 'number' ||
          typeof decoded.after[1] !== 'number'
        )
          throw new ProblemError('invalid_cursor');
        idx = decoded.after[0];
        track = decoded.after[1];
      }
      const rows = (await query<Part>(db)(inventory, { id: s.id, idx, track })).rows;
      const items = rows.slice(0, 128).map((row) => ({ ...partValue(row), confirmed: row.etag !== null }));
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          rows.length > 128 && last
            ? encodeCursor(deps.tokens, binding, { epoch: partitionEpoch, after: [last.index, last.trackId] }, now)
            : null,
      };
    },
    false,
  );
}

async function slot(db: CommandTransaction, id: string, name: string) {
  return (await query<Part>(db)(slots, { id, names: [name] })).rows[0] ?? missing();
}

export function uploadAdmission(
  deps: VideoDependencies,
  actor: AccountActor,
  body: VideoOperationRequest['upload-admission'],
  deadline: number,
): Promise<VideoOperationResponse['upload-admission']> {
  return uploadRead(deps, actor, body.packageRevisionId, deadline, async (db, s) => {
    const row = await slot(db, s.id, body.name);
    return {
      key: videoKey(s.id, row.name),
      sha256: row.sha256,
      byteCount: row.byte_count,
      mediaType: videoPartMediaType({ kind: trackOf(s, row.track_id).kind, index: row.part_index }),
    };
  });
}

/** Never accept a browser's assertion that a PUT completed. No writer is held across HEAD. */
export async function verifyCompletion(
  deps: VideoDependencies,
  actor: AccountActor,
  body: VideoOperationRequest['confirm'],
  deadline: number,
) {
  if (!deps.storage) unavailable();
  const expected = await uploadAdmission(deps, actor, body, deadline);
  if (expected.byteCount !== body.byteCount || expected.sha256 !== body.sha256) conflict();
  const actual = await deps.storage.head(expected.key);
  if (
    !actual ||
    actual.byteCount !== expected.byteCount ||
    actual.etag !== body.etag ||
    actual.sha256 !== expected.sha256
  )
    conflict('Video object does not match the reservation');
}

export async function confirmVideo(db: CommandTransaction, s: Submission, input: VideoOperationRequest['confirm']) {
  const row = await slot(db, s.id, input.name);
  if (
    row.sha256 !== input.sha256 ||
    row.byte_count !== input.byteCount ||
    (row.etag !== null && row.etag !== input.etag)
  )
    conflict();
  if (row.etag !== null) return false;
  if (!(await query(db)(confirm, { id: s.id, route: s.route, name: row.name, etag: input.etag })).rowCount) conflict();
  return true;
}

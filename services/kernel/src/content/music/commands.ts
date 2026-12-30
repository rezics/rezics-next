import { registerTrash } from '../../command/trash.ts';
import {
  MUSIC_CHUNK_BYTES,
  type MusicRequest,
  type MusicSubmission,
  type MusicResponse,
} from '@rezics/operations/music';
import {
  AppliedCommandResponseError,
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import type { AccountActor } from '../../request/access.ts';
import { newId, partitionOf } from '../../route/route.ts';
import type { MusicVersion } from '../../semantic/music.ts';
import { lockKnowledgeRevisionAccounts, shareAccount } from '../access-port.ts';
import { lockErasureFence } from '../erasure-fence.ts';
import { fetchChunk, claimChunk, stageChunk, type HeldChunk } from '../files/objects.ts';
import { hostedMediaAuthorization, independentContributor, requireHostedMedia } from '../video/authority.ts';
import { query, read, requireVideoHomes, videoCoverage } from '../video/database.ts';
import {
  conflict,
  denied,
  invalid,
  missing,
  route,
  stale,
  unavailable,
  type RequestContext,
  type VideoDependencies,
} from '../video/model.ts';
import { readMusic, type Details } from './authority.ts';
import { getSubmission, present, readChunks, type Submission } from './database.ts';
import append from './append.sql';
import decide from './decide.sql';
import insert from './insert.sql';
import submit from './submit.sql';
import withdraw from './withdraw.sql';

type Write = 'create' | 'upload' | 'submit' | 'review' | 'withdraw';
type Command = { [K in Write]: { op: K; input: MusicRequest[K] } }[Write];

function draftOf(draft: MusicRequest['create']) {
  const { rightsConfirmed } = draft;
  if (!rightsConfirmed || draft.recordingId === draft.versionId) invalid();
  for (const value of [draft.title, draft.source, draft.attribution]) {
    if (!value || !value.isWellFormed() || value !== value.trim() || /[\p{Cc}\u2028\u2029]/u.test(value))
      invalid('Supply a public, single-line credit');
  }
  return draft;
}

function allowed(actor: AccountActor, item: Submission, op: Write) {
  if (op === 'review') {
    if (!independentContributor(actor, item)) denied();
  } else {
    if (item.owner_id !== actor.accountId) missing();
    if (op !== 'withdraw' && actor.requestedBy !== item.contributor_principal) denied();
  }
}

async function verify(
  deps: VideoDependencies,
  item: Submission,
  version: MusicVersion,
  deadline: number,
): Promise<Details> {
  const { draft, next_index: count } = item;
  if (count !== Math.ceil(draft.byteCount / MUSIC_CHUNK_BYTES)) conflict('Incomplete upload');
  async function* parts() {
    for (let index = 0; index < count;) {
      const page = await read(deps.pool, deadline, (db) => readChunks(db, item.id, index, 8));
      if (!page.length) conflict('Missing chunk');
      const parts = await Promise.all(page.map((row) => fetchChunk(deps.fileStore, row)));
      for (const [i, row] of page.entries()) {
        if (row.part_index !== index++) conflict('Out of order chunk');
        yield Buffer.from(parts[i]!);
      }
    }
  }
  const { inspectAudio } = await import('./audio.ts');
  const measured = await inspectAudio(parts(), draft);
  if (
    (version.sampleRate !== undefined && measured.sampleRate !== version.sampleRate) ||
    (version.channels !== undefined && measured.channels !== version.channels) ||
    (version.loopEndFrame !== undefined && version.loopEndFrame > Math.round(measured.duration * measured.sampleRate))
  )
    conflict('Version metadata does not match the file');
  const { bpm, loopMode, loopStartFrame, loopEndFrame } = version;
  return {
    ...measured,
    ...(bpm !== undefined ? { bpm } : {}),
    ...(loopMode ? { loopMode } : {}),
    ...(loopStartFrame !== undefined && loopEndFrame !== undefined ? { loopStartFrame, loopEndFrame } : {}),
  };
}

async function transition(
  db: CommandTransaction,
  actor: AccountActor,
  item: Submission,
  command: Exclude<Command, { op: 'create' }>,
  at: string,
  verified: Details | undefined,
  held: HeldChunk | undefined,
) {
  const { id, state, draft, next_index: next } = item;
  const target = { id, route: route(id) };
  if (command.op === 'upload') {
    const { index } = command.input;
    if (state !== 'uploading' || index !== next || !held) stale();
    await claimChunk(db, item.owner_id, held);
    await query(db)(append, { ...target, index, object: held.id, sha256: held.sha256, size: held.size });
  } else if (command.op === 'submit') {
    if (state !== 'uploading' || !verified) stale();
    await query(db)(submit, { ...target, details: jsonObjectParameter(verified) });
  } else if (command.op === 'review') {
    const { approve, sha256 } = command.input;
    if (state !== 'pending' || !item.details || sha256 !== draft.sha256) stale();
    if (approve) await videoCoverage(db);
    try {
      await query(db)(decide, {
        ...target,
        state: approve ? 'published' : 'rejected',
        at,
        reviewer: actor.accountId,
        principal: actor.requestedBy,
      });
    } catch (error) {
      if (error instanceof Error && 'constraint' in error && error.constraint === 'music_version')
        conflict('Withdraw the current file for this version before replacing it');
      throw error;
    }
  } else {
    await registerTrash(db, { route: target.route, ownerId: item.owner_id, kind: 'music_submission', id });
    await query(db)(withdraw, { ...target, at });
  }
}

/** Recheck the gate, role and current domain prerequisites before receipt replay.
 * Only the opaque submission ID survives in the receipt, never file or review data. */
export function changeMusic(
  deps: VideoDependencies,
  actor: AccountActor,
  command: Extract<Command, { op: 'withdraw' }>,
  context: RequestContext,
): Promise<MusicResponse['withdraw']>;
export function changeMusic(
  deps: VideoDependencies,
  actor: AccountActor,
  command: Exclude<Command, { op: 'withdraw' }>,
  context: RequestContext,
): Promise<MusicSubmission>;
export async function changeMusic(
  deps: VideoDependencies,
  actor: AccountActor,
  command: Command,
  context: RequestContext,
): Promise<MusicSubmission | MusicResponse['withdraw']> {
  const { deadline } = context;
  const review = command.op === 'review';
  const action = review ? 'music:review' : 'music:upload';
  const home = command.op === 'create' ? actor.accountId : command.input.id;
  const partition = partitionOf(route(home));
  const kind = 'content.music.' + command.op;
  let snapshot: Submission | undefined;
  let verified: Details | undefined;
  let held: HeldChunk | undefined;
  const authorization = hostedMediaAuthorization(deps, actor, action, partition, deadline, async (time) => {
    verified = undefined;
    // The withdrawal receipt contains no draft fields. A retry needs no private source lookup.
    if (command.op === 'withdraw') return true;
    if (command.op === 'upload') {
      snapshot = await read(deps.pool, deadline, (db) => getSubmission(db, home));
      allowed(actor, snapshot, command.op);
      if (snapshot.state === 'uploading' && command.input.index === snapshot.next_index) {
        const { index, base64 } = command.input;
        const length = Math.min(MUSIC_CHUNK_BYTES, snapshot.draft.byteCount - index * MUSIC_CHUNK_BYTES);
        const bytes = Buffer.from(base64, 'base64');
        if (length <= 0 || bytes.length !== length || bytes.toString('base64') !== base64) invalid('Invalid chunk');
        await requireHostedMedia(deps, actor, action, deadline, time);
        held ??= await stageChunk(deps.pool, deps.fileStore, snapshot.owner_id, bytes, deadline);
      }
      return true;
    }
    const selected = await readMusic(
      deps,
      actor,
      deadline,
      async (db, select) => {
        if (command.op === 'create') {
          const target = { owner_id: actor.accountId, draft: draftOf(command.input), details: null };
          return (await select([target])).has(target);
        }
        snapshot = await getSubmission(db, home);
        allowed(actor, snapshot, command.op);
        const version = (await select([snapshot])).get(snapshot);
        if (!version) return false;
        if (command.op === 'submit' && snapshot.state === 'uploading') return { item: snapshot, version };
        return true;
      },
      time,
    );
    if (typeof selected === 'boolean') return selected;
    await requireHostedMedia(deps, actor, action, deadline, time);
    verified = await verify(deps, selected.item, selected.version, deadline);
    return true;
  });

  const outcome = await runCommand<{ id: string }>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline,
      clock: deps.clock,
      authorization,
      receipt: { kind, key: context.idempotencyKey ?? invalid(), digest: requestDigest(kind, actor, command.input) },
    },
    async (db, { time }) => {
      const owner = snapshot?.owner_id ?? actor.accountId;
      const at = authoritativeTimeValue(time);
      await requireVideoHomes(db, actor.accountId, home);
      if ((await lockKnowledgeRevisionAccounts(db, actor.accountId, owner, route(owner))) !== 'active') missing();
      if (actor.requestedBy && actor.requestedBy !== actor.accountId) {
        await requireVideoHomes(db, actor.requestedBy, home);
        await shareAccount(db, actor.requestedBy);
      }
      const id = command.op === 'create' ? newId(route(owner)) : home;
      if (command.op === 'create') {
        const draft = draftOf(command.input);
        if (await lockErasureFence(db, owner)) denied();
        if (!deps.fileStore) unavailable();
        await query(db)(insert, {
          id,
          route: route(owner),
          owner,
          principal: actor.requestedBy,
          recording: draft.recordingId,
          version: draft.versionId,
          draft: jsonObjectParameter(draft),
          at,
        });
      } else {
        const current = await getSubmission(db, id, true);
        if (
          command.op !== 'withdraw' &&
          (!snapshot || current.state !== snapshot.state || current.next_index !== snapshot.next_index)
        )
          stale();
        allowed(actor, current, command.op);
        await transition(db, actor, current, command, at, verified, held);
      }
      return { value: { id }, events: [{ type: 'com.rezics.content.music.changed.v1', subject: id, data: {} }] };
    },
  );
  try {
    await requireHostedMedia(deps, actor, action, deadline);
    const { id } = outcome.value;
    if (command.op === 'withdraw') return { id, state: 'trashed' };
    if (review) {
      return await readMusic(deps, actor, deadline, async (db, select) => {
        const entry = await getSubmission(db, id);
        if (!independentContributor(actor, entry) || !(await select([entry])).has(entry)) missing();
        return present(entry);
      });
    }
    return await read(deps.pool, deadline, async (db) => {
      const entry = await getSubmission(db, id);
      if (entry.owner_id !== actor.accountId) missing();
      return present(entry);
    });
  } catch (error) {
    throw new AppliedCommandResponseError(error);
  }
}

import { createHash } from 'node:crypto';
import {
  DRIVE_CHUNK_BYTES,
  ENFORCED_QUOTA_CATEGORIES,
  type DriveAction,
  type DriveOperation,
  type DriveRequest,
  type DriveUpload,
} from '@rezics/operations/drive';
import {
  AppliedCommandResponseError,
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { jsonObjectParameter } from '../../database/json.ts';
import { ProblemError } from '../../http/problem-error.ts';
import type { AccountActor } from '../../request/access.ts';
import { newId, partitionOf } from '../../route/route.ts';
import { prepareSubjectStorageType } from '../../semantic/references.ts';
import { shareAccount } from '../access-port.ts';
import { lockErasureFence } from '../erasure-fence.ts';
import { hostedMediaAuthorization, requireHostedMedia } from '../video/authority.ts';
import { query, read, requireVideoHomes, videoCoverage } from '../video/database.ts';
import {
  conflict,
  denied,
  invalid,
  missing,
  route,
  type RequestContext,
  type VideoDependencies,
} from '../video/model.ts';
import { ArchiveHash } from './hash.ts';
import { claimChunk, fetchChunk, stageChunk, type HeldChunk } from './objects.ts';
import { chunkAt, copyPart, current, type DriveInput, type Read } from './reads.ts';
import { chargeHome, setChargePolicy } from './charges.ts';
import { repriceResource } from './repricing.ts';
import { setSubjectPolicy } from './subject.ts';
import append from './append.sql';
import begin from './begin.sql';
import decide from './decide.sql';
import edit from './edit.sql';
import finish from './finish.sql';
import offer from './offer.sql';
import progress from './progress.sql';
import policy from './set-policy.sql';

export type Write = Exclude<DriveOperation, Read>;
type Command = DriveInput<Write>;
type Prepared = { held: HeldChunk; bytes: Buffer };

function target(owner: string, { op, input }: Command) {
  if (
    'name' in input &&
    (input.name.trim() !== input.name ||
      input.name.normalize('NFC') !== input.name ||
      input.name === '.' ||
      input.name === '..' ||
      /[\/\\\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(input.name))
  )
    invalid('Invalid file name');
  if (
    op === 'share' &&
    input.expiresAt &&
    (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(input.expiresAt) ||
      !Number.isFinite(Date.parse(input.expiresAt)))
  )
    invalid();
  if (op === 'publish' && [input.credit, input.license, input.label].some((s) => !s.trim() || /\p{Cc}/u.test(s)))
    invalid();
  if (op === 'policy') {
    if (!input.settings) return input.accountId ?? invalid('A category default needs a policy');
    const { mode, limitBytes, limitFiles } = input.settings;
    if (input.category === 'gallery_pending' && (mode !== 'enforce' || limitBytes === null || limitFiles === null))
      invalid('Pending gallery uploads require both limits');
    if (mode === 'enforce' && !ENFORCED_QUOTA_CATEGORIES.some((value) => value === input.category))
      invalid('This category is measured only');
    if (mode !== 'observe' && limitBytes === null && limitFiles === null) invalid();
    return input.accountId ?? owner;
  }
  if (op === 'subjectPolicy') return input.subjectId ?? owner;
  if (op === 'chargePolicy' || op === 'reprice') return chargeHome(input, owner);
  if (op === 'begin') return input.replace?.id ?? input.parentId ?? owner;
  if (op === 'folder') return input.parentId ?? owner;
  return 'versionId' in input ? input.versionId : input.id;
}

async function addPart(
  db: CommandTransaction,
  actor: AccountActor,
  input: DriveRequest['append'],
  at: string,
  prepared: Prepared | undefined,
) {
  const { id, index } = input;
  const owner = actor.accountId;
  const row =
    (
      await query<{ size_bytes: string; next_index: number; sha256: string; hash_state: Buffer | null }>(db)(progress, {
        owner,
        id,
        at,
      })
    ).rows[0] ?? missing();
  let sha256: string;
  if ('sourceVersionId' in input) {
    await requireVideoHomes(db, owner, input.sourceVersionId);
    sha256 = (await copyPart(db, actor, at, input.sourceVersionId, index, Number(row.size_bytes), row.sha256)).sha256;
  } else sha256 = input.sha256;
  if (index < row.next_index) {
    if ((await chunkAt(db, id, index)).sha256 !== sha256) conflict();
    return;
  }
  const remaining = Number(row.size_bytes) - index * DRIVE_CHUNK_BYTES;
  if (
    !prepared ||
    prepared.held.sha256 !== sha256 ||
    index !== row.next_index ||
    Math.min(remaining, DRIVE_CHUNK_BYTES) !== prepared.bytes.length
  )
    conflict();
  const hash = new ArchiveHash(index, row.hash_state, DRIVE_CHUNK_BYTES);
  hash.update(prepared.bytes);
  const last = remaining <= DRIVE_CHUNK_BYTES;
  if (last && Buffer.from(hash.digest()).toString('hex') !== row.sha256) conflict('File checksum mismatch');
  await claimChunk(db, owner, prepared.held, 'drive');
  await query(db)(append, { id, index, object: prepared.held.id, checkpoint: last ? null : hash.checkpoint() });
}

async function apply(
  db: CommandTransaction,
  deps: VideoDependencies,
  actor: AccountActor,
  home: string,
  { op, input }: Command,
  at: string,
  prepared?: Prepared,
) {
  const owner = actor.accountId;
  const principal = actor.requestedBy ?? owner;
  const accounts = new Set([owner, principal]);
  if ('recipientId' in input) accounts.add(input.recipientId);
  if ((op === 'policy' || op === 'chargePolicy' || op === 'reprice') && input.accountId) accounts.add(input.accountId);
  const generation = await videoCoverage(db);
  for (const account of [...accounts].sort()) {
    await requireVideoHomes(db, account, home);
    await shareAccount(db, account);
    if (await lockErasureFence(db, account)) denied();
  }
  const data = jsonObjectParameter(op === 'append' ? {} : input);
  const run = query<{ id: string }>(db);
  const fresh = newId(route(home));
  switch (op) {
    case 'folder':
    case 'edit':
    case 'trash':
    case 'restore':
      return (await run(edit, { owner, op, data, fresh, at })).rows[0]!.id;
    case 'begin':
      return (await run(begin, { owner, principal, data, fresh, file: newId(route(home)), at })).rows[0]!.id;
    case 'append':
      await addPart(db, actor, input, at, prepared);
      return input.id;
    case 'cancel':
    case 'removeVersion':
    case 'complete':
      return (await run(finish, { owner, op, id: home, at })).rows[0]!.id;
    case 'share':
    case 'publish':
    case 'transfer':
      return (await run(offer, { owner, principal, op, data, fresh, at })).rows[0]!.id;
    case 'revoke':
    case 'decide':
    case 'review':
      return (await run(decide, { owner, principal, op, data, at })).rows[0]!.id;
    case 'policy':
      await query(db)(policy, {
        account: input.accountId,
        category: input.category,
        expected: input.expectedRevision,
        defaultRevision: input.expectedDefaultRevision,
        mode: input.settings?.mode ?? null,
        bytes: input.settings?.limitBytes?.toString() ?? null,
        files: input.settings?.limitFiles ?? null,
      });
      return fresh;
    case 'subjectPolicy':
      await setSubjectPolicy(db, input);
      return fresh;
    case 'chargePolicy':
      await setChargePolicy(db, owner, input);
      return fresh;
    case 'reprice':
      await repriceResource(db, deps, actor, input, generation);
      return fresh;
  }
}

export async function changeDrive(
  deps: VideoDependencies,
  actor: AccountActor,
  action: `drive:${DriveAction}`,
  command: Command,
  context: RequestContext,
) {
  const { op, input } = command;
  const { deadline } = context;
  const owner = actor.accountId;
  const home = target(owner, command);
  const partition = partitionOf(route(home));
  const kind = 'content.drive.' + op.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase());
  const publish = (op === 'folder' && input.project) || (op === 'publish' && input.anonymous);
  if (op === 'publish' && input.anonymous !== (action === 'drive:anonymous')) invalid();
  const checkSubject =
    op === 'subjectPolicy' && input.subjectId
      ? await prepareSubjectStorageType(deps, actor, input.subjectId, deadline)
      : null;
  let prepared: Prepared | undefined;
  const authorization = hostedMediaAuthorization(deps, actor, action, partition, deadline, async (time) => {
    if (publish) await requireHostedMedia(deps, actor, 'drive:publish', deadline, time);
    if (op === 'append') {
      const { id, index } = input;
      if (index >= 131072) invalid();
      await requireHostedMedia(deps, actor, action, deadline, time);
      if ('sourceVersionId' in input) await requireHostedMedia(deps, actor, 'drive:read', deadline, time);
      const upload = (await current(deps, actor, deadline, 'owner', 'status', id)) as DriveUpload;
      const size = Math.min(DRIVE_CHUNK_BYTES, upload.bytes - index * DRIVE_CHUNK_BYTES);
      if (index > upload.nextIndex || size <= 0) conflict();
      let bytes: Buffer;
      if ('sourceVersionId' in input) {
        if (index < upload.nextIndex || prepared) return true;
        const held = await read(deps.pool, deadline, async (db) => {
          await videoCoverage(db);
          return copyPart(
            db,
            actor,
            authoritativeTimeValue(time),
            input.sourceVersionId,
            index,
            upload.bytes,
            upload.sha256,
          );
        });
        bytes = Buffer.from(await fetchChunk(deps.fileStore, held));
        await requireHostedMedia(deps, actor, 'drive:read', deadline);
      } else {
        bytes = Buffer.from(input.base64, 'base64');
        if (
          !bytes.length ||
          bytes.length > DRIVE_CHUNK_BYTES ||
          bytes.toString('base64') !== input.base64 ||
          createHash('sha256').update(bytes).digest('hex') !== input.sha256
        )
          invalid('Invalid chunk');
      }
      if (bytes.length !== size) conflict();
      if (index === upload.nextIndex && !prepared)
        prepared = { bytes, held: await stageChunk(deps.pool, deps.fileStore, owner, bytes, deadline) };
    }
    return true;
  });
  const result = await runCommand<{ id: string }>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline,
      clock: deps.clock,
      authorization,
      receipt: { kind, key: context.idempotencyKey ?? invalid(), digest: requestDigest(kind, actor, input) },
    },
    async (db, { time }) => {
      if (op === 'begin' && !deps.fileStore) throw new ProblemError('dependency_unavailable');
      if (checkSubject && op === 'subjectPolicy' && (await checkSubject(db, time)) !== input.subjectType) missing();
      const id = await apply(db, deps, actor, home, command, authoritativeTimeValue(time), prepared);
      return { value: { id }, events: [{ type: 'com.rezics.content.drive.changed.v1', subject: id, data: {} }] };
    },
  );
  try {
    const { id } = result.value;
    await requireHostedMedia(deps, actor, action, deadline);
    if (publish) await requireHostedMedia(deps, actor, 'drive:publish', deadline);
    switch (op) {
      case 'append':
        return { nextIndex: input.index + 1 };
      case 'folder':
      case 'edit':
      case 'restore':
        return await current(deps, actor, deadline, 'owner', 'get', id);
      case 'share':
      case 'transfer':
      case 'publish':
        return await current(deps, actor, deadline, 'owner', 'link', id);
      case 'complete':
        return await current(deps, actor, deadline, 'owner', 'version', id);
      case 'begin':
        return await current(deps, actor, deadline, 'owner', 'status', id);
      default:
        return { done: true };
    }
  } catch (error) {
    throw new AppliedCommandResponseError(error);
  }
}

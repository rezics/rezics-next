import { createHash } from 'node:crypto';
import {
  videoDestinations,
  type VideoDraft,
  type VideoOperationRequest,
  type VideoRequest,
  type VideoTrackCount,
} from '@rezics/definitions/video';
import {
  authoritativeTimeValue,
  noEffect,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
  type CommandTransaction,
} from '../../command/command.ts';
import { requestDigest } from '../../command/request.ts';
import { jsonObjectParameter, jsonArrayParameter } from '../../database/json.ts';
import type { AccountActor } from '../../request/access.ts';
import { newId, partitionOf } from '../../route/route.ts';
import { lockKnowledgeRevisionAccounts, shareAccount } from '../access-port.ts';
import { lockErasureFence } from '../erasure-fence.ts';
import {
  canReadVideoScope,
  canReadVideoTarget,
  readVideoTarget,
  requireHostedMedia,
  hostedMediaAuthorization,
  independentContributor,
  type VideoAuthorityAction,
} from './authority.ts';
import { epoch, getCustody, getSubmission, query, read, requireVideoHomes, selectedSubmissions } from './database.ts';
import { prepareGalleryStorage, type GalleryCheck, type GalleryClass } from './gallery.ts';
import { retireVideo, trashVideo, scheduleVideo } from './lifecycle.ts';
import {
  DAY,
  MEDIA,
  conflict,
  denied,
  invalid,
  missing,
  route,
  stale,
  unavailable,
  type RequestContext,
  type Submission,
  type VideoDependencies,
} from './model.ts';
import { isOpen, moderateVideo, publishVideo, releasesFor, withdrawVideo, restrictWork } from './publication.ts';
import { rightsUnexpired } from './playback-selection.ts';
import { assertOwner, checkDraft, checkPlan, checkRights, requireTransfer, text } from './rules.ts';
import { confirmVideo, reserveVideo, verifyCompletion } from './transfer.ts';
import insert from './insert.sql';
import inflight from './inflight.sql';
import edit from './edit.sql';
import start from './start.sql';
import timeline from './timeline.sql';
import tails from './tails.sql';
import seal from './seal.sql';
import decision from './decision.sql';
import workDecision from './work-decision.sql';
import review from './review.sql';
import appeal from './appeal.sql';

const actions = {
  create: 'video:upload',
  edit: 'video:upload',
  start: 'video:upload',
  reserve: 'video:upload',
  confirm: 'video:upload',
  seal: 'video:upload',
  cancel: 'video:upload',
  trash: 'video:upload',
  appeal: 'video:upload',
  review: 'video:review',
  publish: 'video:publish',
  withdraw: 'video:publish',
  moderate: 'video:moderate',
  retire: 'video:moderate',
  restrict: 'video:moderate',
} as const satisfies Record<string, VideoAuthorityAction>;
type Op = keyof typeof actions;
export type VideoCommand = { [K in Op]: { op: K; input: VideoOperationRequest[K] } }[Op];
type Changed = { id: string; revision: number };
type Existing = Exclude<VideoCommand, { op: 'create' | 'restrict' }>;

function directorySubject(cmd: VideoCommand) {
  switch (cmd.op) {
    case 'publish':
    case 'withdraw':
    case 'moderate':
    case 'restrict':
      return cmd.input.subjectId;
  }
  return undefined;
}
async function auditWork(
  db: CommandTransaction,
  actor: AccountActor,
  subject: string,
  operation: Op,
  details: object,
  at: string,
) {
  await query(db)(workDecision, {
    id: newId(route(subject)),
    subject,
    actor: actor.accountId,
    principal: actor.requestedBy,
    operation,
    details: jsonObjectParameter(details),
    at,
  });
}

// A requested ID is a proposal to reuse that exact edit. Only an admitted
// external assertion or an already published cut can introduce it into a draft.
async function admitsCut(
  deps: VideoDependencies,
  actor: AccountActor,
  draft: VideoDraft,
  prior: Submission | undefined,
  deadline: number,
  time: AuthoritativeTime,
) {
  const { subjectId: subject, timelineId: requested, context } = draft;
  if (!subject || !requested) return false;
  const target = { subjectId: subject, context };
  if (prior?.subject_id === subject && prior.timeline_id === requested && prior.draft.context === context)
    return canReadVideoTarget(deps, actor, target, deadline, time);
  const disclosed = await readVideoTarget(deps, actor, target, deadline, time);
  if (!disclosed) return false;
  if (videoDestinations(disclosed.watch).some(({ statement }) => statement.timelineId === requested)) return true;
  return read(deps.pool, deadline, async (db) => {
    await epoch(db, subject);
    return !!(await query(db)(timeline, { subject, timeline: requested })).rowCount;
  });
}

async function createVideo(db: CommandTransaction, actor: AccountActor, draft: VideoDraft, at: string) {
  checkDraft(draft);
  const owner = actor.accountId;
  if (await lockErasureFence(db, owner)) denied();
  if ((await query(db)(inflight, { owner })).rows.length >= 8) conflict('Finish or cancel a pending video first');
  const home = route(owner),
    id = newId(home);
  const expires = new Date(Date.parse(at) + 7 * DAY).toISOString();
  await query(db)(insert, {
    id,
    route: home,
    owner,
    principal: actor.requestedBy,
    draft: jsonObjectParameter(draft),
    subject: draft.subjectId ?? null,
    timeline: draft.timelineId ?? newId(home),
    at,
    expires,
  });
  await scheduleVideo(db, { id, route: home }, 'expire', expires);
  return { id, revision: 1 };
}

async function sealSubmission(db: CommandTransaction, s: Submission, counts: VideoTrackCount[], at: string) {
  if (!s.plan || !s.subject_id) conflict('Choose the video work before sealing');
  if (s.reserved_parts !== s.confirmed_parts || s.reserved_bytes !== s.confirmed_bytes)
    conflict('Unconfirmed video slots remain');
  const state = checkPlan(s.plan, s.draft.rights, counts);
  const expected = new Map(counts.map((t) => [t.trackId, t.count]));
  const total = s.plan.tracks.reduce((n, t) => n + expected.get(t.id)! + (MEDIA.has(t.kind) ? 1 : 0), 0);
  if (total !== s.confirmed_parts) conflict('Incomplete video inventory');
  // A unique key and the lower bound at reservation make these last-index probes sufficient to prove continuity.
  const ends = (
    await query<{ track_id: number; part_index: number | null }>(db)(tails, { id: s.id, tracks: [...expected.keys()] })
  ).rows;
  if (ends.length !== counts.length || ends.some((row) => row.part_index !== expected.get(row.track_id)))
    conflict('Missing video tail');
  const hash = createHash('sha256')
    .update(JSON.stringify([s.id, s.subject_id, s.timeline_id, s.draft, s.plan, counts]))
    .digest('hex');
  await query(db)(seal, { id: s.id, route: s.route, at, counts: jsonArrayParameter(counts) });
  await scheduleVideo(db, s, 'verify', at, { state, hash, index: -1, track: 0 });
}

async function reviewVideo(
  db: CommandTransaction,
  actor: AccountActor,
  s: Submission,
  input: VideoRequest['review'],
  at: string,
  gallery?: GalleryClass,
) {
  if (
    s.state !== 'ready' ||
    s.digest !== input.digest ||
    s.suspended ||
    !s.subject_id ||
    !s.plan ||
    (s.review !== 'pending' && s.review !== 'appealed')
  )
    conflict();
  if (input.decision === 'approved') {
    if (s.draft.galleryStorage) {
      if (!gallery || !rightsUnexpired(s, Date.parse(at))) conflict('No current Gallery clearance');
      checkRights(s.plan, s.draft.rights);
    }
    // A reviewer attests to editorial equivalence. An existing cut can
    // rule out mismatches here. Publication also checks concurrent approvals.
    await requireVideoHomes(db, s.id, s.subject_id);
    const cut = (await query<{ duration_ms: number }>(db)(timeline, { subject: s.subject_id, timeline: s.timeline_id }))
      .rows[0];
    if (cut && cut.duration_ms !== s.plan.durationMs) conflict('A different edit needs a new timeline');
  }
  await query(db)(review, {
    id: s.id,
    route: s.route,
    decision: input.decision,
    gallery_type: gallery?.type ?? null,
    gallery_purpose: gallery?.purpose ?? null,
    reviewer: actor.accountId,
    at,
    reason: text(input.reason, 2000),
  });
}

async function change(
  db: CommandTransaction,
  actor: AccountActor,
  s: Submission,
  cmd: Existing,
  at: string,
  gallery?: GalleryClass,
) {
  const now = Date.parse(at);
  const { op, input } = cmd;
  if (actions[op] === 'video:upload') assertOwner(s, actor.accountId);
  if (s.state === 'erased') missing();
  const subject = directorySubject(cmd);
  if (subject && (s.subject_id !== subject || s.state !== 'ready')) missing();
  if ('revision' in input && input.revision !== s.revision) stale();
  if ((op === 'review' || op === 'appeal') && s.expires_at && s.expires_at.getTime() <= now)
    conflict('The Gallery review period has ended');
  if (op === 'reserve' || op === 'confirm' || op === 'seal') requireTransfer(s, now);
  if ((op === 'publish' || op === 'review') && !independentContributor(actor, s)) denied();
  if (op === 'confirm') return confirmVideo(db, s, input);
  if (op === 'reserve') return reserveVideo(db, s, input.parts);
  const key = { id: s.id, route: s.route, at };
  let result: object = {};
  switch (op) {
    case 'edit': {
      if ((s.state !== 'draft' && s.state !== 'uploading') || !s.expires_at || s.expires_at.getTime() <= now)
        conflict();
      checkDraft(input.draft);
      const before = s.draft.galleryStorage;
      const after = input.draft.galleryStorage;
      if (
        s.state !== 'draft' &&
        (before || after) &&
        (before?.subjectId !== after?.subjectId ||
          before?.statementId !== after?.statementId ||
          s.subject_id !== input.draft.subjectId)
      )
        conflict('The upload already has a storage destination');
      if (s.plan) checkRights(s.plan, input.draft.rights);
      const timelineId = input.draft.timelineId ?? newId(s.route);
      await query(db)(edit, {
        ...key,
        draft: jsonObjectParameter(input.draft),
        timeline: timelineId,
        subject: input.draft.subjectId ?? null,
      });
      break;
    }
    case 'start': {
      if (s.state !== 'draft' || !s.expires_at || s.expires_at.getTime() <= now) conflict();
      checkPlan(input.plan, s.draft.rights);
      const expires = new Date(now + DAY).toISOString();
      await query(db)(start, { ...key, principal: actor.requestedBy, plan: jsonObjectParameter(input.plan), expires });
      await scheduleVideo(db, s, 'expire', expires);
      break;
    }
    case 'seal':
      await sealSubmission(db, s, input.counts, at);
      break;
    case 'cancel':
      if (s.state === 'ready') conflict();
      await trashVideo(db, s, at);
      break;
    case 'trash':
      if (s.gallery_purpose || s.suspended || (await releasesFor(db, [s])).some((p) => isOpen(p, now)))
        conflict('A protected release still uses this package');
      await trashVideo(db, s, at);
      break;
    case 'retire':
      if (!s.gallery_purpose || s.state !== 'ready' || s.review !== 'approved' || s.subject_id !== input.subjectId)
        missing();
      if (s.digest !== input.digest) stale();
      if ((await releasesFor(db, [s])).some((p) => isOpen(p, now))) conflict('Withdraw the open releases first');
      text(input.reason, 2000);
      result = { galleryStorage: s.draft.galleryStorage, purpose: s.gallery_purpose };
      await retireVideo(db, s, at);
      break;
    case 'appeal':
      if (s.state !== 'ready' || s.review !== 'rejected' || s.appealed) conflict();
      await query(db)(appeal, { ...key, reason: text(input.reason, 2000) });
      break;
    case 'review':
      await reviewVideo(db, actor, s, input, at, gallery);
      break;
    case 'publish':
      if (s.draft.galleryStorage && (gallery?.type !== s.gallery_holder_type || gallery?.purpose !== s.gallery_purpose))
        conflict('The approved Gallery placement has changed');
      result = await publishVideo(db, s, input, at);
      break;
    case 'withdraw':
      await withdrawVideo(db, s, input, at);
      break;
    case 'moderate':
      await moderateVideo(db, s, input, at);
      break;
  }
  if (subject) await auditWork(db, actor, subject, op, { ...input, ...result }, at);
  else if (op === 'review' || op === 'appeal' || op === 'retire') {
    await query(db)(decision, {
      id: s.id,
      revision: s.revision + 1,
      actor: actor.accountId,
      principal: actor.requestedBy,
      operation: op,
      details: jsonObjectParameter({ ...input, ...result }),
      at,
    });
  }
  return true;
}

async function validateSelection(
  deps: VideoDependencies,
  actor: AccountActor,
  cmd: VideoCommand,
  prior: Submission | undefined,
  deadline: number,
  time: AuthoritativeTime,
  gallery: boolean,
) {
  if (cmd.op === 'restrict') return canReadVideoTarget(deps, actor, cmd.input, deadline, time);
  if (
    cmd.op === 'cancel' ||
    cmd.op === 'trash' ||
    cmd.op === 'withdraw' ||
    cmd.op === 'moderate' ||
    cmd.op === 'retire'
  )
    return true;
  const draft = cmd.op === 'create' ? cmd.input : cmd.op === 'edit' ? cmd.input.draft : prior?.draft;
  if (!draft || !draft.rights) return false;
  if (cmd.op !== 'appeal' && draft.rights.retainMaster && actions[cmd.op] === 'video:upload')
    await requireHostedMedia(deps, actor, 'video:master', deadline, time);
  if ((cmd.op === 'create' || cmd.op === 'edit') && draft.timelineId)
    return admitsCut(deps, actor, draft, prior, deadline, time);
  if (gallery) return true;
  if (cmd.op === 'publish') {
    if (!draft.subjectId) return false;
    return canReadVideoTarget(deps, actor, { ...cmd.input, subjectId: draft.subjectId }, deadline, time);
  }
  return draft.subjectId
    ? canReadVideoTarget(deps, actor, { context: draft.context, subjectId: draft.subjectId }, deadline, time)
    : canReadVideoScope(deps, actor, { context: draft.context }, deadline, time);
}

/** Receipts store only the non-disclosing key. Retries re-read the current result under today's grants. */
export async function changeVideo(
  deps: VideoDependencies,
  actor: AccountActor,
  cmd: VideoCommand,
  ctx: RequestContext,
): Promise<Changed> {
  const id =
    cmd.op === 'create' || cmd.op === 'restrict'
      ? undefined
      : cmd.op === 'confirm'
        ? cmd.input.packageRevisionId
        : cmd.input.id;
  if (cmd.op === 'confirm') await verifyCompletion(deps, actor, cmd.input, ctx.deadline);
  if ((cmd.op === 'start' || cmd.op === 'reserve') && !deps.storage) unavailable();
  const home = directorySubject(cmd) ?? id ?? actor.accountId;
  const partition = partitionOf(route(home));
  const kind = 'content.video.' + cmd.op;
  const action = actions[cmd.op];
  let snapshot: Submission | undefined;
  let checkGallery: GalleryCheck | undefined;
  const authorization = hostedMediaAuthorization(deps, actor, action, partition, ctx.deadline, async (time) => {
    checkGallery = undefined;
    if (id) {
      // A retry may confirm its opaque receipt after the draft has moved to Trash.
      // Fresh commands still lock an active submission below.
      snapshot = await read(deps.pool, ctx.deadline, async (db) => {
        if (cmd.op !== 'trash' && cmd.op !== 'cancel' && cmd.op !== 'retire') return getSubmission(db, id);
        const row = await getCustody(db, id);
        if (row.deleted_at || row.state === 'erased') return row;
        return (await selectedSubmissions(db, [row]))[0]!;
      });
      if (actions[cmd.op] === 'video:upload') assertOwner(snapshot, actor.accountId);
    }
    const draft = cmd.op === 'create' ? cmd.input : cmd.op === 'edit' ? cmd.input.draft : snapshot?.draft;
    if (
      draft?.galleryStorage &&
      (cmd.op === 'create' ||
        cmd.op === 'edit' ||
        cmd.op === 'start' ||
        cmd.op === 'seal' ||
        cmd.op === 'publish' ||
        (cmd.op === 'review' && cmd.input.decision === 'approved'))
    ) {
      if (cmd.op === 'publish' && (cmd.input.audience !== 'public' || cmd.input.realmId !== undefined))
        invalid('Gallery packages may only be released publicly on Global');
      checkGallery = await prepareGalleryStorage(deps, actor, draft, ctx.deadline, time);
    }
    return validateSelection(deps, actor, cmd, snapshot, ctx.deadline, time, !!checkGallery);
  });
  const outcome = await runCommand<Changed>(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition,
      deadline: ctx.deadline,
      clock: deps.clock,
      authorization,
      receipt: { kind, key: ctx.idempotencyKey ?? invalid(), digest: requestDigest(kind, actor, cmd.input) },
    },
    async (db, { time }) => {
      const at = authoritativeTimeValue(time);
      const owner = snapshot?.gallery_purpose ? actor.accountId : (snapshot?.owner_id ?? actor.accountId);
      await requireVideoHomes(db, owner, home);
      if ((await lockKnowledgeRevisionAccounts(db, actor.accountId, owner, route(owner))) !== 'active') missing();
      if (actor.requestedBy && actor.requestedBy !== actor.accountId) {
        await requireVideoHomes(db, actor.requestedBy, home);
        await shareAccount(db, actor.requestedBy);
      }
      let value: Changed;
      if (cmd.op === 'create') {
        await checkGallery?.(db, home);
        value = await createVideo(db, actor, cmd.input, at);
      } else if (cmd.op === 'restrict') {
        const revision = await restrictWork(db, cmd.input);
        await auditWork(db, actor, home, cmd.op, cmd.input, at);
        value = { id: home, revision };
      } else {
        const current = await getSubmission(db, id!, true);
        if (!snapshot || snapshot.revision !== current.revision || snapshot.owner_id !== current.owner_id) stale();
        if (cmd.op === 'review' && current.work_suspended) conflict('Video work suspended');
        const gallery = await checkGallery?.(db, home);
        const changed = await change(db, actor, current, cmd, at, gallery);
        const revision = current.revision + (cmd.op === 'reserve' || cmd.op === 'confirm' ? 0 : 1);
        value = { id: current.id, revision };
        if (!changed) return noEffect(value);
      }
      return {
        value,
        events: [{ type: 'com.rezics.content.video.changed.v1', subject: directorySubject(cmd) ?? value.id, data: {} }],
      };
    },
  );
  return outcome.value;
}

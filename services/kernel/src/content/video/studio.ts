import { limit, orderBy, sql, where } from 'reylo';
import { videoTerritoryMatches } from '@rezics/definitions/video';
import type {
  VideoAction,
  VideoCapabilities,
  VideoQueue,
  VideoRequest,
  VideoResponse,
  VideoSubmission,
} from '@rezics/definitions/video';
import type { AccountActor } from '../../request/access.ts';
import { readSnapshotPartitions } from '../../database/read-snapshot.ts';
import { partitionOf } from '../../route/route.ts';
import { activeContentActors } from '../access-port.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { canReadVideoTarget, canVideo, independentContributor, type VideoAuthorityAction } from './authority.ts';
import { epoch, getSubmission, query, read, selectedSubmissions, videoCoverage, type Custody } from './database.ts';
import { continuation, destination } from './locator.ts';
import {
  CONTRIBUTOR,
  denied,
  missing,
  route,
  type Grants,
  type Policy,
  type Release,
  type Submission,
  type VideoDependencies,
} from './model.ts';
import { rightsUnexpired } from './playback-selection.ts';
import { isOpen, releasesFor, releaseValue } from './publication.ts';
import list from './list.sql';
import parties from './decision-parties.sql';

const permissions: VideoAuthorityAction[] = [
  'video:upload',
  'video:review',
  'video:publish',
  'video:moderate',
  'video:master',
];
async function grantsFor(deps: VideoDependencies, actor: AccountActor, deadline: number): Promise<Grants> {
  const grants = new Set<VideoAuthorityAction>();
  for (const action of permissions) {
    if (actor.scopes.includes(action) && (await canVideo(deps, actor, action, deadline))) grants.add(action);
  }
  return grants;
}
function queuesFor(grants: Grants): VideoQueue[] {
  const queues: VideoQueue[] = [];
  if (grants.has('video:upload') || grants.has('video:master')) queues.push('mine');
  if (grants.has('video:review')) queues.push('review');
  if (grants.has('video:publish') || grants.has('video:moderate')) queues.push('managed');
  return queues;
}
export async function videoCapabilities(
  deps: VideoDependencies,
  actor: AccountActor,
  deadline: number,
): Promise<VideoCapabilities> {
  const grants = await grantsFor(deps, actor, deadline);
  const actions: VideoAction[] = [];
  if (grants.has('video:upload')) actions.push(...transferActions(CONTRIBUTOR, deps));
  if (grants.has('video:review')) actions.push('preview', 'review');
  if (grants.has('video:publish')) actions.push('publish', 'withdraw');
  if (grants.has('video:moderate')) actions.push('moderate', 'retire');
  if (grants.has('video:master')) actions.push('master');
  return { accountId: actor.accountId, actions, queues: queuesFor(grants) };
}

function transferActions(actions: VideoAction[], deps: VideoDependencies) {
  return deps.storage ? actions : actions.filter((a) => a !== 'start' && a !== 'upload');
}
type Entry = Submission & Policy;
function available(
  s: Entry,
  actor: AccountActor,
  grants: Grants,
  open: boolean,
  now: number,
  country?: string | null,
): VideoAction[] {
  const actions: VideoAction[] = [];
  const own = actor.accountId === s.owner_id;
  const independent = independentContributor(actor, s);
  const expired = s.expires_at !== null && s.expires_at.getTime() <= now;
  if (own && grants.has('video:upload')) {
    const mayRetain = !s.draft.rights.retainMaster || grants.has('video:master');
    if ((s.state === 'draft' || s.state === 'uploading') && !expired) {
      if (mayRetain || !s.plan) actions.push('edit');
      if (mayRetain && s.state === 'draft') actions.push('start');
      if (mayRetain && s.state === 'uploading') {
        actions.push('upload');
        if (s.subject_id && s.reserved_parts > 0 && s.confirmed_parts === s.reserved_parts) actions.push('seal');
      }
    }
    if (!s.gallery_purpose && !s.suspended && !open) actions.push('trash');
    if (s.state !== 'ready') actions.push('cancel');
    if (s.state === 'ready' && s.review === 'rejected' && !s.appealed && !expired) actions.push('appeal');
  }
  if (s.state === 'ready') {
    if (!s.suspended && !s.work_suspended) {
      const unexpired = rightsUnexpired(s, now);
      const playable = unexpired && videoTerritoryMatches(s.draft.rights.territories, country);
      if (playable && own && grants.has('video:master') && s.plan?.tracks.some((t) => t.kind === 'master'))
        actions.push('master');
      if (grants.has('video:review') && !expired) {
        if (playable) actions.push('preview');
        if (independent && (s.review === 'pending' || s.review === 'appealed')) actions.push('review');
      }
      if (independent && grants.has('video:publish') && s.review === 'approved' && unexpired) actions.push('publish');
    }
    if (grants.has('video:publish') && open) actions.push('withdraw');
    if (grants.has('video:moderate')) actions.push('moderate');
    if (grants.has('video:moderate') && s.gallery_purpose && !open) actions.push('retire');
  }
  return actions;
}

function present(
  deps: VideoDependencies,
  s: Entry,
  actor: AccountActor,
  grants: Grants,
  records: Release[],
  now: number,
): VideoSubmission {
  const relevant = records.filter((p) => p.package_id === s.id);
  return {
    ...s.draft,
    id: s.id,
    packageRevisionId: s.id,
    timelineId: s.timeline_id,
    state: s.state,
    review: s.review,
    revision: s.revision,
    ...(s.plan ? { plan: s.plan } : {}),
    ...(s.counts ? { counts: s.counts } : {}),
    createdAt: s.created_at.toISOString(),
    updatedAt: s.updated_at.toISOString(),
    ...(s.expires_at ? { expiresAt: s.expires_at.toISOString() } : {}),
    reservedParts: s.reserved_parts,
    confirmedParts: s.confirmed_parts,
    confirmedBytes: Number(s.confirmed_bytes),
    verifiedParts: s.verified_parts,
    ...(s.digest ? { digest: s.digest } : {}),
    ...(s.failure ? { failure: s.failure } : {}),
    ...(s.reason ? { reason: s.reason } : {}),
    ...(s.appeal ? { appeal: s.appeal } : {}),
    ...(s.reviewed_by ? { reviewedBy: s.reviewed_by } : {}),
    ...(s.reviewed_at ? { reviewedAt: s.reviewed_at.toISOString() } : {}),
    suspended: s.suspended,
    workSuspended: s.work_suspended,
    workRevision: s.work_revision,
    actions: transferActions(
      available(
        s,
        actor,
        grants,
        relevant.some((p) => isOpen(p, now)),
        now,
        deps.territoryHint,
      ),
      deps,
    ),
    publications: relevant.map((p) => releaseValue(p, now)),
  };
}

type Decision = {
  package_id: string;
  operation: 'review' | 'appeal';
  actor_id: string | null;
  principal_id: string | null;
};

/** Erasure fences precede background scrubbing. Close identity and delegated
 * decision disclosure in the same snapshot as the twelve-row custody page. */
async function closeDisclosure(db: Parameters<typeof epoch>[0], entries: Entry[]): Promise<Entry[]> {
  const ids = entries.filter((s) => s.reviewed_by || s.reason || s.appeal).map((s) => s.id);
  const decisions = ids.length ? (await query<Decision>(db)(parties, { ids })).rows : [];
  const actors = new Set<string>();
  for (const s of entries) {
    if (s.owner_id) actors.add(s.owner_id);
    if (s.gallery_purpose && s.contributor_principal) actors.add(s.contributor_principal);
  }
  for (const d of decisions) {
    if (d.actor_id) actors.add(d.actor_id);
    if (d.principal_id) actors.add(d.principal_id);
  }
  if (actors.size)
    await readSnapshotPartitions(
      db,
      [...actors].map((id) => partitionOf(route(id))),
    );
  const active = actors.size ? await activeContentActors(db, [...actors]) : new Set<string>();
  function admitted(s: Entry, kind: Decision['operation'], author: string | null) {
    const row = decisions.find((d) => d.package_id === s.id && d.operation === kind);
    return (
      author !== null &&
      row?.actor_id === author &&
      active.has(author) &&
      (!row.principal_id || active.has(row.principal_id))
    );
  }
  return entries
    .filter((s) => (s.owner_id ? active.has(s.owner_id) : !!s.gallery_purpose))
    .filter((s) => !s.gallery_purpose || !s.contributor_principal || active.has(s.contributor_principal))
    .map((s) => ({
      ...s,
      ...(!admitted(s, 'review', s.reviewed_by) ? { reviewed_by: null, reason: null } : {}),
      ...(!admitted(s, 'appeal', s.owner_id) ? { appeal: null } : {}),
    }));
}

/** Private drafts never enter a staff queue. A hidden work may still be withdrawn by a custodian. */
async function readable(deps: VideoDependencies, actor: AccountActor, s: Custody, grants: Grants, deadline: number) {
  if (s.state === 'erased') return false;
  if (s.owner_id === actor.accountId && grants.has('video:upload')) return true;
  if (s.state !== 'ready' || !s.subject_id) return false;
  if (s.owner_id === actor.accountId && grants.has('video:master') && s.plan?.tracks.some((t) => t.kind === 'master'))
    return true;
  if (grants.has('video:moderate')) return true;
  if (!grants.has('video:review') && !grants.has('video:publish')) return false;
  return canReadVideoTarget(deps, actor, { context: s.draft.context, subjectId: s.subject_id }, deadline);
}

export async function readVideoSubmission(deps: VideoDependencies, actor: AccountActor, id: string, deadline: number) {
  const grants = await grantsFor(deps, actor, deadline);
  if (!grants.size) missing();
  const s = await read(deps.pool, deadline, (db) => getSubmission(db, id));
  if (!(await readable(deps, actor, s, grants, deadline))) missing();
  return read(deps.pool, deadline, async (db) => {
    const latest = await getSubmission(db, s.id);
    if (latest.revision !== s.revision || latest.owner_id !== s.owner_id) missing();
    const visible = (await closeDisclosure(db, [latest]))[0] ?? missing();
    const releases = visible.state === 'ready' ? await releasesFor(db, [visible]) : [];
    return present(deps, visible, actor, grants, releases, deps.clock().getTime());
  });
}

function listPage(actor: AccountActor, input: VideoRequest['list'], ids?: string[]) {
  const filter =
    input.queue === 'mine'
      ? sql`${list.$owner_id}=${actor.accountId}::uuid`
      : input.queue === 'review'
        ? sql`${list.$state}='ready' AND ${list.$review} IN ('pending','appealed')`
        : sql`${list.$state}='ready'`;
  const selected = input.subjectId
    ? where`${filter} AND ${list.$subject_id}=${input.subjectId}::uuid`
    : where`${filter}`;
  const order = orderBy`${list.$id} DESC`;
  if (ids) return list.extend(selected, where`${list.$id}=ANY(${ids}::uuid[])`, order, limit(12));
  return list.extend(selected, order, limit(13));
}

export async function listVideos(
  deps: VideoDependencies,
  actor: AccountActor,
  input: VideoRequest['list'],
  deadline: number,
): Promise<VideoResponse['list']> {
  const grants = await grantsFor(deps, actor, deadline);
  if (!queuesFor(grants).includes(input.queue)) denied();
  const scope = 'queue/' + input.queue + '/' + (input.subjectId ?? '');
  const stamp = async (db: Parameters<typeof epoch>[0]) =>
    input.queue === 'mine' ? String(await epoch(db, actor.accountId)) : videoCoverage(db);
  const boundary = input.cursor
    ? destination<{ before: string; epoch: string }>(deps, actor, scope, input.cursor)
    : undefined;
  const page = await read(deps.pool, deadline, async (db) => {
    const generation = await stamp(db);
    if (boundary && boundary.epoch !== generation) throw new ProblemError('stale_cursor');
    const entries = (
      await query<Custody>(db)(listPage(actor, input), {
        before_id: boundary?.before ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      })
    ).rows;
    return { generation, entries };
  });
  const scanned = page.entries.slice(0, 12);
  const disclosed = new Map<string, Custody>();
  for (const entry of scanned) if (await readable(deps, actor, entry, grants, deadline)) disclosed.set(entry.id, entry);
  const items = await read(deps.pool, deadline, async (db) => {
    if ((await stamp(db)) !== page.generation) throw new ProblemError('stale_cursor');
    if (!disclosed.size) return [];
    // Re-read this exact bounded page after checking potentially remote catalogue authority.
    // An erasure or changed draft during those reads cannot leak the old snapshot.
    const current = (
      await query<Custody>(db)(listPage(actor, input, [...disclosed.keys()]), {
        before_id: boundary?.before ?? 'ffffffff-ffff-ffff-ffff-ffffffffffff',
      })
    ).rows;
    const admitted = current.filter((s) => {
      const seen = disclosed.get(s.id);
      return seen && seen.owner_id === s.owner_id && seen.revision === s.revision;
    });
    const latest = await closeDisclosure(db, await selectedSubmissions(db, admitted));
    const records = await releasesFor(
      db,
      latest.filter((s) => s.state === 'ready'),
    );
    const now = deps.clock().getTime();
    return latest.map((s) => present(deps, s, actor, grants, records, now));
  });
  return {
    items,
    nextCursor:
      page.entries.length > 12
        ? continuation(deps, actor, scope, { before: scanned.at(-1)!.id, epoch: page.generation })
        : null,
  };
}

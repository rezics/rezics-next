import { limit, orderBy, where } from 'reylo';
import {
  videoPartMediaType,
  videoPartName,
  type VideoOperationRequest,
  type VideoOperationResponse,
  type VideoPlayback,
  type VideoRequest,
  type VideoResolution,
  type VideoTarget,
} from '@rezics/definitions/video';
import type { AccountActor, Actor } from '../../request/access.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { isActiveKnowledgeAccount } from '../access-port.ts';
import { canReadVideoTarget, canVideo, requireVideo } from './authority.ts';
import { epoch, getSubmission, query, read } from './database.ts';
import { continuation, destination, locate } from './locator.ts';
import {
  missing,
  trackOf,
  type Part,
  type Policy,
  type Release,
  type Submission,
  type VideoDependencies,
} from './model.ts';
import { releaseState } from './publication.ts';
import { checkTarget, fitsTarget } from './rules.ts';
import { videoKey } from './storage/index.ts';
import choices from './choices.sql';
import candidates from './candidates.sql';
import work from './work.sql';
import release from './release.sql';
import slots from './slots.sql';
import playlist from './playlist.sql';

const zero = '00000000-0000-0000-0000-000000000000';
const first = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
const empty = (blocked: boolean): VideoResolution => ({ sources: [], nextCursor: null, blocked });
type Entry = Submission & Policy;
type Page = { featured: boolean; id: string; epoch: number };
type Handle = { packageId: string; workRevision: number; epoch: number } & (
  | { kind: 'watch'; selection: VideoRequest['begin'] }
  | { kind: 'preview' | 'master'; digest: string }
);

function rightsCurrent(s: Submission, now: number) {
  const rights = s.draft.rights;
  return (
    (!rights.startsAt || Date.parse(rights.startsAt) <= now) && (!rights.endsAt || Date.parse(rights.endsAt) > now)
  );
}
function visibleTracks(s: Submission) {
  return s.plan!.tracks.filter((track) => track.kind !== 'master');
}
function targetScope(target: VideoTarget) {
  const { reference: r, context, realmId, use, occurrence } = target;
  return JSON.stringify([
    'video.resolve',
    r.subjectId,
    r.timelineId,
    r.packageRevisionId,
    r.startMs,
    r.endMs,
    context,
    realmId,
    use,
    occurrence?.subjectId,
    occurrence?.statementId,
  ]);
}
function targetPoint(target: VideoTarget) {
  return {
    subjectId: target.reference.subjectId,
    context: target.context,
    ...(target.realmId ? { realmId: target.realmId } : {}),
    ...(target.occurrence ? { occurrence: target.occurrence } : {}),
  };
}
function choicesFor(target: VideoTarget) {
  const order = orderBy`${choices.$featured} DESC,${choices.$id} DESC`;
  const { timelineId, packageRevisionId } = target.reference;
  if (packageRevisionId)
    return choices.extend(where`${choices.$package_id}=${packageRevisionId}::uuid`, order, limit(13));
  if (timelineId) return choices.extend(where`${choices.$timeline_id}=${timelineId}::uuid`, order, limit(13));
  return choices.extend(order, limit(13));
}
async function policy(db: CommandTransaction, subject: string) {
  return (await query<Policy>(db)(work, { subject })).rows[0] ?? { work_suspended: false, work_revision: 0 };
}

export async function resolveVideo(
  deps: VideoDependencies,
  actor: Actor,
  input: VideoRequest['resolve'],
  deadline: number,
): Promise<VideoResolution> {
  checkTarget(input);
  const point = targetPoint(input);
  if (!(await canReadVideoTarget(deps, actor, point, deadline))) return empty(true);
  const subject = point.subjectId;
  const before = await read(deps.pool, deadline, (db) => policy(db, subject));
  if (before.work_suspended) return empty(true);
  // A closed hosted gate must leave independently admitted catalogue sources available.
  if (actor.kind !== 'account' || !(await canVideo(deps, actor, 'video:view', deadline))) return empty(false);
  const scope = targetScope(input);
  const boundary = input.cursor ? destination<Page>(deps, actor, scope, input.cursor) : undefined;
  const { generation, records } = await read(deps.pool, deadline, async (db) => {
    const generation = await epoch(db, subject);
    if (boundary && boundary.epoch !== generation) throw new ProblemError('stale_cursor');
    const records = (
      await query<Release>(db)(choicesFor(input), {
        subject,
        context: input.context,
        realm: input.realmId ?? zero,
        featured: boundary?.featured ?? true,
        before_id: boundary?.id ?? first,
      })
    ).rows;
    return { generation, records };
  });
  const scanned = records.slice(0, 12);
  const permitted = new Set<Release['audience']>();
  for (const audience of new Set(scanned.map((p) => p.audience))) {
    if (await canReadVideoTarget(deps, actor, { ...point, audience }, deadline)) permitted.add(audience);
  }
  return read(deps.pool, deadline, async (db) => {
    const current = await policy(db, subject);
    if (current.work_suspended || current.work_revision !== before.work_revision) return empty(true);
    const fresh = (
      await query<Release>(db)(choicesFor(input), {
        subject,
        context: input.context,
        realm: input.realmId ?? zero,
        featured: boundary?.featured ?? true,
        before_id: boundary?.id ?? first,
      })
    ).rows;
    const eligible = fresh
      .slice(0, 12)
      .filter((p) => permitted.has(p.audience) && releaseState(p, deps.clock().getTime()) === 'active');
    const ids = [...new Set(eligible.map((p) => p.package_id))];
    const loaded = ids.length ? (await query<Submission>(db)(candidates, { ids })).rows : [];
    const packages = new Map(loaded.map((s) => [s.id, s]));
    const owners = new Map<string, boolean>();
    const sources: VideoResolution['sources'] = [];
    for (const p of eligible) {
      const s = packages.get(p.package_id);
      if (
        !s?.owner_id ||
        !fitsTarget(s, input) ||
        s.timeline_id !== p.timeline_id ||
        !rightsCurrent(s, deps.clock().getTime())
      )
        continue;
      if (!owners.has(s.owner_id)) owners.set(s.owner_id, await isActiveKnowledgeAccount(db, s.route, s.owner_id));
      if (!owners.get(s.owner_id)) continue;
      sources.push({
        publicationId: p.id,
        revision: p.revision,
        subjectId: subject,
        timelineId: p.timeline_id,
        packageRevisionId: s.id,
        featured: p.featured,
        durationMs: s.plan!.durationMs,
        tracks: visibleTracks(s),
        label: s.draft.title,
      });
    }
    const last = fresh[11];
    return {
      sources,
      blocked: false,
      nextCursor:
        fresh.length > 12 && last
          ? continuation(deps, actor, scope, { featured: last.featured, id: last.id, epoch: generation })
          : null,
    };
  });
}

async function currentRelease(db: CommandTransaction, input: VideoRequest['begin'], now: number) {
  const p = (await query<Release>(db)(release, { id: input.publicationId, subject: input.reference.subjectId }))
    .rows[0];
  if (
    !p ||
    p.revision !== input.revision ||
    p.context_id !== input.context ||
    p.realm_id !== (input.realmId ?? null) ||
    releaseState(p, now) !== 'active'
  )
    missing();
  return p;
}

type PlaybackIntent =
  | { kind: 'watch'; selection: VideoRequest['begin'] }
  | { kind: 'master' | 'preview'; id: string; digest: string };
type Authorized = { s: Entry; handle: Handle };
async function admitted<T>(
  deps: VideoDependencies,
  actor: AccountActor,
  intent: PlaybackIntent,
  deadline: number,
  fn: (db: CommandTransaction, value: Authorized) => Promise<T>,
  previous?: Handle,
) {
  const kind = intent.kind;
  const action = kind === 'watch' ? 'video:view' : kind === 'preview' ? 'video:review' : 'video:master';
  await requireVideo(deps, actor, action, deadline);
  let id: string;
  let point: Parameters<typeof canReadVideoTarget>[2];
  if (intent.kind === 'watch') {
    const target = intent.selection;
    checkTarget(target);
    const published = await read(deps.pool, deadline, (db) => currentRelease(db, target, deps.clock().getTime()));
    id = published.package_id;
    point = { ...targetPoint(target), audience: published.audience };
  } else {
    id = intent.id;
    const entry = await read(deps.pool, deadline, (db) => getSubmission(db, id));
    if (
      !entry.subject_id ||
      entry.state !== 'ready' ||
      entry.digest !== intent.digest ||
      (kind === 'master' && entry.owner_id !== actor.accountId)
    )
      missing();
    point = { subjectId: entry.subject_id, context: entry.draft.context };
  }
  if (!(await canReadVideoTarget(deps, actor, point, deadline))) missing();
  // Re-evaluate the exact release after remote selection, immediately before object disclosure.
  return read(deps.pool, deadline, async (db) => {
    const generation = await epoch(db, id);
    const s = await getSubmission(db, id);
    if (
      s.state !== 'ready' ||
      s.work_suspended ||
      s.suspended ||
      !s.owner_id ||
      !s.digest ||
      s.subject_id !== point.subjectId ||
      !(await isActiveKnowledgeAccount(db, s.route, s.owner_id))
    )
      missing();
    if (
      previous &&
      (previous.packageId !== id || previous.workRevision !== s.work_revision || previous.epoch !== generation)
    )
      missing();
    const base = { workRevision: s.work_revision, packageId: id, epoch: generation };
    const now = deps.clock().getTime();
    if (intent.kind === 'watch') {
      const published = await currentRelease(db, intent.selection, now);
      if (
        published.package_id !== s.id ||
        published.timeline_id !== s.timeline_id ||
        s.review !== 'approved' ||
        !fitsTarget(s, intent.selection) ||
        !rightsCurrent(s, now)
      )
        missing();
      return fn(db, { s, handle: { ...base, ...intent } });
    }
    if (
      s.digest !== intent.digest ||
      (kind === 'master' && (s.owner_id !== actor.accountId || !s.draft.rights.retainMaster))
    )
      missing();
    if (s.draft.rights.endsAt && Date.parse(s.draft.rights.endsAt) <= now) missing();
    return fn(db, { s, handle: { ...base, kind: intent.kind, digest: s.digest } });
  });
}

function address(deps: VideoDependencies, actor: AccountActor, handle: Handle) {
  const until = deps.clock().getTime() + 8 * 60 * 60_000;
  const baseUrl = '/media/video/play/' + locate(deps, actor, 'playback', handle, until) + '/';
  return { baseUrl, expiresAt: new Date(until).toISOString() };
}

export function beginVideo(
  deps: VideoDependencies,
  actor: AccountActor,
  intent: PlaybackIntent,
  deadline: number,
): Promise<VideoPlayback> {
  return admitted(deps, actor, intent, deadline, async (_db, { s, handle }) => {
    const { baseUrl, expiresAt } = address(deps, actor, handle);
    const tracks = visibleTracks(s);
    const poster = tracks.find((t) => t.kind === 'poster');
    const url = (track: (typeof tracks)[number]) =>
      baseUrl + videoPartName({ trackId: track.id, kind: track.kind, index: 1 });
    return {
      subjectId: s.subject_id!,
      timelineId: s.timeline_id,
      packageRevisionId: s.id,
      durationMs: s.plan!.durationMs,
      manifestUrl: baseUrl + 'master.m3u8',
      tracks,
      expiresAt,
      ...(s.plan!.chapters ? { chapters: s.plan!.chapters } : {}),
      ...(s.draft.rights.credit ? { credit: s.draft.rights.credit } : {}),
      ...(poster ? { posterUrl: url(poster) } : {}),
      subtitles: tracks
        .filter((t) => t.kind === 'subtitle')
        .map((t) => ({
          url: url(t),
          language: t.language!,
          label: t.label || t.language!,
          captions: t.captions ?? false,
        })),
      previews: tracks
        .filter((t) => t.kind === 'preview')
        .map((t) => ({
          baseUrl,
          trackId: t.id,
          intervalMs: t.intervalMs!,
          count: s.counts!.find((c) => c.trackId === t.id)!.count,
        })),
    };
  });
}

export function masterVideo(
  deps: VideoDependencies,
  actor: AccountActor,
  body: VideoRequest['master'],
  deadline: number,
) {
  return admitted(deps, actor, { kind: 'master', ...body }, deadline, async (_db, { s, handle }) => {
    const track = s.plan!.tracks.find((t) => t.kind === 'master') ?? missing();
    return {
      ...address(deps, actor, handle),
      trackId: track.id,
      count: s.counts!.find((c) => c.trackId === track.id)!.count,
    };
  });
}

export function authorizeVideoResource(
  deps: VideoDependencies,
  actor: AccountActor,
  input: VideoOperationRequest['playback-admission'],
  deadline: number,
): Promise<VideoOperationResponse['playback-admission']> {
  const previous = destination<Handle>(deps, actor, 'playback', input.handle);
  const intent: PlaybackIntent =
    previous.kind === 'watch'
      ? { kind: 'watch', selection: previous.selection }
      : { kind: previous.kind, id: previous.packageId, digest: previous.digest };
  return admitted(
    deps,
    actor,
    intent,
    deadline,
    async (db, { s }) => {
      const name = input.name;
      const key = videoKey(s.id, name),
        territories = s.draft.rights.territories;
      if (name.endsWith('.m3u8')) {
        if (previous.kind === 'master') missing();
        const row =
          (await query<{ byte_count: number; sha256: string; etag: string }>(db)(playlist, { id: s.id, name }))
            .rows[0] ?? missing();
        return {
          key,
          byteCount: row.byte_count,
          etag: row.etag,
          sha256: row.sha256,
          mediaType: 'application/vnd.apple.mpegurl',
          territories,
        };
      }
      const part = (await query<Part>(db)(slots, { id: s.id, names: [name] })).rows[0];
      if (!part?.etag) missing();
      const kind = trackOf(s, part.track_id).kind;
      if ((kind === 'master') !== (previous.kind === 'master')) missing();
      return {
        key,
        territories,
        byteCount: part.byte_count,
        etag: part.etag,
        sha256: part.sha256,
        mediaType: videoPartMediaType({ kind, index: part.part_index }),
      };
    },
    previous,
  );
}

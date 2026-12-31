import {
  videoPartMediaType,
  videoPreviewName,
  videoTerritoryMatches,
  videoPartName,
  type VideoOperationRequest,
  type VideoOperationResponse,
  type VideoPlayback,
  type VideoRequest,
} from '@rezics/definitions/video';
import type { AccountActor } from '../../request/access.ts';
import type { CommandTransaction } from '../../command/command.ts';
import { recordDownload } from '../files/objects.ts';
import { activeContentActors, isActiveKnowledgeAccount } from '../access-port.ts';
import { canReadVideoTarget, requireHostedMedia } from './authority.ts';
import { epoch, getSubmission, query, read } from './database.ts';
import { destination } from './locator.ts';
import {
  address,
  chapterSheet,
  targetPoint,
  rightsCurrent,
  rightsUnexpired,
  visibleTracks,
  type Handle,
} from './playback-selection.ts';
import { canReadVideoPost } from './posts.ts';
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
import release from './release.sql';
import slots from './slots.sql';
import playlist from './playlist.sql';

type Entry = Submission & Policy;
async function currentRelease(db: CommandTransaction, input: VideoRequest['begin'], now: number) {
  await epoch(db, input.reference.subjectId);
  const p = (await query<Release>(db)(release, { id: input.publicationId, subject: input.reference.subjectId }))
    .rows[0];
  if (
    !p ||
    (input.reference.sourceId && input.reference.sourceId !== p.id) ||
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
  await requireHostedMedia(deps, actor, action, deadline);
  let id: string;
  let point: Parameters<typeof canReadVideoTarget>[2];
  if (intent.kind === 'watch') {
    const target = intent.selection;
    checkTarget(target);
    if (target.post && !(await canReadVideoPost(deps, actor, target, deadline))) missing();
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
      (s.expires_at && s.expires_at.getTime() <= deps.clock().getTime()) ||
      s.work_suspended ||
      s.suspended ||
      !s.digest ||
      s.subject_id !== point.subjectId ||
      !videoTerritoryMatches(s.draft.rights.territories, deps.territoryHint) ||
      (!s.gallery_purpose && (!s.owner_id || !(await isActiveKnowledgeAccount(db, s.route, s.owner_id))))
    )
      missing();
    const workEpoch = await epoch(db, point.subjectId);
    if (
      previous &&
      (previous.packageId !== id ||
        previous.workEpoch !== workEpoch ||
        previous.workRevision !== s.work_revision ||
        previous.epoch !== generation)
    )
      missing();
    const base = { workEpoch, workRevision: s.work_revision, packageId: id, epoch: generation };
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
    // Private reads have no release revision to invalidate on a package takedown.
    if (
      s.digest !== intent.digest ||
      (previous && 'digest' in previous && previous.submissionRevision !== s.revision) ||
      (kind === 'master' && (s.owner_id !== actor.accountId || !s.draft.rights.retainMaster))
    )
      missing();
    if (!rightsUnexpired(s, now)) missing();
    return fn(db, { s, handle: { ...base, kind: intent.kind, digest: s.digest, submissionRevision: s.revision } });
  });
}

export function beginVideo(
  deps: VideoDependencies,
  actor: AccountActor,
  intent: PlaybackIntent,
  deadline: number,
): Promise<VideoPlayback> {
  return admitted(deps, actor, intent, deadline, async (db, { s, handle }) => {
    const { baseUrl, expiresAt } = address(deps, actor, handle);
    const tracks = visibleTracks(s);
    const poster = tracks.find((t) => t.kind === 'poster');
    // Public custody survives an erasure fence. The original contributor's
    // credit must close before the asynchronous de-identification pass.
    let credit = s.draft.rights.credit;
    if (credit && s.gallery_purpose) {
      const ids = [...new Set([s.owner_id, s.contributor_principal].filter((id) => id !== null))];
      if (!ids.length || (await activeContentActors(db, ids)).size !== ids.length) credit = undefined;
    }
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
      ...(credit ? { credit } : {}),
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

export async function authorizeVideoResource(
  deps: VideoDependencies,
  actor: AccountActor,
  input: VideoOperationRequest['playback-admission'],
  deadline: number,
): Promise<VideoOperationResponse['playback-admission']> {
  const previous = destination<Handle>(deps, actor, 'playback', input.handle);
  const intent: PlaybackIntent =
    'selection' in previous
      ? { kind: 'watch', selection: previous.selection }
      : { kind: previous.kind, id: previous.packageId, digest: previous.digest };
  const resource = await admitted(
    deps,
    actor,
    intent,
    deadline,
    async (db, { s }) => {
      const name = input.name;
      if (previous.kind === 'poster') {
        const track = s.plan!.tracks.find((t) => t.kind === 'poster');
        if (!track || name !== videoPartName({ trackId: track.id, kind: 'poster', index: 1 })) missing();
      }
      if (previous.kind === 'chapters') {
        const sheet = chapterSheet(s.plan!);
        if (!sheet || !s.plan!.chapters?.some(({ startMs }) => videoPreviewName(sheet, startMs) === name)) missing();
      }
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
  await recordDownload(deps.pool, 'video', previous.packageId, resource.byteCount, deadline);
  return resource;
}

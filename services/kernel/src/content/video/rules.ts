import {
  videoLanguageKey,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_BYTES,
  type VideoPlan,
  type VideoDraft,
  type VideoPart,
  type VideoTarget,
  type VideoTrackCount,
  type VideoRights,
} from '@rezics/definitions/video';
import { GLOBAL_CONTEXT } from '../../semantic/contract/global-context.ts';
import { MEDIA, conflict, invalid, missing, route, trackOf, type Submission } from './model.ts';
import { startVideoVerification, VideoVerificationError } from './verification/index.ts';

export function timestamp(value: string) {
  if (!Number.isFinite(Date.parse(value))) invalid('Invalid video time');
  return new Date(value).toISOString();
}

export function text(value: string, max: number) {
  const normalized = value.trim();
  if (!normalized.length || value.length > max || value.includes('\0')) invalid('Invalid video text');
  return normalized;
}

export function checkDraft(draft: VideoDraft) {
  const r = draft.rights;
  text(draft.title, 240);
  text(r.evidence, 4096);
  if (r.credit !== undefined) text(r.credit, 512);
  if (draft.timelineId && !draft.subjectId) invalid('A timeline needs a work');
  if (draft.galleryStorage && (!draft.subjectId || draft.context !== GLOBAL_CONTEXT || !r.allowEmbed || r.retainMaster))
    invalid('Gallery storage requires an embeddable Global video without a retained master');
  if (draft.subjectId) route(draft.subjectId);
  if (r.startsAt) timestamp(r.startsAt);
  if (r.endsAt) timestamp(r.endsAt);
  if (r.startsAt && r.endsAt && Date.parse(r.startsAt) >= Date.parse(r.endsAt)) invalid('Empty rights window');
  if (
    r.languages.some((v) => !videoLanguageKey(v)) ||
    new Set(r.languages.map(videoLanguageKey)).size !== r.languages.length
  )
    invalid('Invalid track languages');
  if (
    r.territories.some((v) => !/^[A-Z]{2}$/.test(v) || v === 'XX') ||
    new Set(r.territories).size !== r.territories.length
  )
    invalid('Invalid territories');
}

export function checkRights(plan: VideoPlan, rights: VideoRights) {
  if (plan.tracks.some((track) => track.kind === 'master') !== rights.retainMaster)
    invalid('The source retention choice must match the master track');
  const languages = new Set(rights.languages.map(videoLanguageKey));
  for (const track of plan.tracks) {
    if (track.language !== undefined && !videoLanguageKey(track.language)) invalid('Invalid video track language');
    if (
      languages.size &&
      (track.kind === 'audio' || track.kind === 'subtitle' || track.kind === 'muxed' || track.language) &&
      (!track.language || !languages.has(videoLanguageKey(track.language)))
    )
      invalid('Track outside the cleared languages');
  }
}

/** Validate the same profile on start and seal. The initial counts establish a feasible lower bound. */
export function checkPlan(plan: VideoPlan, rights: VideoRights, counts?: VideoTrackCount[]) {
  checkRights(plan, rights);
  try {
    return startVideoVerification(
      plan,
      counts ??
        plan.tracks.map((t) => ({
          trackId: t.id,
          count: t.kind === 'preview' && t.intervalMs ? Math.ceil(plan.durationMs / t.intervalMs) : 1,
        })),
    );
  } catch (error) {
    if (error instanceof VideoVerificationError) invalid(error.message);
    throw error;
  }
}

export function requireTransfer(s: Submission, now: number) {
  if (s.state !== 'uploading' || !s.expires_at || s.expires_at.getTime() <= now || s.suspended)
    conflict('Video transfer no longer open');
}

export function checkPart(s: Submission, part: VideoPart) {
  const track = trackOf(s, part.trackId);
  if (
    !Number.isSafeInteger(part.byteCount) ||
    !Number.isSafeInteger(part.index) ||
    part.byteCount < 1 ||
    part.byteCount > VIDEO_MAX_PART_BYTES ||
    part.index > VIDEO_MAX_PARTS ||
    part.index < (MEDIA.has(track.kind) ? 0 : 1) ||
    !/^[0-9a-f]{64}$/.test(part.sha256)
  )
    invalid('Invalid video part');
  if ((track.kind === 'poster' || track.kind === 'subtitle') && part.index !== 1) invalid();
  if (track.kind === 'preview' && part.index > Math.ceil(s.plan!.durationMs / track.intervalMs!)) invalid();
  return { ...part, kind: track.kind };
}

export function checkCapacity(s: Submission, parts: number, bytes: number) {
  if (s.reserved_parts + parts > VIDEO_MAX_PARTS || Number(s.reserved_bytes) + bytes > VIDEO_MAX_BYTES)
    conflict('Video submission capacity exceeded');
}

export function checkTarget(target: VideoTarget) {
  const { subjectId, timelineId, packageRevisionId, startMs, endMs } = target.reference;
  route(subjectId);
  // Editorial cut identifiers can predate hosting and need not be a routed package ID.
  if (timelineId && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(timelineId)) invalid();
  if (packageRevisionId) route(packageRevisionId);
  if (target.occurrence && target.post) invalid('A video placement has exactly one host');
  if ((target.occurrence || target.post) && target.use !== 'embed') invalid('A video placement requires embed use');
  if (!timelineId && (packageRevisionId || startMs !== undefined || endMs !== undefined))
    invalid('An exact cut is required');
  if (endMs !== undefined && (startMs === undefined || startMs >= endMs)) invalid('Empty video passage');
}

export function fitsTarget(
  s: Pick<Submission, 'id' | 'draft' | 'subject_id' | 'timeline_id' | 'plan'>,
  target: VideoTarget,
) {
  const { subjectId, timelineId, packageRevisionId, startMs, endMs } = target.reference;
  return (
    s.subject_id === subjectId &&
    s.draft.context === target.context &&
    (!timelineId || s.timeline_id === timelineId) &&
    (!packageRevisionId || s.id === packageRevisionId) &&
    (target.use === 'watch' || s.draft.rights.allowEmbed) &&
    (startMs === undefined || startMs < s.plan!.durationMs) &&
    (endMs === undefined || endMs <= s.plan!.durationMs)
  );
}

export function assertOwner(s: Submission, accountId: string) {
  if (s.owner_id !== accountId) missing();
}

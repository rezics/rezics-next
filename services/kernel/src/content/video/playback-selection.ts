import type { VideoRequest, VideoTarget } from '@rezics/definitions/video';
import type { AccountActor } from '../../request/access.ts';
import { locate } from './locator.ts';
import type { Submission, VideoDependencies } from './model.ts';

export type Handle = { packageId: string; workRevision: number; workEpoch: number; epoch: number } & (
  | { kind: 'watch'; selection: VideoRequest['begin'] }
  | { kind: 'poster' | 'chapters'; selection: VideoRequest['begin'] }
  | { kind: 'preview' | 'master'; digest: string; submissionRevision: number }
);

/** Review and recovery may precede a release. Expiry ends all access to media. */
export function rightsUnexpired(s: Pick<Submission, 'draft'>, now: number) {
  const { endsAt } = s.draft.rights;
  return !endsAt || Date.parse(endsAt) > now;
}
export function rightsCurrent(s: Pick<Submission, 'draft'>, now: number) {
  const { startsAt } = s.draft.rights;
  return (!startsAt || Date.parse(startsAt) <= now) && rightsUnexpired(s, now);
}
export function visibleTracks(s: Pick<Submission, 'plan'>) {
  return s.plan!.tracks.filter((track) => track.kind !== 'master');
}
/** Verified preview series have exactly one image per interval, including the trailing fraction. */
export function chapterSheet(plan: NonNullable<Submission['plan']>) {
  const track = plan.tracks.find((item) => item.kind === 'preview');
  if (!track?.intervalMs || !plan.chapters?.length) return;
  return { trackId: track.id, intervalMs: track.intervalMs, count: Math.ceil(plan.durationMs / track.intervalMs) };
}
export function targetPoint(target: VideoTarget) {
  return {
    subjectId: target.reference.subjectId,
    context: target.context,
    ...(target.realmId ? { realmId: target.realmId } : {}),
    ...(target.occurrence ? { occurrence: target.occurrence } : {}),
  };
}
export function address(deps: VideoDependencies, actor: AccountActor, handle: Handle) {
  const until =
    deps.clock().getTime() + (handle.kind === 'poster' || handle.kind === 'chapters' ? 15 : 8 * 60) * 60_000;
  const baseUrl = '/media/video/play/' + locate(deps, actor, 'playback', handle, until) + '/';
  return { baseUrl, expiresAt: new Date(until).toISOString() };
}

import { VIDEO_MAX_DURATION_MS, type VideoReference } from '@rezics/definitions/video';

import { isVideoReference } from '@rezics/document/snapshot';
export { videoTime } from '@rezics/document/snapshot';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function momentReference(
  { subjectId, timelineId }: { subjectId: string; timelineId: string },
  startMs?: number,
  packageRevisionId?: string,
): VideoReference {
  return {
    subjectId,
    timelineId,
    ...(packageRevisionId && { packageRevisionId }),
    ...(startMs !== undefined && { startMs }),
  };
}

export function videoParameters(reference: VideoReference) {
  const parameters = new URLSearchParams();
  for (const key of ['timelineId', 'packageRevisionId', 'startMs', 'endMs'] as const) {
    const value = reference[key];
    if (value !== undefined) parameters.set(key, String(value));
  }
  return parameters;
}

/** A navigation target never includes the playback handle or a private Library position. */
export function videoHref(baseHref: string, reference: VideoReference, sourceId?: string) {
  const parameters = videoParameters(reference);
  if (sourceId) parameters.set('sourceId', sourceId);
  return baseHref.split('#', 1)[0] + (parameters.size ? '#video?' + parameters : '');
}

export function validReference(reference: VideoReference) {
  return (
    isVideoReference(reference) &&
    (reference.startMs ?? 0) < VIDEO_MAX_DURATION_MS &&
    (reference.endMs ?? 0) <= VIDEO_MAX_DURATION_MS
  );
}

/** A broken time link is not permission to follow a newer edit. Keep source selection out of the wire reference. */
export function readVideoLink(
  subjectId: string,
  hash: string,
): { reference: VideoReference; sourceId?: string } | null {
  const reference: VideoReference = { subjectId };
  const fragment = hash.replace(/^#/, '');
  if (!fragment.startsWith('video?')) return { reference };
  if (fragment.length > 300) return null;
  const query = new URLSearchParams(fragment.slice(6));
  const sourceId = query.get('sourceId');
  if (query.size > 5 || (!sourceId && !query.has('timelineId'))) return null;
  for (const [key, value] of query) {
    if (query.getAll(key).length !== 1) return null;
    if (key === 'sourceId' && id.test(value)) continue;
    if (key === 'timelineId' || key === 'packageRevisionId') reference[key] = value;
    else if ((key === 'startMs' || key === 'endMs') && /^(0|[1-9]\d{0,7})$/u.test(value))
      reference[key] = Number(value);
    else return null;
  }
  return validReference(reference) ? { reference, ...(sourceId && { sourceId }) } : null;
}

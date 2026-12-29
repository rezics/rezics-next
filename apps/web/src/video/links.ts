import type { VideoReference } from '@rezics/definitions/video';
import { isVideoReference } from '@rezics/document/snapshot';
export { isVideoReference as validReference, videoTime } from '@rezics/document/snapshot';

const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function momentReference(
  { subjectId, timelineId }: { subjectId: string; timelineId: string },
  startMs?: number,
  packageRevisionId?: string,
  sourceId?: string,
): VideoReference {
  return {
    subjectId,
    timelineId,
    ...(sourceId && { sourceId }),
    ...(packageRevisionId && { packageRevisionId }),
    ...(startMs !== undefined && { startMs }),
  };
}

export function videoParameters(reference: VideoReference) {
  const parameters = new URLSearchParams();
  for (const key of ['timelineId', 'packageRevisionId', 'startMs', 'endMs', 'sourceId'] as const) {
    const value = reference[key];
    if (value !== undefined) parameters.set(key, String(value));
  }
  return parameters;
}

/** A navigation target never includes the playback handle or a private Library position. */
export function videoHref(baseHref: string, reference: VideoReference, sourceId?: string) {
  const parameters = videoParameters(reference);
  if (sourceId && !reference.sourceId) parameters.set('sourceId', sourceId);
  return baseHref.split('#', 1)[0] + (parameters.size ? '#video?' + parameters : '');
}

/** Keep the navigation choice separate so the player can distinguish a source from a cut. */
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
    else if ((key === 'startMs' || key === 'endMs') && /^(0|[1-9]\d{0,15})$/u.test(value))
      reference[key] = Number(value);
    else return null;
  }
  return isVideoReference(reference) ? { reference, ...(sourceId && { sourceId }) } : null;
}

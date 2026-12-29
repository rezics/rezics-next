import { videoHref } from '../../video/links';

export function savedVideoHref(
  { subjectId, timelineId, realmId }: { subjectId: string; timelineId: string; realmId?: string | undefined },
  locale: string,
) {
  // Resolve the current canonical title on the destination. No private label or playhead in a shared URL.
  const base = '/' + locale + '/subjects/' + encodeURIComponent(subjectId);
  return videoHref(realmId ? base + '?realm=' + encodeURIComponent(realmId) : base, { subjectId, timelineId });
}

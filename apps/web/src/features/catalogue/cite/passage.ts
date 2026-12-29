import { isVideoReference, videoInterval, type VideoReference } from '@rezics/document/snapshot';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../../paraglide/messages.js';
import { videoHref } from '../../../video/links';

type Locator = { id: string; location: string; video?: VideoReference | undefined };

export { videoSource } from '../../../video/passage';

export function validPin(value: unknown): value is VideoReference {
  return isVideoReference(value) && !!(value.timelineId || value.sourceId);
}

/** Keep separate destinations and cuts even when their human-readable timestamps are identical. */
export function passageKey({ id, location, video }: Locator) {
  return JSON.stringify([
    id,
    location,
    video?.sourceId,
    video?.timelineId,
    video?.packageRevisionId,
    video?.startMs,
    video?.endMs,
  ]);
}

export function passageLocation({ location, video }: Pick<Locator, 'location' | 'video'>, sources?: readonly string[]) {
  const source = video?.sourceId && m.video_player_fixed() + ' ' + shortenIdentifier(video.sourceId, sources);
  const cut = video?.timelineId && shortenIdentifier(video.timelineId);
  const encode = video?.packageRevisionId && shortenIdentifier(video.packageRevisionId);
  return [video && videoInterval(video), source, cut, encode, location].filter(Boolean).join(' · ');
}

export function passagePath(path: string, video?: VideoReference) {
  return video ? videoHref(path, video) : path;
}

import { VIDEO_MAX_TRACKS } from '@rezics/definitions/video';
import { Type as t } from 'typebox';
import {
  chapters,
  closed,
  count,
  credit,
  cursor,
  digest,
  durationMs,
  id,
  instant,
  label,
  language,
  nextCursor,
  playbackTracks,
  revision,
  startMs,
  trackId,
  trackName,
} from './media-schema.ts';

const pin = { subjectId: id, timelineId: id, packageRevisionId: t.Optional(id) };
const reference = t.Union([
  t.Object({ subjectId: id }, closed),
  t.Object(pin, closed),
  t.Object({ ...pin, startMs, endMs: t.Optional(durationMs) }, closed),
]);
const target = {
  reference,
  context: id,
  realmId: t.Optional(id),
  occurrence: t.Optional(t.Object({ subjectId: id, statementId: id }, closed)),
  use: t.Enum(['watch', 'embed']),
};
const selection = {
  ...closed,
  dependentSchemas: { occurrence: t.Object({ use: t.Literal('embed') }) },
};
const selected = { publicationId: id, revision };
const exact = t.Object({ id, digest }, closed);
export const deliveryRequests = {
  resolve: t.Object({ ...target, cursor: t.Optional(cursor) }, selection),
  begin: t.Object({ ...target, ...selected }, selection),
  preview: exact,
  master: exact,
};

const cut = { subjectId: id, timelineId: id, packageRevisionId: id, durationMs, tracks: playbackTracks };
const source = t.Object(
  { ...selected, ...cut, featured: t.Boolean(), label: t.String({ minLength: 1, maxLength: 240 }) },
  closed,
);
export const resolution = t.Object(
  { sources: t.Array(source, { maxItems: 12 }), nextCursor, blocked: t.Boolean() },
  {
    ...closed,
    if: t.Object({ blocked: t.Literal(true) }),
    then: t.Object({ sources: t.Array(source, { maxItems: 0 }), nextCursor: t.Null() }),
  },
);

// The handle is one opaque segment. Restrict delivery to the local Worker, including all sidecars.
export const handlePattern = '(?!\\.{1,2}(?:/|$))[A-Za-z0-9_.-]{1,4096}';
const playerPath = (name: string) => t.String({ pattern: '^/media/video/play/' + handlePattern + '/' + name + '$' });
const baseUrl = playerPath('');
const sidecars = { maxItems: VIDEO_MAX_TRACKS };
export const playback = t.Object(
  {
    ...cut,
    manifestUrl: playerPath('master\\.m3u8'),
    chapters: t.Optional(chapters),
    credit: t.Optional(credit),
    expiresAt: instant,
    posterUrl: t.Optional(playerPath(trackName + '-1\\.jpg')),
    subtitles: t.Array(
      t.Object({ url: playerPath(trackName + '-1\\.vtt'), language, label, captions: t.Boolean() }, closed),
      sidecars,
    ),
    previews: t.Array(t.Object({ baseUrl, trackId, intervalMs: durationMs, count }, closed), sidecars),
  },
  closed,
);
export const master = t.Object({ baseUrl, trackId, count, expiresAt: instant }, closed);

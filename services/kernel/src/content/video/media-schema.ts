import {
  VIDEO_MAX_DURATION_MS,
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  type VideoTrack,
} from '@rezics/definitions/video';
import { Type as t } from 'typebox';

export const closed = { additionalProperties: false } as const;
export const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const id = t.String({ pattern: '^' + uuidPattern + '$' });
export const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
export const revision = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
export const instant = t.String({ format: 'date-time', maxLength: 40 });
export const cursor = t.String({ minLength: 1, maxLength: 4096 });
export const nextCursor = t.Union([cursor, t.Null()]);
export const credit = t.String({ minLength: 1, maxLength: 512 });
export const language = t.String({ pattern: '^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$', maxLength: 35 });
export const territories = t.Array(t.String({ pattern: '^[A-Z]{2}$' }), { uniqueItems: true, maxItems: 249 });
export const label = t.String({ minLength: 1, maxLength: 160 });
export const durationMs = t.Integer({ minimum: 1, maximum: VIDEO_MAX_DURATION_MS });
export const startMs = t.Integer({ minimum: 0, maximum: VIDEO_MAX_DURATION_MS - 1 });
export const chapters = t.Array(t.Object({ title: label, startMs }, closed), { minItems: 1, maxItems: 128 });
export const trackId = t.Integer({ minimum: 1, maximum: VIDEO_MAX_TRACKS });
export const trackName = 't(?:[1-9]|[1-5][0-9]|6[0-4])';
export const count = t.Integer({ minimum: 1, maximum: VIDEO_MAX_PARTS });
export const byteCount = t.Integer({ minimum: 1, maximum: VIDEO_MAX_PART_BYTES });

const dimension = t.Integer({ minimum: 1, maximum: 8192 });
const track = {
  id: trackId,
  language: t.Optional(language),
  label: t.Optional(label),
  width: t.Optional(dimension),
  height: t.Optional(dimension),
  captions: t.Optional(t.Boolean()),
  intervalMs: t.Optional(durationMs),
};
const kinds: readonly VideoTrack['kind'][] = ['video', 'audio', 'muxed', 'subtitle', 'poster', 'preview'];
const trackBounds = { minItems: 1, maxItems: VIDEO_MAX_TRACKS };

// Production can retain a master. A playback response must never advertise it as a rendition.
export const playbackTracks = t.Array(t.Object({ ...track, kind: t.Enum(kinds) }, closed), trackBounds);
export const plan = t.Object(
  {
    durationMs,
    tracks: t.Array(t.Object({ ...track, kind: t.Enum([...kinds, 'master']) }, closed), trackBounds),
    chapters: t.Optional(chapters),
  },
  closed,
);
export const counts = t.Array(t.Object({ trackId, count }, closed), trackBounds);
export const part = t.Object(
  { trackId, index: t.Integer({ minimum: 0, maximum: VIDEO_MAX_PARTS }), byteCount, sha256: digest },
  closed,
);

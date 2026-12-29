import {
  VIDEO_MAX_DURATION_MS,
  VIDEO_MAX_PART_BYTES,
  VIDEO_MAX_PARTS,
  VIDEO_MAX_TRACKS,
  type VideoTrack,
} from '@rezics/definitions/video';
import { Type as t } from 'typebox';

export type VideoMediaSchemas = ReturnType<typeof buildMediaSchemas>;

export function buildMediaSchemas() {
  const closed = { additionalProperties: false } as const;
  const uuidPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
  const id = t.String({ pattern: '^' + uuidPattern + '$' });
  const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
  const revision = t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER });
  const instant = t.String({ format: 'date-time', maxLength: 40 });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const nextCursor = t.Union([cursor, t.Null()]);
  const credit = t.String({ minLength: 1, maxLength: 512 });
  const language = t.String({ pattern: '^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$', maxLength: 35 });
  const territories = t.Array(t.String({ pattern: '^[A-Z]{2}$' }), { uniqueItems: true, maxItems: 249 });
  const label = t.String({ minLength: 1, maxLength: 160 });
  const durationMs = t.Integer({ minimum: 1, maximum: VIDEO_MAX_DURATION_MS });
  const startMs = t.Integer({ minimum: 0, maximum: VIDEO_MAX_DURATION_MS - 1 });
  const chapters = t.Array(t.Object({ title: label, startMs }, closed), { minItems: 1, maxItems: 128 });
  const trackId = t.Integer({ minimum: 1, maximum: VIDEO_MAX_TRACKS });
  const trackName = 't(?:[1-9]|[1-5][0-9]|6[0-4])';
  const count = t.Integer({ minimum: 1, maximum: VIDEO_MAX_PARTS });
  const byteCount = t.Integer({ minimum: 1, maximum: VIDEO_MAX_PART_BYTES });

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
  const playbackTracks = t.Array(t.Object({ ...track, kind: t.Enum(kinds) }, closed), trackBounds);
  const plan = t.Object(
    {
      durationMs,
      tracks: t.Array(t.Object({ ...track, kind: t.Enum([...kinds, 'master']) }, closed), trackBounds),
      chapters: t.Optional(chapters),
    },
    closed,
  );
  const counts = t.Array(t.Object({ trackId, count }, closed), trackBounds);
  const part = t.Object(
    { trackId, index: t.Integer({ minimum: 0, maximum: VIDEO_MAX_PARTS }), byteCount, sha256: digest },
    closed,
  );
  return {
    closed,
    uuidPattern,
    id,
    digest,
    revision,
    instant,
    cursor,
    nextCursor,
    credit,
    language,
    territories,
    label,
    durationMs,
    startMs,
    chapters,
    trackId,
    trackName,
    count,
    byteCount,
    playbackTracks,
    plan,
    counts,
    part,
  } as const;
}

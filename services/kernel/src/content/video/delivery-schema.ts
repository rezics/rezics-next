import { MAX_SLOT_SELECTION } from '@rezics/definitions/contract';
import { VIDEO_MAX_TRACKS, VIDEO_SUMMARY_BATCH } from '@rezics/definitions/video';
import { Type as t } from 'typebox';
import type { VideoMediaSchemas } from './media-schema.ts';

// The handle is one opaque segment. Restrict delivery to the local Worker, including all sidecars.
export const handlePattern = '(?!\\.{1,2}(?:/|$))[A-Za-z0-9_.-]{1,4096}';

export function buildDeliverySchemas(media: VideoMediaSchemas) {
  const {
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
  } = media;

  const identity = { subjectId: id, sourceId: t.Optional(id) };
  const pin = { ...identity, timelineId: id, packageRevisionId: t.Optional(id) };
  const reference = t.Union([
    t.Object(identity, closed),
    t.Object(pin, closed),
    t.Object({ ...pin, startMs, endMs: t.Optional(durationMs) }, closed),
  ]);
  const post = t.Object(
    { threadId: id, postId: id, revisionId: id, nodeId: t.String({ minLength: 1, maxLength: 256 }) },
    closed,
  );
  const target = {
    reference,
    context: id,
    realmId: t.Optional(id),
    occurrence: t.Optional(t.Object({ subjectId: id, statementId: id }, closed)),
    post: t.Optional(post),
    use: t.Enum(['watch', 'embed']),
  };
  const selection = {
    ...closed,
    dependentSchemas: {
      occurrence: t.Object({ use: t.Literal('embed') }),
      post: t.Object({ use: t.Literal('embed') }),
    },
    not: { required: ['occurrence', 'post'] },
  };
  const selected = { publicationId: id, revision };
  const exact = t.Object({ id, digest }, closed);
  const batch = { minItems: 1, maxItems: VIDEO_SUMMARY_BATCH };
  // Independent citations may reference external work longer than our hosted profile.
  const citation = t.Union([
    t.Object(identity, closed),
    t.Object(pin, closed),
    t.Object(
      {
        ...pin,
        startMs: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
        endMs: t.Optional(t.Integer({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER })),
      },
      closed,
    ),
  ]);
  const appearances = t.Object(
    {
      items: t.Array(
        t.Object(
          {
            post,
            reference: citation,
            title: t.Union([t.String({ maxLength: 512 }), t.Null()]),
            createdAt: instant,
            documentKind: t.Enum(['opening', 'reply']),
          },
          closed,
        ),
        { maxItems: 12 },
      ),
      nextCursor,
    },
    closed,
  );
  const deliveryRequests = {
    appearances: t.Object({ subjectId: id, cursor: t.Optional(cursor) }, closed),
    summaries: t.Object({ targets: t.Array(t.Object(target, selection), batch) }, closed),
    resolve: t.Object(
      {
        ...target,
        reference: citation,
        spoilerLevel: t.Optional(t.Union([t.Literal(0), t.Literal(1), t.Literal(2)])),
        cursor: t.Optional(cursor),
      },
      selection,
    ),
    begin: t.Object({ ...target, ...selected }, selection),
    preview: exact,
    master: exact,
  };

  const playerPath = (name: string) => t.String({ pattern: '^/media/video/play/' + handlePattern + '/' + name + '$' });
  const cutIdentity = { subjectId: id, timelineId: id, packageRevisionId: id, durationMs };
  const posterUrl = t.Optional(playerPath(trackName + '-1\\.jpg'));
  const summary = { ...selected, ...cutIdentity, posterUrl };
  const summaries = t.Object(
    {
      items: t.Array(t.Object({ summary: t.Union([t.Object(summary, closed), t.Null()]), nextCursor }, closed), batch),
    },
    closed,
  );
  const cut = { ...cutIdentity, tracks: playbackTracks };
  const baseUrl = playerPath('');
  const preview = t.Object({ baseUrl, trackId, intervalMs: durationMs, count }, closed);
  const source = t.Object(
    {
      ...summary,
      tracks: playbackTracks,
      featured: t.Boolean(),
      label: t.String({ minLength: 1, maxLength: 240 }),
      chapters: t.Optional(chapters),
      chapterPreview: t.Optional(preview),
    },
    closed,
  );
  const watchLanguage = t.Optional(t.Array(language, { maxItems: 64, uniqueItems: true }));
  const watchSource = t.Object(
    {
      statementId: id,
      // Canonical URL serialization can expand non-ASCII code units.
      url: t.String({ pattern: '^https://', maxLength: 13500 }),
      preferred: t.Optional(t.Boolean()),
      official: t.Optional(t.Boolean()),
      edition: t.Optional(t.String({ minLength: 1, maxLength: 250 })),
      timelineId: t.Optional(id),
      audio: watchLanguage,
      subtitles: watchLanguage,
    },
    closed,
  );
  const resolution = t.Object(
    {
      sources: t.Array(source, { maxItems: 12 }),
      watch: t.Array(watchSource, { maxItems: MAX_SLOT_SELECTION }),
      nextCursor,
      blocked: t.Boolean(),
    },
    {
      ...closed,
      if: t.Object({ blocked: t.Literal(true) }),
      then: t.Object({
        sources: t.Array(source, { maxItems: 0 }),
        watch: t.Array(watchSource, { maxItems: 0 }),
        nextCursor: t.Null(),
      }),
    },
  );

  const sidecars = { maxItems: VIDEO_MAX_TRACKS };
  const playback = t.Object(
    {
      ...cut,
      manifestUrl: playerPath('master\\.m3u8'),
      chapters: t.Optional(chapters),
      credit: t.Optional(credit),
      expiresAt: instant,
      posterUrl,
      subtitles: t.Array(
        t.Object({ url: playerPath(trackName + '-1\\.vtt'), language, label, captions: t.Boolean() }, closed),
        sidecars,
      ),
      previews: t.Array(preview, sidecars),
    },
    closed,
  );
  const master = t.Object({ baseUrl, trackId, count, expiresAt: instant }, closed);
  return { appearances, deliveryRequests, summaries, resolution, playback, master };
}

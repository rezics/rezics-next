import {
  MUSIC_CHUNK_BYTES,
  MUSIC_MAX_BYTES,
  MUSIC_PAGE_SIZE,
  type MusicRequest,
  type MusicResponse,
} from '@rezics/operations/music';
import { Type as t, type TSchema } from 'typebox';
import { memoizedValue } from '../../memoized.ts';

export function musicSchemas() {
  return memoizedValue(musicSchemas, buildMusicSchemas);
}

function buildMusicSchemas() {
  const closed = { additionalProperties: false } as const;
  const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
  const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });
  const credit = t.String({ minLength: 1, maxLength: 512 });
  const count = Math.ceil(MUSIC_MAX_BYTES / MUSIC_CHUNK_BYTES);
  const index = t.Integer({ minimum: 0, maximum: count - 1 });
  const base64 = t.String({ minLength: 4, maxLength: (MUSIC_CHUNK_BYTES / 3) * 4 });
  const cursor = t.String({ minLength: 1, maxLength: 4096 });
  const identities = t.Array(id, { minItems: 1, maxItems: MUSIC_PAGE_SIZE, uniqueItems: true });
  const draft = {
    recordingId: id,
    versionId: id,
    title: t.String({ minLength: 1, maxLength: 160 }),
    attribution: credit,
    source: credit,
    license: t.Enum(['CC0-1.0', 'CC-BY-4.0']),
    byteCount: t.Integer({ minimum: 1, maximum: MUSIC_MAX_BYTES }),
    sha256,
    mediaType: t.Enum(['audio/wav', 'audio/mpeg']),
  };
  const release = {
    ...draft,
    id,
    duration: t.Number({ minimum: 0 }),
    sampleRate: t.Integer({ minimum: 0 }),
    channels: t.Integer({ minimum: 0 }),
    loopMode: t.Optional(t.Enum(['loop', 'once'])),
    bpm: t.Optional(t.Number({ exclusiveMinimum: 0 })),
    loopStartFrame: t.Optional(t.Integer({ minimum: 0 })),
    loopEndFrame: t.Optional(t.Integer({ minimum: 1 })),
  };
  const submission = t.Object(
    {
      ...release,
      state: t.Enum(['uploading', 'pending', 'published', 'rejected']),
      nextIndex: t.Integer({ minimum: 0, maximum: count }),
    },
    closed,
  );
  const requests = {
    create: t.Object({ ...draft, rightsConfirmed: t.Literal(true) }, closed),
    upload: t.Object({ id, index, base64 }, closed),
    submit: t.Object({ id }, closed),
    review: t.Object({ id, sha256, approve: t.Boolean() }, closed),
    withdraw: t.Object({ id }, closed),
    list: t.Object({ queue: t.Enum(['mine', 'review', 'published']), cursor: t.Optional(cursor) }, closed),
    resolve: t.Object({ recordingIds: t.Optional(identities), versionIds: t.Optional(identities) }, closed),
    read: t.Object({ id, index, preview: t.Optional(t.Boolean()) }, closed),
  } satisfies Record<keyof MusicRequest, TSchema>;
  const responses = {
    create: submission,
    upload: submission,
    submit: submission,
    review: submission,
    withdraw: t.Object({ id, state: t.Literal('trashed') }, closed),
    list: t.Object(
      { items: t.Array(submission, { maxItems: MUSIC_PAGE_SIZE }), next: t.Union([cursor, t.Null()]) },
      closed,
    ),
    resolve: t.Object({ items: t.Array(t.Object(release, closed), { maxItems: MUSIC_PAGE_SIZE }) }, closed),
    read: t.Object({ index, base64, sha256 }, closed),
  } satisfies Record<keyof MusicResponse, TSchema>;
  return { requests, responses };
}

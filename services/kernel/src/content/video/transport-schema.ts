import { videoPartMediaType } from '@rezics/definitions/video';
import { Type as t } from 'typebox';
import { handlePattern } from './delivery-schema.ts';
import type { VideoMediaSchemas } from './media-schema.ts';

export function buildTransportSchemas(media: VideoMediaSchemas) {
  const { byteCount, closed, cursor, digest, id, nextCursor, part, territories, trackName, uuidPattern } = media;

  // Clients reserve whole immutable parts. The server alone generates manifests.
  // The storage namespace admits 1..32768 plus media init at zero.
  const index = '(?:[1-9][0-9]{0,3}|[12][0-9]{4}|3[01][0-9]{3}|32[0-6][0-9]{2}|327[0-5][0-9]|3276[0-8])';
  const partName = trackName + '-(?:0\\.m4s|' + index + '\\.(?:m4s|jpg|vtt|bin))';
  const resourceName = '(?:' + partName + '|(?:master|' + trackName + ')\\.m3u8)';
  const object = { packageRevisionId: id, name: t.String({ pattern: '^' + partName + '$' }) };
  const etag = t.String({ pattern: '^[\\w-][\\w.-]{0,127}$' });
  const batch = { minItems: 1, maxItems: 32 };

  const transportRequests = {
    reserve: t.Object({ id, parts: t.Array(part, batch) }, closed),
    inventory: t.Object({ id, cursor: t.Optional(cursor) }, closed),
    'upload-admission': t.Object(object, closed),
    confirm: t.Object({ ...object, etag, byteCount, sha256: digest }, closed),
    'playback-admission': t.Object(
      {
        handle: t.String({ pattern: '^' + handlePattern + '$' }),
        name: t.String({ pattern: '^' + resourceName + '$' }),
      },
      closed,
    ),
  };

  const types = [
    videoPartMediaType({ kind: 'video', index: 0 }),
    videoPartMediaType({ kind: 'video', index: 1 }),
    videoPartMediaType({ kind: 'audio', index: 0 }),
    videoPartMediaType({ kind: 'audio', index: 1 }),
    videoPartMediaType({ kind: 'poster', index: 1 }),
    videoPartMediaType({ kind: 'subtitle', index: 1 }),
    videoPartMediaType({ kind: 'master', index: 1 }),
  ];
  const mediaType = t.Enum(types);
  const confirmed = t.Boolean();
  const url = t.String({ pattern: '^/media/video/upload/' + uuidPattern + '/' + partName + '$' });
  const key = (name: string) => t.String({ pattern: '^v/' + uuidPattern + '/' + name + '$' });

  const transportResponses = {
    reserve: t.Object({ slots: t.Array(t.Object({ part, url, mediaType, confirmed }, closed), batch) }, closed),
    inventory: t.Object(
      { items: t.Array(t.Object({ ...part.properties, confirmed }, closed), { maxItems: 128 }), nextCursor },
      closed,
    ),
    'upload-admission': t.Object({ key: key(partName), byteCount, sha256: digest, mediaType }, closed),
    confirm: t.Object({ confirmed: t.Literal(true) }, closed),
    'playback-admission': t.Object(
      {
        key: key(resourceName),
        byteCount,
        sha256: digest,
        mediaType: t.Enum([...types, 'application/vnd.apple.mpegurl']),
        etag,
        territories,
      },
      closed,
    ),
  };
  return { transportRequests, transportResponses };
}

import { t } from 'elysia';
import type { Static } from 'typebox';

export const chunkBytes = 524_288;
export const pageSize = 128;
export const closed = { additionalProperties: false } as const;
export const id = t.String({ pattern: '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$' });
const digest = t.String({ pattern: '^[0-9a-f]{64}$' });
const portableId = t.String({ pattern: '^[A-Za-z0-9_-]{1,128}$' });
export const start = t.Object(
  {
    snapshotId: id,
    savedAt: t.String({
      format: 'date-time',
      pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\\.[0-9]{3}Z$',
    }),
    nativeScope: t.Union([digest, t.Null()]),
    sourceDevice: t.String({ pattern: '^[0-9a-f]{12}$' }),
    gameVersion: t.Union([t.String({ minLength: 1, maxLength: 128 }), t.Null()]),
    profileId: portableId,
    kind: t.Union([t.Literal('vn-save'), t.Literal('minecraft-world'), t.Literal('local-save')]),
    worldId: t.Union([portableId, t.Null()]),
    parentId: t.Union([id, t.Null()]),
    bytes: t.Integer({ minimum: 1, maximum: 2 * 1024 ** 3 }),
    sha256: digest,
  },
  closed,
);
export const snapshot = t.Object(
  {
    ...start.properties,
    generation: t.Integer({ minimum: 1, maximum: 2147483647 }),
    createdAt: t.String({ format: 'date-time' }),
    state: t.Union([t.Literal('uploading'), t.Literal('complete')]),
    nextChunk: t.Integer({ minimum: 0, maximum: 4096 }),
  },
  closed,
);
export const inventory = t.Object(
  {
    snapshots: t.Array(snapshot, { maxItems: pageSize }),
    next: t.Union([t.Integer({ minimum: 1, maximum: 2147483647 }), t.Null()]),
    usedFiles: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    reservedFiles: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    quotaFiles: t.Union([t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }), t.Null()]),
    usedBytes: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    chargedBytes: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    reservedBytes: t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
    quotaBytes: t.Union([t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }), t.Null()]),
  },
  closed,
);
export const chunk = t.Object(
  {
    base64: t.String({ minLength: 4, maxLength: 4 * Math.ceil(chunkBytes / 3) }),
    sha256: digest,
  },
  closed,
);
export type Input = Static<typeof start>;
export type Snapshot = Static<typeof snapshot>;
export type Chunk = Static<typeof chunk>;

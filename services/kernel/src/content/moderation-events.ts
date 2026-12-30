import { Type, type Static } from 'typebox';

const UUID = Type.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });

// The home is sufficient for late-item recovery after the source party was cleared.
const appealParty = Type.Object(
  { appealId: UUID, partyRoute: Type.Integer({ minimum: 0, maximum: 65535 }) },
  { additionalProperties: false },
);

const manuscriptDecision = Type.Object(
  {
    targetKind: Type.Literal('manuscript'),
    targetId: UUID,
    securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }),
  },
  { additionalProperties: false },
);

export const MODERATION_EVENTS = {
  'com.rezics.content.manuscript.restricted.v1': manuscriptDecision,
  'com.rezics.content.manuscript.restored.v1': manuscriptDecision,
  'com.rezics.content.manuscript.trashed.v1': Type.Object(
    { catalogueId: UUID, documentId: UUID },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.untrashed.v1': Type.Object(
    { catalogueId: UUID, documentId: UUID },
    { additionalProperties: false },
  ),
  'com.rezics.content.manuscript.erased.v1': Type.Object(
    { catalogueId: UUID, documentId: UUID },
    { additionalProperties: false },
  ),
  'com.rezics.content.moderation.appeal-created.v1': appealParty,
  'com.rezics.content.moderation.appeal-resolved.v1': appealParty,
  'com.rezics.content.moderation.publication-signal-reviewed.v1': Type.Object(
    { boardId: UUID, signalId: UUID },
    { additionalProperties: false },
  ),
  'com.rezics.content.moderation.takedown.v1': Type.Object(
    {
      targetKind: Type.Union([Type.Literal('board'), Type.Literal('thread'), Type.Literal('post')]),
      targetId: UUID,
      // Keep the database bigint value lossless across JSON and JavaScript.
      securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.moderation.restored.v1': Type.Object(
    {
      targetKind: Type.Union([Type.Literal('thread'), Type.Literal('post')]),
      targetId: UUID,
      securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.moderation.revision-restricted.v1': Type.Object(
    {
      targetKind: Type.Literal('post'),
      targetId: UUID,
      revisionId: UUID,
      mode: Type.Union([Type.Literal('public'), Type.Literal('hard')]),
      securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.moderation.revision-restored.v1': Type.Object(
    {
      targetKind: Type.Literal('post'),
      targetId: UUID,
      revisionId: UUID,
      securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.post.erased.v1': Type.Object(
    {
      postId: UUID,
      securityRevision: Type.String({ pattern: '^[1-9][0-9]*$' }),
      accountErasure: Type.Optional(Type.Literal(true)),
    },
    { additionalProperties: false },
  ),
  'com.rezics.content.moderation.erasure.v1': Type.Object(
    { threadId: UUID, postIds: Type.Array(UUID, { maxItems: 100 }), mediaIds: Type.Array(UUID, { maxItems: 100 }) },
    { additionalProperties: false },
  ),
} as const;

export type ModerationEventType = keyof typeof MODERATION_EVENTS;
export type ModerationEventData<T extends ModerationEventType> = Static<(typeof MODERATION_EVENTS)[T]>;

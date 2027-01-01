import type { Static } from 'typebox';
import * as T from 'typebox/type';

const closed = { additionalProperties: false } as const;
const id = T.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$', maxLength: 36 });
const version = T.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const scoped = [
  T.Object({ kind: T.Literal('realm.active'), realmId: id }, closed),
  T.Object({ kind: T.Literal('thread.viewing'), threadId: id }, closed),
  T.Object({ kind: T.Literal('thread.replying'), threadId: id, parentId: T.Optional(id) }, closed),
  T.Object({ kind: T.Literal('post.editing'), threadId: id, postId: id }, closed),
  T.Object({ kind: T.Literal('conversation.typing'), conversationId: id, membershipId: id }, closed),
] as const;
export const PresenceActivitySchema = T.Union([T.Object({ kind: T.Literal('online') }, closed), ...scoped]);
export const PresenceTopicSchema = T.Union([
  T.Object({ kind: T.Literal('account'), accountId: id }, closed),
  ...scoped,
]);
export const PresencePreferencesSchema = T.Object(
  {
    visibility: T.Union([T.Literal('everyone'), T.Literal('mutual'), T.Literal('nobody')]),
    replying: T.Boolean(),
    editing: T.Boolean(),
    typing: T.Boolean(),
    statistics: T.Boolean(),
    invisible: T.Boolean(),
    hiddenAccountIds: T.Array(id, { maxItems: 64, uniqueItems: true }),
  },
  closed,
);
export const PresencePreferenceStateSchema = T.Object({ version, value: PresencePreferencesSchema }, closed);
export const PresenceClientSchema = T.Object({ clientId: id, sequence: version }, closed);
export const PresenceHeartbeatSchema = T.Object(
  {
    ...PresenceClientSchema.properties,
    activities: T.Array(PresenceActivitySchema, { maxItems: 6, uniqueItems: true }),
  },
  closed,
);
export const PresenceSubscriptionSchema = T.Object(
  {
    topics: T.Array(PresenceTopicSchema, { maxItems: 49, uniqueItems: true }),
  },
  closed,
);
export const PresenceUserSchema = T.Object({ accountId: id, name: T.String({ maxLength: 256 }) }, closed);
export const PresenceViewSchema = T.Object(
  {
    users: T.Array(PresenceUserSchema, { maxItems: 3 }),
    count: T.Optional(T.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER })),
    online: T.Optional(T.Boolean()),
    recent: T.Optional(T.Boolean()),
    latestPostId: T.Optional(T.Union([id, T.Null()])),
    latestPostAt: T.Optional(T.String({ maxLength: 40 })),
  },
  closed,
);
export const PresenceSnapshotSchema = T.Object(
  {
    views: T.Array(T.Union([PresenceViewSchema, T.Null()]), { maxItems: 49 }),
  },
  closed,
);

export type PresenceTopic = Static<typeof PresenceTopicSchema>;
export type PresenceActivity = Static<typeof PresenceActivitySchema>;
export type PresencePreferences = Static<typeof PresencePreferencesSchema>;
export type PresencePreferenceState = Static<typeof PresencePreferenceStateSchema>;
export type PresenceHeartbeat = Static<typeof PresenceHeartbeatSchema>;
export type PresenceSubscription = Static<typeof PresenceSubscriptionSchema>;
export type PresenceUser = Static<typeof PresenceUserSchema>;
export type PresenceView = Static<typeof PresenceViewSchema>;
export type PresenceSnapshot = Static<typeof PresenceSnapshotSchema>;
export type PresenceEvent =
  | { kind: 'snapshot'; data: PresenceSnapshot }
  | { kind: 'message' | 'inbox' | 'privacy' | 'ready' };

export { defaultPresencePreferences } from './presence-policy.ts';

const invitationScope = { conversationId: id, membershipId: id };
const playText = (maxLength: number) => T.String({ minLength: 1, maxLength, pattern: '^[^\\x00-\\x1f\\x7f]+$' });
const playDetails = {
  game: playText(80),
  build: playText(48),
  mods: T.Array(playText(64), { maxItems: 24, uniqueItems: true }),
  slots: T.Integer({ minimum: 1, maximum: 999 }),
};
const server = T.String({ minLength: 1, maxLength: 160, pattern: '^[a-zA-Z0-9.:[\\]_-]+$' });
export const PlayInvitationSchema = T.Union([
  T.Object({ ...invitationScope, kind: T.Literal('inspect') }, closed),
  T.Object({ ...invitationScope, kind: T.Literal('offer'), ...playDetails, server }, closed),
  T.Object({ ...invitationScope, kind: T.Union([T.Literal('close'), T.Literal('full')]), invitationId: id }, closed),
  T.Object(
    { ...invitationScope, kind: T.Literal('join'), invitationId: id, build: playDetails.build, mods: playDetails.mods },
    closed,
  ),
]);
export const PlayInvitationViewSchema = T.Union([
  T.Object(
    {
      state: T.Literal('open'),
      invitationId: id,
      host: T.Boolean(),
      remainingMs: T.Integer({ minimum: 1, maximum: 300000 }),
      ...playDetails,
    },
    closed,
  ),
  T.Object({ state: T.Literal('joined'), server }, closed),
  T.Object(
    { state: T.Union([T.Literal('empty'), T.Literal('full'), T.Literal('ended'), T.Literal('different')]) },
    closed,
  ),
]);
export type PlayInvitation = Static<typeof PlayInvitationSchema>;
export type PlayInvitationView = Static<typeof PlayInvitationViewSchema>;
export function playDifferences(
  host: { build: string; mods: readonly string[] },
  guest: { build: string; mods: readonly string[] },
) {
  return {
    build: host.build.trim() !== guest.build.trim(),
    missing: host.mods.filter((mod) => !guest.mods.includes(mod)),
    extra: guest.mods.filter((mod) => !host.mods.includes(mod)),
  };
}

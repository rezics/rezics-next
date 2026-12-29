import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { RealmVisibilitySchema, RealmJoinPolicySchema } from './realm-policy.ts';
import type { FollowingRealmActions, FollowingRealmDestination } from '../library/contract/presentation.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
export const RealmEntryAvatarSchema = t.Union([
  t.Object(
    {
      state: t.Literal('available'),
      mediaId: id,
      realmId: id,
      format: t.Union([t.Literal('avif'), t.Literal('webp')]),
      width: t.Integer({ minimum: 1, maximum: 2560 }),
    },
    closed,
  ),
  t.Object({ state: t.Union([t.Literal('none'), t.Literal('withheld'), t.Literal('unavailable')]) }, closed),
]);
export function RealmEntryPresentationSchema() {
  return memoizedValue(RealmEntryPresentationSchema, () =>
    t.Object(
      {
        identity: t.Object(
          {
            kind: t.Literal('realm'),
            id,
            name: t.String({ minLength: 1, maxLength: 1024 }),
          },
          closed,
        ),
        visibility: RealmVisibilitySchema,
        joinPolicy: RealmJoinPolicySchema,
        avatar: RealmEntryAvatarSchema,
      },
      closed,
    ),
  );
}
const advice = t.Union([t.Literal('allowed'), t.Literal('disabled'), t.Literal('unavailable'), t.Literal('sign-in')]);
export const RealmEntryFollowSchema = t.Union([
  t.Object({ state: t.Literal('current'), following: t.Boolean(), action: advice }, closed),
  t.Object({ state: t.Union([t.Literal('sign-in'), t.Literal('unavailable')]) }, closed),
]);
const destination = t.Union([
  t.Object(
    { kind: t.Literal('realm'), realmId: id, address: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]) },
    closed,
  ),
  t.Object({ kind: t.Literal('unavailable') }, closed),
]);
export const RealmEntryRowSchema = t.Object(
  {
    id,
    destination,
    entry: t.Union([advice, t.Literal('preview')]),
    admission: advice,
    follow: RealmEntryFollowSchema,
  },
  closed,
);
export const RealmEntryPageSchema = t.Object(
  {
    reader: t.Union([id, t.Null()]),
    rows: t.Array(RealmEntryRowSchema, { maxItems: 100 }),
  },
  closed,
);
export type RealmEntryPresentation = Static<ReturnType<typeof RealmEntryPresentationSchema>>;
export type RealmEntryFollow = Static<typeof RealmEntryFollowSchema>;
export type RealmEntryRow = Static<typeof RealmEntryRowSchema>;
export type RealmEntryPage = Static<typeof RealmEntryPageSchema>;
/** Native observations stay inside the request. Bindings are never response fields. */
export type RealmEntryCard = Readonly<{
  id: string;
  address: string | null;
  title: string;
  description: string;
  binding: string;
  presentation: RealmEntryPresentation;
  destination: FollowingRealmDestination;
  actions: FollowingRealmActions;
}>;

import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Static } from 'typebox';
import { RealmJoinPolicySchema } from './realm-policy.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ format: 'uuid' });
const instant = t.String({ format: 'date-time' });
const message = t.String({ maxLength: 500 });
const state = t.Union([
  t.Literal('pending'),
  t.Literal('approved'),
  t.Literal('accepted'),
  t.Literal('withdrawn'),
  t.Literal('rejected'),
  t.Literal('declined'),
  t.Literal('revoked'),
  t.Literal('expired'),
]);
const entry = {
  id,
  accountId: id,
  kind: t.Union([t.Literal('request'), t.Literal('invitation')]),
  state,
  message,
  createdAt: instant,
  expiresAt: instant,
};
const admission = t.Object(entry, closed);
const identity = t.Object(
  {
    handle: t.Union([t.String({ maxLength: 64 }), t.Null()]),
    displayName: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
  },
  closed,
);
export function admissionPageSchema() {
  return memoizedValue(admissionPageSchema, () =>
    t.Object(
      {
        realmId: id,
        title: t.String({ minLength: 1, maxLength: 1024 }),
        joinPolicy: RealmJoinPolicySchema,
        items: t.Array(
          t.Object({ ...entry, state: t.Literal('pending'), identity: t.Union([identity, t.Null()]) }, closed),
          { maxItems: 20 },
        ),
        next: t.Union([t.String({ maxLength: 4096 }), t.Null()]),
      },
      closed,
    ),
  );
}
export function ownAdmissionSchema() {
  return memoizedValue(ownAdmissionSchema, () =>
    t.Object(
      {
        realmId: id,
        title: t.String({ minLength: 1, maxLength: 1024 }),
        joinPolicy: RealmJoinPolicySchema,
        member: t.Boolean(),
        settlement: t.Union([
          t.Literal('none'),
          t.Literal('processing'),
          t.Literal('joined'),
          t.Literal('ended'),
          t.Literal('failed'),
        ]),
        entry: t.Union([admission, t.Null()]),
      },
      closed,
    ),
  );
}

export const ownAdmissionInput = t.Union([
  t.Object({ action: t.Literal('request'), message: t.Optional(message) }, closed),
  t.Object({ action: t.Union([t.Literal('withdraw'), t.Literal('accept'), t.Literal('decline')]), id }, closed),
]);
export const manageAdmissionInput = t.Union([
  t.Object({ action: t.Literal('invite'), accountId: id }, closed),
  t.Object(
    { action: t.Union([t.Literal('approve'), t.Literal('reject'), t.Literal('revoke')]), id, accountId: id },
    closed,
  ),
]);
export const admissionReceiptSchema = t.Object(
  { id, state, workflowId: t.Union([t.String({ minLength: 1, maxLength: 200 }), t.Null()]) },
  closed,
);

export type OwnAdmission = Static<ReturnType<typeof ownAdmissionSchema>>;
export type AdmissionPage = Static<ReturnType<typeof admissionPageSchema>>;
export type AdmissionEntry = Static<typeof admission>;
export type OwnAdmissionInput = Static<typeof ownAdmissionInput>;
export type ManageAdmissionInput = Static<typeof manageAdmissionInput>;
export type AdmissionReceipt = Static<typeof admissionReceiptSchema>;

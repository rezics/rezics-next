import { t } from 'elysia';
import type { Static } from 'typebox';
import { PublicDiscussionClassificationsQuery } from './classification-schemas.ts';
import { ClassificationRevision } from './discussion-classification.ts';
import { ContentIdSchema as id } from './schemas.ts';

export const DISCUSSION_VIEW_LIMIT = 20;
const closed = { additionalProperties: false } as const;
// Reply search has its own private request. Only stable managed-list operands can be saved.
export const DiscussionViewSelectionSchema = t.Omit(
  PublicDiscussionClassificationsQuery,
  ['fieldsOnly', 'cursor'],
  closed,
);
const name = t.String({ minLength: 1, maxLength: 80 });
const revision = t.Integer({ minimum: 1, maximum: 2147483647 });
const named = { name, realmId: id, selection: DiscussionViewSelectionSchema };
const view = t.Object({ viewId: id, ...named, revision, subscribed: t.Boolean(), supportsAlerts: t.Boolean() }, closed);
export const DiscussionViewListSchema = t.Object({ views: t.Array(view, { maxItems: DISCUSSION_VIEW_LIMIT }) }, closed);
export const DiscussionViewChangeSchema = t.Union([
  t.Object(
    {
      action: t.Literal('save'),
      ...named,
      policyRevision: ClassificationRevision,
      viewId: t.Optional(id),
      expectedRevision: t.Integer({ minimum: 0, maximum: 2147483646 }),
    },
    closed,
  ),
  t.Object(
    {
      action: t.Union([t.Literal('subscribe'), t.Literal('unsubscribe'), t.Literal('remove')]),
      viewId: id,
      expectedRevision: revision,
    },
    closed,
  ),
]);
export const DiscussionViewReceiptSchema = t.Object({ viewId: id, revision }, closed);
export type DiscussionViewSelection = Static<typeof DiscussionViewSelectionSchema>;
export type DiscussionView = Static<typeof view>;
export type DiscussionViewChange = Static<typeof DiscussionViewChangeSchema>;
export type DiscussionViewList = Static<typeof DiscussionViewListSchema>;

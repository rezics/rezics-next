import { t } from 'elysia';
import type { Static } from 'typebox';

export const ReplyStatus = t.Union([t.Literal('no-replies'), t.Literal('unaccepted'), t.Literal('answered')]);
export type ReplyStatus = Static<typeof ReplyStatus>;
export const DiscussionActivitySchema = t.Object(
  {
    replyStatus: t.Union([ReplyStatus, t.Literal('unknown')]),
    latestReply: t.Optional(
      t.Object(
        {
          postId: t.String({ format: 'uuid' }),
          at: t.String({ format: 'date-time' }),
        },
        { additionalProperties: false },
      ),
    ),
  },
  { additionalProperties: false },
);
export type DiscussionActivity = Static<typeof DiscussionActivitySchema>;

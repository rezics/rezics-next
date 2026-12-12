import { accessClock } from '../access/access-clock.ts';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import type { Access } from '../request/access.ts';
import type { Effect } from '../events/effects.ts';
import { newId, routeOf } from '../route/route.ts';
import { CONTENT_EVENTS, type ContentEventData } from './events.ts';
import { finalizeOptionalNotice } from './notices.ts';
import { deadlineFor } from '../request/deadline.ts';
import { postNoticeReadable, readPostNoticeSource } from './post-notice-source.ts';
import readRecipient from './read-reply-notice-recipient.sql';

const postPublished = 'com.rezics.content.post.published.v1';

/** registerEffects records this entire outcome in its single effect.run DBOS step.
 * A denied send returns successfully, so workflow replay never reevaluates it. */
export function createReplyNoticeEffect(pool: Pool, access: Access): Effect {
  return {
    name: 'content_reply_notice',
    types: [postPublished],
    async run(event) {
      if (event.type !== postPublished || !Value.Check(CONTENT_EVENTS()[postPublished], event.data))
        throw new TypeError('Invalid reply notice source event');
      const data = event.data as ContentEventData<typeof postPublished>;
      const route = routeOf(data.threadId);
      if (route === null || routeOf(data.itemId) !== route || routeOf(data.revisionId) !== route)
        throw new TypeError('Invalid reply notice content route');
      const deadline = deadlineFor(5000);
      const recipient = await readPostNoticeSource(pool, route, deadline, (client) =>
        readRecipient.run(client, {
          route,
          thread_id: data.threadId,
          post_id: data.itemId,
          revision_id: data.revisionId,
          actor_id: data.actorId,
        }),
      );
      if (!recipient || recipient.author_account_id === data.actorId) return;
      const accountId = recipient.author_account_id;
      const readable = await postNoticeReadable(pool, access, accountId, route, data, deadline);
      await finalizeOptionalNotice(
        pool,
        {
          recipientId: accountId,
          noticeId: newId(routeOf(accountId)!),
          kind: 'reply',
          actorId: data.actorId,
          threadId: data.threadId,
          postId: data.itemId,
          sourceId: data.itemId,
          decisionId: null,
          reportId: null,
          createdAt: new Date(event.time),
        },
        readable,
        deadline,
        accessClock(access),
      );
    },
  };
}

import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { accessClock } from '../access/access-clock.ts';
import type { Effect } from '../events/effects.ts';
import type { CloudEvent } from '../events/log.ts';
import type { Access } from '../request/access.ts';
import { deadlineFor } from '../request/deadline.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { changeReadable, changeSource, type ChangeSource } from './discussion-notice-source.ts';
import { CONTENT_EVENTS, type ContentEventData } from './events.ts';
import { finalizeOptionalNotice, NOTICE_RETENTION_MS } from './notices.ts';
import { deliverThreadWatches } from './watch-notices.ts';

const answer = 'com.rezics.content.thread.accepted-answer.changed.v1';
const status = 'com.rezics.content.thread.status.changed.v1';

function sourceOf(event: CloudEvent) {
  const { type, data, subject: threadId } = event;
  if ((type !== answer && type !== status) || !threadId || !Value.Check(CONTENT_EVENTS()[type], data))
    throw new TypeError('Invalid discussion change');
  const route = routeOf(threadId);
  const publishedAt = new Date(event.time);
  const { actorId, selectionId: sourceId } = data as ContentEventData<typeof answer>;
  if (
    route === null ||
    routeOf(sourceId) !== route ||
    routeOf(actorId) === null ||
    !Number.isFinite(publishedAt.getTime()) ||
    !event.source.startsWith(`urn:rezics:log:${partitionOf(route)}.`)
  )
    throw new TypeError('Invalid discussion change identity');
  const kind: ChangeSource['kind'] = type === answer ? 'answer_change' : 'status_change';
  return { kind, threadId, route, actorId, sourceId, publishedAt };
}

export function createDiscussionNoticeEffect(pool: Pool, access: Access, routeKey: Uint8Array): Effect {
  return {
    name: 'content_discussion_change_notice',
    types: [answer, status],
    async run(event) {
      const input = sourceOf(event);
      const { kind, actorId, threadId, sourceId, publishedAt } = input;
      const clock = accessClock(access);
      if (publishedAt.getTime() < clock().getTime() - NOTICE_RETENTION_MS) return;
      const deps = { pool, access, routeKey, clock };
      const current = await changeSource(deps, input, deadlineFor(30_000));
      if (!current) return;
      const send = async (recipientId: string, watchId?: string) => {
        if (recipientId === actorId) return;
        const deadline = deadlineFor(30_000);
        const readable = await changeReadable(deps, input, current, recipientId, deadline);
        await finalizeOptionalNotice(
          pool,
          {
            recipientId,
            noticeId: newId(routeOf(recipientId)!),
            kind,
            actorId,
            threadId,
            postId: current.postId,
            decisionId: null,
            reportId: null,
            sourceId,
            createdAt: publishedAt,
          },
          readable,
          deadline,
          clock,
          watchId ? { watchId, threadId, publishedAt } : undefined,
        );
      };
      // An opted-in author is independently eligible. Their own watch cannot veto or duplicate this send.
      if (current.authorId) await send(current.authorId);
      await deliverThreadWatches(pool, input, async ({ watcher_account_id, watch_id }) => {
        if (watcher_account_id !== current.authorId) await send(watcher_account_id, watch_id);
      });
    },
  };
}

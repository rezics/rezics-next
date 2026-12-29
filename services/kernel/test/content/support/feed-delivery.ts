import { createFeedActivityStore } from '../../../src/content/feed-activity.ts';
import { feedRoute } from '../../../src/content/feed-activity-target.ts';
import type { ReactionRelayBase } from '../reaction-relay-convergence-fixture.ts';

// Only delivery is driven explicitly. Follow checks, thread disclosure and reaction reads stay native.
export async function deliverThread(world: ReactionRelayBase, realmId: string, threadId: string) {
  const store = createFeedActivityStore({
    clock: () => new Date(),
    pool: world.system.database.pool,
    tokens: world.system.tokenKeys,
  });
  const {
    rows: [event],
  } = await world.system.database.pool.query<{
    partition_no: number;
    epoch: number;
    position: string;
    event_seq: number;
    data: { activityAt: string };
  }>(
    `SELECT partition_no,epoch,position::text,event_seq,data FROM core.outbox
          WHERE type='com.rezics.content.thread.created.v1' AND data->>'threadId'=$1`,
    [threadId],
  );
  if (!event) throw new Error('Native thread creation event missing');
  const reasonTarget = { type: 'realm' as const, id: realmId };
  await store.applyFollowingActivity(
    {
      accountId: world.other.accountId,
      reasonTarget,
      activity: {
        id: `${event.partition_no}.${event.epoch}.${event.position}.${event.event_seq}:realm:${realmId}`,
        source: {
          partition: event.partition_no,
          epoch: event.epoch,
          position: event.position,
          eventIndex: event.event_seq,
        },
        occurredAt: event.data.activityAt,
        target: reasonTarget,
        object: {
          owner: 'content',
          kind: 'thread',
          route: feedRoute(threadId),
          id: threadId,
          threadId,
        },
      },
    },
    Date.now() + 30_000,
  );
}

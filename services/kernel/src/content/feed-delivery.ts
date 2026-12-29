import type { Pool } from 'pg';
import { jsonParameter } from '../database/json.ts';
import { lookupEventType } from '../events/catalogue.ts';
import type { CloudEvent } from '../events/log.ts';
import { FollowCountUnavailableError } from '../library/contract/index.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf } from '../route/route.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { createFeedActivityStore, type ActivityRef } from './feed-activity.ts';
import { feedRoute, type FeedActivityTarget } from './feed-activity-target.ts';
import { feedSnapshot } from './feed-snapshot.ts';
import readOutboxEvent from './read-outbox-event-index.sql';

// Fanout and backfill may run before the cold Follow sweep covers their inverse.
// Retry the same idempotent page. Absence, bad cursors and permanent failures retain their own handling.
export const FOLLOW_ACTIVITY_PAGE_RETRIES = Object.freeze({
  get retriesAllowed(): typeof COMMAND_STEP_RETRIES.retriesAllowed {
    return COMMAND_STEP_RETRIES.retriesAllowed;
  },
  get intervalSeconds(): typeof COMMAND_STEP_RETRIES.intervalSeconds {
    return COMMAND_STEP_RETRIES.intervalSeconds;
  },
  get backoffRate(): typeof COMMAND_STEP_RETRIES.backoffRate {
    return COMMAND_STEP_RETRIES.backoffRate;
  },
  get maxAttempts(): typeof COMMAND_STEP_RETRIES.maxAttempts {
    return COMMAND_STEP_RETRIES.maxAttempts;
  },
  shouldRetry: (error: unknown) =>
    error instanceof FollowCountUnavailableError || COMMAND_STEP_RETRIES.shouldRetry(error),
} satisfies typeof COMMAND_STEP_RETRIES);

/** Verify the original native envelope and recover its real event index. Sequence is not eventIndex. */
export async function feedEventSource(
  pool: Pool,
  event: CloudEvent,
  anchorId: string,
  deadline: number,
): Promise<ActivityRef['source']> {
  const match = /^urn:rezics:log:(0|[1-9][0-9]*)\.([1-9][0-9]*)$/.exec(event.source);
  const route = feedRoute(anchorId);
  const partition = Number(match?.[1]);
  const epoch = Number(match?.[2]);
  if (
    !match ||
    partition !== partitionOf(route) ||
    !Number.isSafeInteger(epoch) ||
    epoch > 2147483647 ||
    event.specversion !== '1.0' ||
    event.datacontenttype !== 'application/json' ||
    !/^[0-9]{19}$/.test(event.sequence) ||
    BigInt(event.sequence) < 1n ||
    BigInt(event.sequence) > 9223372036854775807n ||
    !lookupEventType(event.type)?.Check(event.data)
  )
    throw new TypeError('Invalid native feed event');
  const position = BigInt(event.sequence);
  const eventIndex = await feedSnapshot(pool, route, deadline, async (client) => {
    const home = await readPartition(client, partition);
    if (!home || home.epoch < epoch || (home.epoch === epoch && home.position < position))
      throw new Error('Feed event source is unavailable');
    const rows = await readOutboxEvent.run(client, {
      partition_no: partition,
      position,
      epoch,
      id: event.id,
      type: event.type,
      subject: event.subject ?? null,
      data: jsonParameter(event.data),
    });
    const row = rows[0];
    if (
      rows.length !== 1 ||
      !row ||
      !Number.isInteger(row.event_seq) ||
      row.event_seq < 0 ||
      row.event_seq >= row.event_count ||
      row.event_count > 1000
    )
      throw new TypeError('Feed event is not its native committed fact');
    return row.event_seq;
  });
  return { partition, epoch, position: position.toString(), eventIndex };
}

export const FEED_REFERENCE_CAP = 2000;
export type FeedBackfillInput = { accountId: string; target: FeedActivityTarget; cursor?: string; examined: number };

/** Library has confirmed inverse coverage. Read the original reason's inventory and release
 * its snapshot before delivering candidates in separate viewer-home commands. */
export function createFeedBackfillPage(
  deps: Parameters<typeof createFeedActivityStore>[0],
  stepDeadline: () => number,
) {
  const activityStore = createFeedActivityStore(deps);
  return async (input: FeedBackfillInput) => {
    const inventory = await activityStore.pageTargetActivity(
      input.target,
      { limit: 128, ...(input.cursor ? { cursor: input.cursor } : {}) },
      stepDeadline(),
    );
    for (const activity of inventory.activities.slice(0, FEED_REFERENCE_CAP - input.examined)) {
      await activityStore.applyFollowingActivity(
        { accountId: input.accountId, reasonTarget: activity.target, activity },
        stepDeadline(),
      );
    }
    const examined = input.examined + inventory.activities.length;
    return inventory.next && examined < FEED_REFERENCE_CAP ? { cursor: inventory.next, examined } : null;
  };
}

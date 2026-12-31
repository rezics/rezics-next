import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { lookupEventType } from '../events/catalogue.ts';
import type { CloudEvent } from '../events/log.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { WORK_QUEUES } from '../work/queues.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { authoritativeTimeValue, CommandUnavailableError, noEffect, runCommand } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { deadlineFor } from '../request/deadline.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';
import { createFollowActivitySource } from '../library/follow-activity.ts';
import { librarySemanticObservations } from '../library/semantic-observation.ts';
import { coordinateContentEffect } from './effect-source.ts';
import { feedEventSource, FOLLOW_ACTIVITY_PAGE_RETRIES } from './feed-delivery.ts';
import { feedSnapshot } from './feed-snapshot.ts';
import {
  createFeedActivityStore,
  FEED_RETENTION_MS,
  feedEventKey,
  validateActivity,
  type ActivityRef,
  type FeedActivityObject,
} from './feed-activity.ts';
import { feedRoute, type FeedActivityTarget } from './feed-activity-target.ts';
import readThread from './read-thread.sql';
import dueFanout from './feed-fanout-due.sql';
import claimFanout from './feed-fanout-claim.sql';
import settleFanout from './feed-fanout-settle.sql';
import nextFeedRetentionHome from './feed-retention-due.sql';
import feedRetentionWindow from './feed-retention-window.sql';
import { readRealmCategoryCandidates } from './realm-category-match.ts';
import { registerContentPage } from './scheduled-page.ts';

const threadCreated = 'com.rezics.content.thread.created.v1';
const postPublished = 'com.rezics.content.post.published.v1';
const activityTypes = [
  threadCreated,
  'com.rezics.content.post.created.v1',
  postPublished,
  'com.rezics.community.publication.adopted.v1',
  'com.rezics.library.collection.updated.v1',
  'com.rezics.library.collection.member.changed.v1',
  'com.rezics.library.collection.listing.changed.v1',
];

async function eventActivities(context: WorkContext, event: CloudEvent): Promise<ActivityRef[]> {
  // The catalogue check precedes interpreting any event-specific locator.
  if (!activityTypes.includes(event.type) || !lookupEventType(event.type)?.Check(event.data))
    throw new TypeError('Invalid feed event type');
  const data = event.data as Record<string, unknown>;
  const isContent = event.type.startsWith('com.rezics.content.');
  const isPublication = event.type === 'com.rezics.community.publication.adopted.v1';
  const anchor = (isContent ? data.threadId : isPublication ? data.realmId : data.collectionId) as string;
  const deadline = deadlineFor(30_000);
  const source = await feedEventSource(context.pool, event, anchor, deadline);
  const targets: FeedActivityTarget[] = [];
  let object: FeedActivityObject;
  let occurredAt: string;
  if (isContent) {
    if (data.comment === true) return [];
    const threadId = data.threadId as string;
    const itemId = data.itemId as string;
    const threadRoute = feedRoute(threadId);
    const subjectIds = data.subjectIds as string[];
    const post = event.type === 'com.rezics.content.post.created.v1';
    const publication = event.type === postPublished;
    const discussionCreated = event.type === threadCreated && data.kind === 'discussion';
    if (feedRoute(itemId) !== threadRoute || feedRoute(data.revisionId as string) !== threadRoute)
      throw new TypeError('Invalid native feed content anchor');
    if (publication) {
      if (data.kind !== 'discussion' || subjectIds.length === 0) return [];
      // Replies carry the opening's Subject references too. Only the native opening creates a Thread activity.
      const thread = await feedSnapshot(context.pool, threadRoute, deadline, (client) =>
        readThread.run(client, { route: threadRoute, id: threadId }),
      );
      const placeId = data.placeId as string;
      if (thread?.first_post_id !== itemId || thread.kind !== 'discussion' || thread.publication_place_id !== placeId)
        return [];
      const categoryIds = await readRealmCategoryCandidates(context.pool, placeId, subjectIds, deadline);
      for (const id of categoryIds) targets.push({ type: 'realm_category', id });
    }
    if (!discussionCreated) targets.push(...subjectIds.map((id) => ({ type: 'subject' as const, id })));
    if (!publication) {
      const realmId = data.placeId as string;
      const realmRoute = feedRoute(realmId);
      const realm = await feedSnapshot(
        context.pool,
        realmRoute,
        deadline,
        async (client) =>
          (
            await client.query<{ realm_id: string }>(
              "SELECT realm_id FROM community.realm WHERE route=$1 AND realm_id=$2 AND state='active'",
              [realmRoute, realmId],
            )
          ).rows[0],
      );
      if (realm) targets.push({ type: 'realm', id: realm.realm_id });
    }
    object = {
      owner: 'content',
      kind: post ? 'post' : 'thread',
      route: threadRoute,
      id: post ? itemId : threadId,
      threadId,
    };
    occurredAt = data.activityAt as string;
  } else if (isPublication) {
    const realmId = data.realmId as string;
    const realm = await feedSnapshot(
      context.pool,
      feedRoute(realmId),
      deadline,
      async (client) =>
        (
          await client.query<{ realm_id: string }>(
            "SELECT realm_id FROM community.realm WHERE route=$1 AND realm_id=$2 AND state='active'",
            [feedRoute(realmId), realmId],
          )
        ).rows[0],
    );
    if (!realm) return [];
    targets.push({ type: 'realm', id: realm.realm_id });
    const id = data.subjectId as string;
    object = {
      owner: 'semantic',
      kind: 'subject',
      route: feedRoute(id),
      id,
      realmId,
      publicationId: data.publicationId as string,
    };
    occurredAt = event.time;
  } else {
    const id = data.collectionId as string;
    const eligible = await feedSnapshot(
      context.pool,
      feedRoute(id),
      deadline,
      async (client) =>
        (
          await client.query(
            "SELECT collection_id FROM library.collection WHERE route=$1 AND collection_id=$2 AND state='active' AND visibility='public'",
            [feedRoute(id), id],
          )
        ).rows.length > 0,
    );
    if (!eligible) return [];
    targets.push({ type: 'collection', id });
    object = { owner: 'library', kind: 'collection', route: feedRoute(id), id };
    occurredAt = event.time;
  }
  return targets.map((target) => ({
    id: `${feedEventKey(source)}:${target.type}:${target.id}`,
    source,
    target,
    object,
    occurredAt: isContent ? occurredAt : new Date(occurredAt).toISOString(),
  }));
}

const leaseSeconds = 90;
type FanoutJob = {
  route: number;
  target_type: string;
  target_id: string;
  activity_id: string;
  ticket: string;
  cursor: string | null;
  resumeAt: number;
};

/** A continuation's sealed recipient cursor contains an account locator. Keep it only
 * in this worker. After a crash the next owner replays the unfinished activity from
 * the first page, using the existing idempotent viewer-home commands. */
export function createFeedFanoutPage(
  pool: Pool,
  deliver: (activity: ActivityRef, cursor: string | null) => Promise<string | null>,
) {
  const start = { after_due: '-infinity', after_ticket: '00000000-0000-0000-0000-000000000000' };
  let scan = start;
  let active: FanoutJob[] = [];

  async function advance(job: FanoutJob): Promise<FanoutJob | null> {
    const { route, target_type, target_id, activity_id } = job;
    const key = { route, target_type, target_id, activity_id, lease: Bun.randomUUIDv7() };
    const home = { maintenance: true, partition: partitionOf(route) } as const;
    const claim = (
      await runCommand(pool, { ...home, deadline: deadlineFor(10_000) }, async (tx) =>
        noEffect(
          await claimFanout.run(tx, {
            ...key,
            ticket: job.ticket,
            resume: job.cursor !== null,
            lease_seconds: leaseSeconds,
          }),
        ),
      )
    ).value;
    if (!claim) return null;

    let state: 'pending' | 'done' | 'failed';
    let cursor = job.cursor;
    let attempts = 0;
    let delay = 0;
    try {
      const activity = claim.activity as ActivityRef;
      validateActivity(activity);
      if (activity.id !== activity_id || activity.target.type !== target_type || activity.target.id !== target_id)
        throw new TypeError('Invalid feed delivery source');
      cursor = await deliver(activity, cursor);
      if (cursor !== null && (!cursor || cursor === job.cursor)) throw new Error('Feed delivery did not advance');
      state = cursor === null ? 'done' : 'pending';
    } catch (error) {
      const retry = FOLLOW_ACTIVITY_PAGE_RETRIES;
      attempts = claim.fanout_attempts + 1;
      if (attempts < retry.maxAttempts && retry.shouldRetry(error)) {
        state = 'pending';
        delay = retry.intervalSeconds * retry.backoffRate ** (attempts - 1);
      } else {
        state = 'failed';
        cursor = null;
      }
    }
    // On an uncertain commit the database still owns the next due ticket. Neither
    // a late worker nor an effect replay can rewind a successor or recreate expired work.
    const ticket = Bun.randomUUIDv7();
    const settled = (
      await runCommand(pool, { ...home, deadline: deadlineFor(10_000) }, async (tx) =>
        noEffect(
          await settleFanout.run(tx, {
            ...key,
            state,
            attempts,
            next_ticket: ticket,
            delay_seconds: delay + (cursor === null ? 0 : leaseSeconds),
          }),
        ),
      )
    ).value;
    if (!settled) return null;
    if (state === 'failed') throw new Error('Feed delivery failed');
    return cursor === null ? null : { ...job, ticket, cursor, resumeAt: performance.now() + delay * 1000 };
  }

  return async (): Promise<boolean> => {
    // One page per ready activity per turn. Fill free slots from the oldest due
    // inventory without scanning through every unavailable home in one query.
    const capacity = WORK_QUEUES.workflows.workerConcurrency;
    if (active.length < capacity) {
      const due = await withBoundedReadConnection(pool, deadlineFor(5000), (client) => dueFanout.run(client, scan));
      scan = start;
      for (const row of due) {
        const { route, target_type, target_id, activity_id, fanout_ticket: ticket } = row;
        if (!ticket || !row.due_at) throw new Error('Missing feed delivery ticket');
        if (active.some((job) => job.ticket === ticket)) continue;
        if (row.writable) {
          active.push({ route, target_type, target_id, activity_id, ticket, cursor: null, resumeAt: 0 });
          if (active.length === capacity) break;
        } else {
          scan = { after_due: row.due_at, after_ticket: ticket };
        }
      }
    }
    const now = performance.now();
    const ready = active.filter((job) => job.resumeAt <= now);
    active = active.filter((job) => job.resumeAt > now);
    const outcomes = await Promise.allSettled(ready.map(advance));
    for (const outcome of outcomes) if (outcome.status === 'fulfilled' && outcome.value) active.push(outcome.value);
    const failure = outcomes.find((outcome) => outcome.status === 'rejected');
    if (failure) throw failure.reason;
    return ready.length > 0 || scan !== start;
  };
}

const RETENTION_WINDOW = 16;

async function expireFeedHome(pool: Pool, partition: number) {
  try {
    const removed = (
      await runCommand(pool, { maintenance: true, partition, deadline: deadlineFor(30_000) }, async (tx, attempt) => {
        const cutoff = new Date(Date.parse(authoritativeTimeValue(attempt.time)) - FEED_RETENTION_MS).toISOString();
        const inventory = await tx.query(
          `DELETE FROM content.feed_activity WHERE (route,target_type,target_id,activity_id) IN
          (SELECT route,target_type,target_id,activity_id FROM content.feed_activity WHERE partition_no=$1 AND occurred_at<=$2
           ORDER BY occurred_at,route,target_type,target_id,activity_id LIMIT 128) RETURNING activity_id`,
          [partition, cutoff],
        );
        const inbox = await tx.query(
          `DELETE FROM content.feed_inbox WHERE (route,account_id,activity_id) IN
          (SELECT route,account_id,activity_id FROM content.feed_inbox WHERE partition_no=$1 AND occurred_at<=$2
           ORDER BY occurred_at,route,account_id,activity_id LIMIT 128) RETURNING activity_id`,
          [partition, cutoff],
        );
        const count = (inventory.rowCount ?? 0) + (inbox.rowCount ?? 0);
        return count
          ? {
              value: { inventory: inventory.rowCount, inbox: inbox.rowCount },
              events: [{ type: 'com.rezics.content.feed.expired.v1', data: {} }],
            }
          : noEffect({ inventory: 0, inbox: 0 });
      })
    ).value;
    return removed.inventory === 128 || removed.inbox === 128 ? 'full' : 'drained';
  } catch (error) {
    // Placement may change between the index probe and the maintenance fence.
    if (error instanceof CommandUnavailableError && (error.reason === 'fenced' || error.reason === 'moved'))
      return 'blocked';
    throw error;
  }
}

/** Start with the oldest due references. A blocked head or a larger backlog
 * switches the sweep to one bounded turn for each writable home. */
export async function expireFeedPage(pool: Pool, first?: number): Promise<boolean> {
  const retention = { retention_ms: BigInt(FEED_RETENTION_MS) };
  if (first === undefined) {
    for (let page = 0; page < RETENTION_WINDOW; page++) {
      const due = await withBoundedReadConnection(pool, deadlineFor(5000), (client) =>
        nextFeedRetentionHome.run(client, retention),
      );
      if (!due) return false;
      if (due.partition_no === null || !due.writable) return true;
      if ((await expireFeedHome(pool, due.partition_no)) === 'blocked') return true;
    }
    return true;
  }

  const homes = await withBoundedReadConnection(pool, deadlineFor(5000), (client) =>
    feedRetentionWindow.run(client, { ...retention, first_home: first, end_home: first + RETENTION_WINDOW }),
  );
  let repeat = false;
  for (const { partition_no } of homes) {
    if ((await expireFeedHome(pool, partition_no)) === 'full') repeat = true;
  }
  return repeat;
}

/** DBOS replays the recorded booleans to reconstruct each round's remaining
 * windows. A large home gets another turn only after its peers have progressed. */
export async function sweepFeedRetention(clean: (first?: number) => Promise<boolean>) {
  if (!(await clean())) return;
  let windows = Array.from({ length: Math.ceil(PARTITIONS / RETENTION_WINDOW) }, (_, i) => i * RETENTION_WINDOW);
  while (windows.length) {
    const remaining: number[] = [];
    for (const first of windows) if (await clean(first)) remaining.push(first);
    windows = remaining;
  }
}

/** Shared runtime registration only: no relay, server, SDK launch or second scheduler. */
export async function registerFeedWork(context: WorkContext): Promise<void> {
  const tokens = readMembershipWorkConfig(context.env).referenceKeys;
  const activityStore = createFeedActivityStore({ ...context, tokens });
  const followSource = createFollowActivitySource({
    ...context,
    tokens,
    workClient: context.client,
    semanticObservations: librarySemanticObservations(),
  });
  const deliver = async (activity: ActivityRef, cursor: string | null) => {
    const deadline = deadlineFor(60_000);
    const recipients = await followSource.pageRecipients(
      activity.target,
      { limit: 128, ...(cursor ? { cursor } : {}) },
      deadline,
    );
    // All foreign source reads have returned before the first viewer-home delivery transaction.
    for (const { accountId } of recipients.recipients)
      await activityStore.applyFollowingActivity({ accountId, reasonTarget: activity.target, activity }, deadline);
    return recipients.next;
  };
  context.addService(() =>
    startPageService(
      context.pool,
      { consumer: 'content_feed_fanout', activeMs: 0, idleMs: 500, retryMs: 1000 },
      createFeedFanoutPage(context.pool, deliver),
    ),
  );
  context.addEffects([
    coordinateContentEffect(context.pool, {
      name: 'content_feed_activity',
      types: activityTypes,
      async run(event) {
        for (const activity of await eventActivities(context, event))
          await activityStore.recordTargetActivity(activity, deadlineFor(30_000));
      },
    }),
  ]);

  const clean = registerContentPage((first?: number) => expireFeedPage(context.pool, first), {
    name: 'content.feedRetentionPage',
    ...COMMAND_STEP_RETRIES,
  });
  DBOS.registerWorkflow(async (_scheduledAt: Date) => sweepFeedRetention(clean), {
    name: 'content.feedRetentionSweep',
  });

  await context.client.applySchedules([
    {
      scheduleName: 'content.feedRetention',
      workflowName: 'content.feedRetentionSweep',
      schedule: '0 * * * *',
      queueName: 'workflows',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}

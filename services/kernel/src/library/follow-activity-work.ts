import type { WorkContext } from '../work/registry.ts';
import { readAccount, readMembershipWorkConfig } from './access-port.ts';
import { feedPageLimit, feedRoute } from '../content/feed-activity-target.ts';
import {
  createFeedBackfillPage,
  FEED_REFERENCE_CAP,
  feedEventSource,
  FOLLOW_ACTIVITY_PAGE_RETRIES,
  type FeedBackfillInput,
} from '../content/feed-delivery.ts';
import { feedSnapshot } from '../content/feed-snapshot.ts';
import { lookupEventType } from '../events/catalogue.ts';
import type { CloudEvent } from '../events/log.ts';
import {
  deliverFollowCount,
  resolveCountDestination,
  FollowCountTargetAbsentError,
  FollowCountUnavailableError,
} from './follow-count-target.ts';
import { readFollow } from './follow-store.ts';
import { workStepDeadline } from './collection-command-work.ts';
import { registerLibraryProjection } from './native-projection.ts';

type BackfillPage = ReturnType<typeof createFeedBackfillPage>;
type Edge = Pick<FeedBackfillInput, 'accountId' | 'target'>;

/** One leased event owns one bounded walk. Advance only after a page commits.
 * A retry uses this cursor and a replacement worker reopens the original. */
export function startFollowActivityBackfill(open: () => Promise<Edge | null>, page: BackfillPage) {
  let input: FeedBackfillInput | null | undefined;
  return async () => {
    if (input === undefined) {
      const edge = await open();
      input = edge ? { ...edge, examined: 0 } : null;
    }
    if (!input) return false;
    const next = await page(input);
    if (next) {
      if (next.examined !== input.examined + feedPageLimit() || !next.cursor || next.cursor === input.cursor)
        throw new Error('Follow activity continuation did not advance one full page');
      input = next.examined < FEED_REFERENCE_CAP ? { ...input, ...next } : null;
    } else {
      input = null;
    }
    return input !== null;
  };
}

/** Reopen the current edge on every page, including retries after a partial delivery. */
export function registerFollowActivityWork(context: WorkContext): void {
  const tokens = readMembershipWorkConfig(context.env).referenceKeys;
  const backfillPage = createFeedBackfillPage({ ...context, tokens }, workStepDeadline);
  const nativeFollow = async (accountId: string, targetId: string) => {
    const route = feedRoute(accountId);
    return feedSnapshot(context.pool, route, workStepDeadline(), async (client) => {
      const account = await readAccount(client, route, accountId);
      if (!account || account.kind !== 'actor' || account.state !== 'active' || account.fenced) return null;
      const follow = await readFollow(client, route, accountId, targetId);
      return follow?.state === 'following' ? follow : null;
    });
  };
  const page: BackfillPage = async (input) => {
    const { accountId, target } = input;
    const follow = await nativeFollow(accountId, target.id);
    if (!follow || follow.targetType !== target.type) return null;
    const key = { targetId: target.id, targetType: target.type };
    let destination;
    try {
      destination = await resolveCountDestination({ pool: context.pool }, key);
    } catch (error) {
      if (error instanceof FollowCountTargetAbsentError) return null;
      throw error;
    }
    // Establish the current inverse before reading inventory. Earlier activity
    // is covered by backfill and later fanout can see the inverse.
    await deliverFollowCount(context, { accountId, ...key });
    const covered = await feedSnapshot(
      context.pool,
      destination.route,
      workStepDeadline(),
      async (client) =>
        (
          await client.query(
            `SELECT eligible FROM library.follow_count_pair WHERE route=$1 AND target_type=$2 AND
             target_id=$3 AND account_id=$4 AND original_id=$5`,
            [destination.route, target.type, destination.targetId, accountId, target.id],
          )
        ).rows[0]?.eligible === true,
    );
    if (!covered) throw new FollowCountUnavailableError();
    // Inventory belongs to the original reason even when the inverse has moved.
    return backfillPage(input);
  };
  const start = (event: CloudEvent) =>
    startFollowActivityBackfill(async () => {
      if (!lookupEventType(event.type)?.Check(event.data) || !event.subject)
        throw new TypeError('Invalid follow activity event');
      const accountId = event.subject;
      const { targetId } = event.data as { targetId: string };
      await feedEventSource(context.pool, event, accountId, workStepDeadline());
      const follow = await nativeFollow(accountId, targetId);
      if (!follow || follow.targetType === 'zone' || follow.targetType === 'page') return null;
      return { accountId, target: { type: follow.targetType, id: targetId } };
    }, page);
  registerLibraryProjection(context, {
    name: 'library_follow_activity',
    types: ['com.rezics.library.follow.updated.v1'],
    retry: FOLLOW_ACTIVITY_PAGE_RETRIES,
    start,
    async run(event) {
      const advance = start(event);
      while (await advance()) {
        // An already queued original can finish without scheduling a child.
      }
    },
  });
}

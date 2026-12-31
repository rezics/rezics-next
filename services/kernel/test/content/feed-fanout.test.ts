import { expect, test } from 'bun:test';
import { createFeedActivityStore, type ActivityRef } from '../../src/content/feed-activity.ts';
import { FOLLOW_ACTIVITY_PAGE_RETRIES } from '../../src/content/feed-delivery.ts';
import { createFeedFanoutPage } from '../../src/content/feed-work.ts';
import { FollowCountUnavailableError } from '../../src/library/contract/index.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { openIsolatedGrowthDatabase } from '../support/isolated-growth-database.ts';

test('native feed delivery isolates concurrent walks, fences lost leases and leaves old inventory alone', async () => {
  const fixture = await openIsolatedGrowthDatabase();
  const { pool, admin } = fixture.database;
  try {
    const store = createFeedActivityStore({
      pool,
      clock: () => new Date(),
      tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(74)]]) },
    });
    const route = 0x3010;
    const partition = partitionOf(route);
    const target = newId(route);
    const activity = (position: number): ActivityRef => {
      const threadId = newId(route);
      return {
        id: `${partition}.1.${position}.0:realm:${target}`,
        source: { partition, epoch: 1, position: String(position), eventIndex: 0 },
        target: { type: 'realm', id: target },
        object: { owner: 'content', kind: 'thread', route, id: threadId, threadId },
        occurredAt: new Date().toISOString(),
      };
    };
    const record = (ref: ActivityRef) => store.recordTargetActivity(ref, Date.now() + 5000);
    const status = async (ref: ActivityRef) =>
      (
        await admin.query(
          `SELECT fanout_state, fanout_ticket, fanout_attempts FROM content.feed_activity
           WHERE route=$1 AND target_type='realm' AND target_id=$2 AND activity_id=$3`,
          [route, target, ref.id],
        )
      ).rows[0];
    const makeDue = async (ref: ActivityRef) =>
      admin.query(
        `UPDATE content.feed_activity SET fanout_due_at=statement_timestamp()-interval '1 second'
         WHERE route=$1 AND target_type='realm' AND target_id=$2 AND activity_id=$3 AND fanout_state='pending'`,
        [route, target, ref.id],
      );
    const old = activity(1);
    await admin.query(
      `INSERT INTO content.feed_activity(route,target_type,target_id,activity_id,occurred_at,activity)
       VALUES($1,'realm',$2,$3,$4,$5)`,
      [route, target, old.id, old.occurredAt, old],
    );
    await record(old);
    expect((await status(old)).fanout_state).toBeNull();

    const large = activity(2);
    const small = activity(3);
    await record(large);
    await record(small);
    const seen: (string | null)[] = [];
    const recovered = createFeedFanoutPage(pool, async (ref, cursor) => {
      expect(ref).toEqual(large);
      seen.push(cursor);
      return null;
    });
    const first = createFeedFanoutPage(pool, async (ref, cursor) => {
      if (ref.id === small.id) return null;
      expect(ref).toEqual(large);
      seen.push(cursor);
      if (cursor === null) return 'private-position';
      // Simulate the second page outliving its lease. The next worker can only
      // start at the beginning. A late completion cannot open a third page.
      await makeDue(large);
      expect(await recovered()).toBe(true);
      return 'stale-position';
    });
    expect(await first()).toBe(true);
    expect((await status(small)).fanout_state).toBe('done');
    const held = await status(large);
    expect(held.fanout_state).toBe('pending');
    await record(large);
    expect(await status(large)).toEqual(held);
    expect(await recovered()).toBe(false);
    expect(await first()).toBe(true);
    expect(seen).toEqual([null, 'private-position', null]);
    await record(large);
    expect(await status(large)).toEqual({ fanout_state: 'done', fanout_ticket: null, fanout_attempts: 0 });
    expect(await first()).toBe(false);

    const cold = activity(4);
    await record(cold);
    const retry = createFeedFanoutPage(pool, async () => {
      throw new FollowCountUnavailableError();
    });
    const { maxAttempts } = FOLLOW_ACTIVITY_PAGE_RETRIES;
    for (let attempt = 1; attempt < maxAttempts; attempt++) {
      expect(await retry()).toBe(true);
      expect(await status(cold)).toMatchObject({ fanout_state: 'pending', fanout_attempts: attempt });
      await makeDue(cold);
    }
    await expect(retry()).rejects.toThrow('Feed delivery failed');
    await record(cold);
    expect(await status(cold)).toEqual({ fanout_state: 'failed', fanout_ticket: null, fanout_attempts: maxAttempts });
    expect(await retry()).toBe(false);
  } finally {
    await fixture.close();
  }
});

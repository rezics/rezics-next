import { expect, test } from 'bun:test';
import { createFeedActivityStore, FEED_RETENTION_MS, type ActivityRef } from '../../src/content/feed-activity.ts';
import { nativeQueryValues } from '../../src/database/native-source-query.ts';
import lag from '../../src/content/feed-maintenance-lag.sql';
import due from '../../src/content/feed-retention-due.sql';
import { expireFeedPage, sweepFeedRetention } from '../../src/content/feed-work.ts';
import { newId } from '../../src/route/route.ts';
import { openGrowthDatabase } from '../support/growth-capture.ts';

test('feed retention drains writable homes across a blocked head, replay and recovery', async () => {
  const db = await openGrowthDatabase();
  const first = 673,
    second = 3661;
  const retention = { retention_ms: BigInt(FEED_RETENTION_MS) };
  const sample = async () => (await db.admin.query(lag.sql, nativeQueryValues(lag, retention))).rows[0]!;
  const outbox = async () =>
    (
      await db.admin.query<{ partition_no: number }>(
        "SELECT partition_no FROM core.outbox WHERE type='com.rezics.content.feed.expired.v1' AND partition_no=ANY($1::integer[]) ORDER BY partition_no,position,event_seq",
        [[first, second]],
      )
    ).rows.map((row) => row.partition_no);
  const seeds: [string, string][] = [];
  const store = createFeedActivityStore({
    pool: db.pool,
    clock: () => new Date(),
    tokens: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(74)]]) },
  });
  const seed = async (home: number, family: 'activity' | 'inbox', count: number, at: string, present = false) => {
    const route = home * 16,
      id = newId(route),
      target = family === 'activity' ? id : newId(route);
    seeds.push([family, id]);
    const references: ActivityRef[] = Array.from({ length: count }, (_, index) => ({
      id: `${home}.1.${index + 1}.0:subject:${target}`,
      source: { partition: home, epoch: 1, position: String(index + 1), eventIndex: 0 },
      occurredAt: new Date(at).toISOString(),
      target: { type: 'subject', id: target },
      object: { owner: 'content', kind: 'thread', id: target, threadId: target, route },
    }));
    if (present) {
      for (const ref of references) await store.recordTargetActivity(ref, Date.now() + 5000);
    } else if (family === 'activity') {
      await db.admin.query(
        `INSERT INTO content.feed_activity(route,target_type,target_id,activity_id,occurred_at,activity)
        SELECT $1,'subject',$2,r->>'id',(r->>'occurredAt')::timestamptz,r FROM jsonb_array_elements($3::jsonb) r`,
        [route, id, JSON.stringify(references)],
      );
    } else {
      await db.admin.query(
        `INSERT INTO content.feed_inbox(route,account_id,activity_id,occurred_at,activity)
        SELECT $1,$2,r->>'id',(r->>'occurredAt')::timestamptz,r FROM jsonb_array_elements($3::jsonb) r`,
        [route, id, JSON.stringify(references)],
      );
    }
    return { id, references };
  };
  const rows = async (family: 'activity' | 'inbox', home: number) => {
    const keys = seeds.filter(([kind]) => family === kind).map(([, id]) => id);
    const result =
      family === 'activity'
        ? await db.admin.query(
            'SELECT count(*)::int AS n FROM content.feed_activity WHERE partition_no=$1 AND target_id=ANY($2::uuid[])',
            [home, keys],
          )
        : await db.admin.query(
            'SELECT count(*)::int AS n FROM content.feed_inbox WHERE partition_no=$1 AND account_id=ANY($2::uuid[])',
            [home, keys],
          );
    return result.rows[0].n;
  };
  try {
    const before = await outbox();
    const recent = new Date(Date.now() - 60_000).toISOString();
    const target = await seed(first, 'activity', 1, recent, true);
    const recipient = await seed(second, 'inbox', 1, recent);
    expect(await expireFeedPage(db.pool)).toBe(false);

    await seed(first, 'inbox', 129, '2000-01-01');
    await seed(first, 'activity', 130, '2001-01-01');
    await seed(second, 'activity', 257, '2002-01-01');
    // Both oldest references have the same missing owner. Losing them at the
    // join would elect no home and strand the later, writable inventory.
    const client = await db.admin.connect();
    try {
      await client.query('BEGIN');
      // The installed authority and the activity event both reference this
      // owner. Model an absent placement only inside this rollback fixture.
      await client.query('SET LOCAL session_replication_role=replica');
      await client.query('DELETE FROM core.partition WHERE partition_no=$1', [first]);
      const head = await client.query(due.sql, nativeQueryValues(due, retention));
      expect(head.rows).toEqual([{ partition_no: first, writable: false }]);
      const snapshot = (await client.query(lag.sql, nativeQueryValues(lag, retention))).rows[0]!;
      expect(snapshot.missing_homes).toBeGreaterThan(0);
      expect(snapshot.writable_due).toBe(1);
    } finally {
      try {
        await client.query('ROLLBACK');
      } finally {
        client.release();
      }
    }
    await db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=$1", [first]);
    try {
      expect(await expireFeedPage(db.pool)).toBe(true);
      const both = await sample();
      expect(both).toMatchObject({ writable_due: 1, blocked_due: 1 });
      expect(both.blocked_overdue_seconds).toBeGreaterThan(both.writable_overdue_seconds);
      // Interrupt after the first committed window, before its result is recorded.
      expect(await expireFeedPage(db.pool, second)).toBe(true);
      expect(await rows('activity', second)).toBe(129);
      await db.admin.query(
        "UPDATE core.partition SET write_state='moved',moved_to='retention-test' WHERE partition_no=$1",
        [first],
      );
      await sweepFeedRetention((home) => expireFeedPage(db.pool, home));
      expect(await sample()).toMatchObject({ writable_due: 0, blocked_due: 1, writable_overdue_seconds: null });
      expect(await rows('activity', second)).toBe(0);
      expect(await rows('inbox', second)).toBe(1);
      expect(await rows('activity', first)).toBe(131);
      expect(await rows('inbox', first)).toBe(129);
      expect(await outbox()).toEqual([...before, second, second, second].sort((a, b) => a - b));
    } finally {
      await db.admin.query("UPDATE core.partition SET write_state='active',moved_to=NULL WHERE partition_no=$1", [
        first,
      ]);
    }
    // A recovered home is eligible again and each transaction keeps both deletion bounds.
    expect(await expireFeedPage(db.pool, first)).toBe(true);
    expect(await rows('inbox', first)).toBe(1);
    expect(await rows('activity', first)).toBe(3);
    await sweepFeedRetention((home) => expireFeedPage(db.pool, home));
    expect(await rows('activity', first)).toBe(1);
    expect(await rows('inbox', first)).toBe(0);
    expect(await expireFeedPage(db.pool)).toBe(false);
    expect(await sample()).toMatchObject({ writable_due: 0, blocked_due: 0, blocked_overdue_seconds: null });
    // A later sweep discovers an already visited home even following an empty page.
    await seed(first, 'inbox', 1, '2003-01-01');
    await Promise.all([expireFeedPage(db.pool), expireFeedPage(db.pool)]);
    expect(await expireFeedPage(db.pool)).toBe(false);
    expect(
      (await store.pageTargetActivity({ type: 'subject', id: target.id }, { limit: 10 }, Date.now() + 5000)).activities,
    ).toEqual(target.references);
    expect((await store.pageFollowingActivity(recipient.id, { limit: 10 }, Date.now() + 5000)).activities).toEqual(
      recipient.references,
    );
    expect(await outbox()).toEqual([...before, first, first, first, second, second, second].sort((a, b) => a - b));
  } finally {
    for (const [family, id] of seeds) {
      if (family === 'activity') await db.admin.query('DELETE FROM content.feed_activity WHERE target_id=$1', [id]);
      else await db.admin.query('DELETE FROM content.feed_inbox WHERE account_id=$1', [id]);
    }
    await db.close();
  }
});

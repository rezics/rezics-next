import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../src/route/route.ts';
import type { FeedPage } from '../../src/content/feed-contract.ts';
import counts from '../../src/content/reaction-count-page.sql';
import slots from '../../src/content/reaction-viewer.sql';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { exerciseDiscussionPressure } from './support/discussion-pressure.ts';
import { deliverThread } from './support/feed-delivery.ts';
import { observeSql } from './support/sql-observer.ts';

test('equal Following pages retain ordered openings from one busy board and twenty quiet boards', async () => {
  const world = await createReactionRelayBase(undefined, { includeRetainedReactionSets: false });
  const { bearer } = world.other;
  const { pool } = world.system.database;
  const timed = process.env.REZICS_DISCUSSION_TIMING === '1';
  try {
    await world.command('POST', '/v1/platform/exposure/personal_library:open', undefined, {
      bearer: world.governance.bearer,
      expectedStatus: 200,
    });
    const follow = (id: string) => world.command('PUT', `/v1/follows/${id}`, undefined, { bearer });
    const quiet: string[] = [];
    const quietReasons: string[] = [];
    const busy: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { realmId, threadId } = await world.createRealmTarget(`Board ${i}`, 'public');
      await follow(realmId);
      await deliverThread(world, realmId, threadId);
      quiet.unshift(threadId);
      quietReasons.unshift(realmId);
    }
    const { realmId, boardId } = world.mainTarget;
    await follow(realmId);
    let opening = '';
    for (let i = 0; i < 20; i++) {
      const { threadId, postId } = await world.createThread(boardId, `Board ${i} thread`);
      await deliverThread(world, realmId, threadId);
      busy.unshift(threadId);
      opening = postId;
    }
    // Add a page before both measured ranges and a final older item. Each
    // comparison now decodes an input cursor and returns another full cursor.
    await deliverThread(world, realmId, world.mainTarget.threadId);
    const prefix: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { threadId } = await world.createThread(boardId, `Newer opening ${i}`);
      await deliverThread(world, realmId, threadId);
      prefix.unshift(threadId);
    }
    expect(new Set([...prefix, ...busy, ...quiet, world.mainTarget.threadId]).size).toBe(61);
    const read = (after?: string) => {
      const query = new URLSearchParams({ stream: 'following', kind: 'thread', limit: '20' });
      if (after) query.set('cursor', after);
      return world.call('GET', `/v1/feedItems?${query}`, { bearer });
    };
    const verify = (result: Awaited<ReturnType<typeof read>>, ids: string[]) => {
      expect(result.response.status, result.text).toBe(200);
      expect(result.response.headers.get('cache-control')).toBe('private, no-store');
      const page = result.value as FeedPage;
      expect(page.sources.following).toBe('ready');
      expect(page.feedItems.map(({ key }) => key.id)).toEqual(ids);
      for (const item of page.feedItems) expect(item.summary).toMatchObject({ reactions: {}, viewerReaction: null });
      return page;
    };
    const tracePage = async (ids: string[], reasons: string[], after: string) => {
      const boards = reasons.length;
      const trace = observeSql(pool);
      try {
        const page = verify(await read(after), ids);
        const followReads = trace.records.filter(({ statement }) =>
          statement.includes('SELECT target_id,target_type,state,reason FROM library.follow '),
        );
        // One admission plus a fresh pass at each of three disclosure boundaries.
        expect(followReads).toHaveLength(4);
        for (const [index, { parameters }] of followReads.entries()) {
          expect(parameters).toHaveLength(3);
          expect(parameters[0]).toBe(routeOf(world.other.accountId));
          expect(parameters[1]).toBe(world.other.accountId);
          expect(parameters[2]).toEqual(index ? reasons : []);
        }
        if (timed) {
          const frequency = (test: (sql: string) => boolean) =>
            trace.records.filter(({ statement }) => test(statement)).length;
          console.info(
            'distribution-sql',
            JSON.stringify({
              boards,
              statements: trace.records.length,
              support: followReads.length,
              totals: frequency((sql) => sql === counts.sql),
              private: frequency((sql) => sql === slots.sql),
              accounts: frequency((sql) => /access\.account\b/i.test(sql)),
              access: frequency((sql) => /access\./i.test(sql)),
              inventory: frequency((sql) => /content\.feed_inbox/i.test(sql)),
            }),
          );
        }
        return page;
      } finally {
        await trace.close();
      }
    };
    const prefixPage = verify(await read(), prefix);
    expect(prefixPage.next).toBeString();
    const busyCursor = prefixPage.next!;
    const busyPage = await tracePage(busy, [realmId], busyCursor);
    expect(busyPage.next).toBeString();
    const quietCursor = busyPage.next!;
    const quietPage = await tracePage(quiet, quietReasons, quietCursor);
    expect(quietPage.next).toBeString();
    expect(verify(await read(quietPage.next!), [world.mainTarget.threadId]).next).toBeNull();
    const revokeOne = async () => {
      const observer = observeSql(pool);
      const held = observer.hold({ statement: counts.sql }, 'after');
      const pending = read(quietCursor);
      try {
        await Promise.race([
          held.entered,
          pending.then((result) => {
            throw new Error(`Following returned ${result.response.status} before enrichment`);
          }),
        ]);
        await world.command('DELETE', `/v1/follows/${quietReasons[7]}`, undefined, { bearer, expectedStatus: 200 });
      } finally {
        held.release();
        await observer.close();
      }
      const retained = quiet.filter((_, index) => index !== 7);
      const sparse = verify(await pending, retained);
      expect(sparse.next).toBeString();
      // A revocation during enrichment rewinds the selected interval. Retry
      // that interval without the vanished reason, then consume its older key.
      const retried = verify(await read(sparse.next!), retained);
      expect(retried.next).toBeString();
      expect(verify(await read(retried.next!), [world.mainTarget.threadId]).next).toBeNull();
      const reopened = verify(await read(quietCursor), retained);
      expect(reopened.next).toBeString();
      expect(verify(await read(reopened.next!), [world.mainTarget.threadId]).next).toBeNull();
    };
    if (!timed) {
      await revokeOne();
      return;
    }
    const samples = [];
    try {
      const shapes = [
        { operation: 'busy', ids: busy, after: busyCursor },
        { operation: 'quiet', ids: quiet, after: quietCursor },
      ];
      for (let i = 0; i < 12; i++) {
        for (const { operation, ids, after } of shapes) {
          const cpuStart = process.cpuUsage();
          const start = performance.now();
          const result = await read(after);
          const ms = performance.now() - start;
          const cpu = process.cpuUsage(cpuStart);
          samples.push({
            operation,
            ms,
            cpuMs: (cpu.user + cpu.system) / 1000,
            bytes: Buffer.byteLength(result.text),
            status: result.response.status,
          });
          verify(result, ids);
        }
        shapes.reverse();
      }
    } finally {
      console.info('distribution-samples', JSON.stringify(samples));
    }
    // Replay the same feed with a full reply interval, keeping voter and reader distinct.
    const replies: string[] = [];
    for (let i = 0; i < 20; i++) {
      const { post } = await world.command<{ post: { id: string } }>('POST', `/v1/threads/${busy[0]}/posts`, {
        parentId: opening,
        body: fromPlainText(`Discussion reply ${i}`),
        licence: 'CC0-1.0',
        subjectIds: [],
      });
      replies.push(post.id);
    }
    await exerciseDiscussionPressure(world, busy, () => read(busyCursor), replies);
    await revokeOne();
  } finally {
    await world.system.close();
  }
}, 240_000);

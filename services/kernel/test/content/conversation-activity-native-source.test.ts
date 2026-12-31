import { expect, test } from 'bun:test';
import { Pool } from 'pg';
import type { Envelope } from '../../src/events/log.ts';
import { fromPlainText } from '@rezics/document';
import {
  createConversationActivityBatch,
  createConversationActivityEffect,
  repairConversationActivityPage,
  readConversationActivitySources,
  toConversationActivityReplyCount,
} from '../../src/content/conversation-activity.ts';
import {
  pendingConversationActivityHomes,
  repairScheduledConversationActivityWindow,
} from '../../src/content/conversation-activity-repair.ts';
import { runCommand } from '../../src/command/command.ts';
import { withConnection } from '../../src/database/pool.ts';
import { READING_PAGE_REPLY_LIMIT } from '../../src/content/reading-page.ts';
import heads from '../../src/content/read-discussion-heads.sql';
import actionSources from '../../src/content/viewer-actions.sql';
import containers from '../../src/content/viewer-actions-containers.sql';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import counts from '../../src/content/reaction-count-page.sql';
import chain from '../../src/content/read-chain.sql';
import revisions from '../../src/content/read-revision-batch.sql';
import activityKeys from '../../src/content/conversation-activity-batch.sql';
import { observeSql } from './support/sql-observer.ts';
import { threadTarget } from '../../src/content/commands.ts';
import insertDecision from '../../src/content/insert-moderation-decision.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  createRankingWorld,
  plus,
  requireStatus,
  startRankingWorker,
  type RankingRuntime,
} from './board-ranking-native-convergence-fixture.ts';

async function admitActivity(pool: Pool, envelopes: readonly Envelope[]) {
  const activity = createConversationActivityEffect(pool);
  await withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      for (const envelope of envelopes)
        for (const event of envelope.events)
          if (activity.types.includes(event.type)) await activity.admit!(client, event);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

async function minimizePublication(pool: Pool, postId: string) {
  // Reproduce a cold recount after History has minimized the publication envelope.
  const minimized = await pool.query(
    `UPDATE core.outbox SET payload_state='minimized', subject=NULL, data='{}'::jsonb
      WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.content.post.published.v1'`,
    [partitionOf(routeOf(postId)!), postId],
  );
  expect(minimized.rowCount).toBe(1);
}

// Every post in these public fixtures is published at creation. Read the original posts
// independently of the episode table, including after editing the body.
async function expectLiveActivity(pool: Pool, threadId: string, expectedReplies: number) {
  const { rows } = await pool.query<{ created_at: Date }>(
    `SELECT created_at FROM content.post
      WHERE route=$1 AND thread_id=$2 AND availability='available' AND visibility='published' AND NOT author_erased
      ORDER BY created_at, post_id`,
    [routeOf(threadId), threadId],
  );
  expect(rows).toHaveLength(expectedReplies + 1);
  const activity = createConversationActivityBatch(pool);
  const selected = await activity.select([threadId], Date.now() + 30_000);
  expect((await activity.confirm(selected, Date.now() + 30_000))[0]).toMatchObject({
    status: 'current',
    replyCount: { kind: 'exact', value: expectedReplies },
    lastContributionAt: rows.at(-1)!.created_at.toISOString(),
  });
}

test.serial(
  'a removal delivered after the first recount cannot debit it again, including after restore',
  async () => {
    const world = await createRankingWorld();
    try {
      const { pool, base } = world;
      const place = await world.place();
      for (const index of [0, 1]) {
        const start = plus(world.start, 3 * index);
        const { thread, envelopes } = await world.thread(place, start);
        const partition = partitionOf(routeOf(thread.id)!);
        const first = await world.reply(thread, base.author, plus(start, 1));
        const second = await world.reply(thread, base.author, plus(start, 2));
        await admitActivity(pool, [...envelopes, ...first.envelopes, ...second.envelopes]);
        const id = [first, second][index]!.value.post.id;
        const action = (method: 'DELETE' | 'POST') =>
          world.capture(partition, async () => {
            const path = `/v1/posts/${id}${method === 'POST' ? ':restore' : ''}`;
            requireStatus(await world.call(method, path, { bearer: base.author.bearer, key: crypto.randomUUID() }), 204);
          });
        const erased = await action('DELETE');
        for (let page = 0; page < 6; page++) {
          const step = await repairConversationActivityPage(pool, partition, Date.now() + 30_000);
          if (step.kind === 'idle') break;
        }
        await expectLiveActivity(pool, thread.id, 1);
        await admitActivity(pool, erased.envelopes);
        await admitActivity(pool, erased.envelopes);
        await expectLiveActivity(pool, thread.id, 1);
        await admitActivity(pool, (await action('POST')).envelopes);
        await admitActivity(pool, erased.envelopes);
        await expectLiveActivity(pool, thread.id, 2);
      }
    } finally {
      await world.base.system.close();
    }
  },
  600_000,
);

test.serial(
  'a surviving reply without a publication time withholds coverage even when the newest reply has a time',
  async () => {
    const world = await createRankingWorld();
    try {
      const { pool, base } = world;
      const { thread, envelopes } = await world.thread(await world.place(), world.start);
      const partition = partitionOf(routeOf(thread.id)!);
      await admitActivity(pool, envelopes);
      const earlier = await world.reply(thread, base.author, plus(world.start, 1));
      await world.reply(thread, base.author, plus(world.start, 2));
      await minimizePublication(pool, earlier.value.post.id);
      for (let page = 0; page < 6; page++) {
        const step = await repairConversationActivityPage(pool, partition, Date.now() + 30_000);
        if (step.kind === 'idle') break;
      }
      const { rows } = await pool.query(
        `SELECT coverage_state FROM content.conversation_activity_episode WHERE route=$1 AND thread_id=$2 AND opening`,
        [routeOf(thread.id), thread.id],
      );
      expect(rows).toEqual([{ coverage_state: 'unrecoverable' }]);
      const activity = createConversationActivityBatch(pool);
      expect(await activity.select([thread.id], Date.now() + 30_000)).toEqual([
        { threadId: thread.id, status: 'withheld', reason: 'coverage' },
      ]);
    } finally {
      await world.base.system.close();
    }
  },
  600_000,
);

test.serial(
  'a three-page repair progresses through edits, an append and removal of a reply without publication evidence',
  async () => {
    const world = await createRankingWorld();
    try {
      const { pool, base } = world;
      const occupied = new Set([
        partitionOf(base.mainTarget.threadRoute),
        partitionOf(routeOf(base.author.accountId)!),
        partitionOf(routeOf(base.other.accountId)!),
      ]);
      let home = 0;
      while (occupied.has(home)) home++;
      const { thread, envelopes } = await world.thread(await world.place(), world.start, home);
      const route = routeOf(thread.id)!;
      const partition = partitionOf(route);
      const progress = async () => {
        const { rows } = await pool.query(
          `SELECT coverage_state, repair_after_post_id, repair_through_post_id, repair_generation,
                  COALESCE(repair_restarts,0)::int AS restarts, repair_pending_since::text AS pending_since
           FROM content.conversation_activity_episode WHERE route=$1 AND thread_id=$2 AND opening`,
          [route, thread.id],
        );
        return rows[0];
      };
      const publication = envelopes
        .flatMap(({ events }) => events)
        .find(({ type }) => type === 'com.rezics.content.post.published.v1')!;
      await createConversationActivityEffect(pool).run(publication);
      const pendingSince = (await progress()).pending_since;
      expect(pendingSince).toBeString();
      await admitActivity(pool, envelopes);
      const ids: string[] = [];
      const at = (i: number) => new Date(Date.parse(world.start) + i * 100).toISOString();
      for (let i = 1; i <= 200; i++) ids.push((await world.reply(thread, base.author, at(i))).value.post.id);
      await minimizePublication(pool, ids[1]!);
      const turn = async () => {
        const fresh = new Pool({ connectionString: pool.options.connectionString!, max: 1 });
        try {
          return await repairConversationActivityPage(fresh, partition, Date.now() + 30_000);
        } finally {
          await fresh.end();
        }
      };
      const edit = async (id: string) => {
        const changed = await world.capture(partition, () =>
          world.command(
            'POST',
            `/v1/posts/${id}/revisions`,
            { body: fromPlainText('Corrected wording'), licence: 'CC0-1.0', subjectIds: [] },
            base.author,
            200,
          ),
        );
        await admitActivity(pool, changed.envelopes);
      };
      expect(await turn()).toMatchObject({ kind: 'source' });
      expect(await turn()).toMatchObject({ kind: 'thread', repairedPosts: 100, more: true });
      const prefix = await progress();
      expect(prefix).toMatchObject({
        coverage_state: 'repairing',
        repair_after_post_id: ids[98],
        repair_through_post_id: ids[199],
        pending_since: pendingSince,
      });
      await edit(ids[0]!);
      const appended = await world.reply(thread, base.author, at(201));
      await admitActivity(pool, appended.envelopes);
      expect(await progress()).toEqual(prefix);
      expect(await turn()).toMatchObject({ kind: 'thread', repairedPosts: 100, more: true });
      expect(await progress()).toEqual({ ...prefix, repair_after_post_id: ids[198] });
      await edit(ids[199]!);
      const erased = await world.capture(partition, async () => {
        const result = await world.call('DELETE', `/v1/posts/${ids[1]}`, {
          bearer: base.author.bearer,
          key: crypto.randomUUID(),
        });
        requireStatus(result, 204);
      });
      await admitActivity(pool, erased.envelopes);
      expect(await turn()).toMatchObject({ kind: 'thread', repairedPosts: 1, completedThreads: 1, more: false });
      expect(await progress()).toMatchObject({
        coverage_state: 'current',
        repair_generation: prefix.repair_generation,
        pending_since: null,
        restarts: 0,
      });
      await expectLiveActivity(pool, thread.id, 200);
    } finally {
      await world.base.system.close();
    }
  },
  600_000,
);

test.serial(
  'native contribution episodes retain publication time through edits, removal, restoration and replay',
  async () => {
    const world = await createRankingWorld();
    let runtime: RankingRuntime | undefined;
    try {
      const { author, other, mainTarget, system } = world.base;
      const { boardId, boardRoute, realmId } = mainTarget;
      const boardHome = partitionOf(boardRoute);
      const occupied = new Set([
        boardHome,
        partitionOf(mainTarget.threadRoute),
        partitionOf(routeOf(author.accountId)!),
        partitionOf(routeOf(other.accountId)!),
      ]);
      // The second opening must arrive on a previously empty home after its census completes.
      function openingTarget() {
        for (;;) {
          const key = crypto.randomUUID();
          const target = threadTarget(system.routeKey, author.accountId, key);
          const home = partitionOf(target.route);
          if (occupied.has(home)) continue;
          occupied.add(home);
          return { key, home, id: target.id };
        }
      }
      const publish = async ({ key, home, id }: ReturnType<typeof openingTarget>, at: string) => {
        await world.time(at);
        const created = await world.capture(home, () =>
          world.command(
            'POST',
            '/v1/threads',
            {
              title: 'Conversation activity',
              body: fromPlainText('Opening contribution'),
              licence: 'CC0-1.0',
              placeId: realmId,
              visibility: 'published',
            },
            author,
            201,
            key,
          ),
        );
        expect(created.value.thread.id).toBe(id);
        return created;
      };
      const initialTarget = openingTarget();
      const lateTarget = openingTarget();
      const partition = initialTarget.home;
      const emptyHome = lateTarget.home;
      const due = () => pendingConversationActivityHomes(world.pool, [emptyHome, partition], Date.now() + 30_000);
      // An empty home owes no scheduled page. The first raw Thread becomes
      // due even before its publication has reached the activity consumer.
      expect(await due()).toEqual([]);
      const created = await publish(initialTarget, world.start);
      expect(await due()).toEqual([partition]);
      const thread = {
        id: initialTarget.id,
        postId: created.value.thread.firstPost.id,
        boardId,
        createdAt: world.start,
        activityAt: world.start,
        score: 0,
        reactions: {},
      };
      const frontierVersion = async () =>
        (
          await world.pool.query(
            'SELECT xmin::text,xmax::text,ctid::text FROM content.conversation_activity_repair_frontier WHERE partition_no=$1',
            [emptyHome],
          )
        ).rows;
      expect(await frontierVersion()).toEqual([]);
      expect(await repairConversationActivityPage(world.pool, emptyHome, Date.now() + 30_000)).toMatchObject({
        kind: 'source',
        scannedThreads: 0,
        sourceComplete: true,
      });
      expect(await due()).not.toContain(emptyHome);
      const initial = await frontierVersion();
      expect(initial).toHaveLength(1);
      const idle = await Promise.all(
        Array.from({ length: 8 }, () => repairConversationActivityPage(world.pool, emptyHome, Date.now() + 30_000)),
      );
      expect(idle).toEqual(
        Array(8).fill({
          partition: emptyHome,
          kind: 'idle',
          scannedThreads: 0,
          repairedPosts: 0,
          completedThreads: 0,
          sourceComplete: true,
          more: false,
        }),
      );
      expect(await frontierVersion()).toEqual(initial);
      runtime = await startRankingWorker(world, [partition]);
      await runtime.consume(created.envelopes);
      const source = async () =>
        (await readConversationActivitySources(world.pool, [thread.id], Date.now() + 30_000))[0]!;
      const activity = createConversationActivityBatch(world.pool);
      const current = async () => {
        for (let page = 0; page < 10; page++) {
          await repairConversationActivityPage(world.pool, partition, Date.now() + 30_000);
          const result = (await activity.select([thread.id], Date.now() + 30_000))[0]!;
          if (result.status === 'current') return result;
        }
        throw new Error('Conversation activity repair did not converge');
      };
      const opening = await current();
      expect(opening).toMatchObject({
        status: 'current',
        cohort: 'public',
        replyCount: { kind: 'exact', value: 0 },
        lastContributionAt: plus(world.start, 0),
      });
      expect((await source()).contributions.map(({ postId }) => postId)).toEqual([thread.postId]);

      const first = await world.reply(thread, world.base.author, plus(world.start, 1));
      await runtime.consume(first.envelopes);
      const second = await world.reply(thread, world.base.author, plus(world.start, 2));
      // Lifecycle delivery may precede the publication event. It must not invent a timestamp.
      const effect = createConversationActivityEffect(world.pool);
      const latestEvents = second.envelopes
        .flatMap(({ events }) => events)
        .filter(({ type }) => effect.types.includes(type));
      for (const event of [...latestEvents].reverse()) await effect.run(event);
      await runtime.consume(second.envelopes);
      const full = (await source()).contributions;
      expect(full.map(({ postId }) => postId)).toEqual([second.value.post.id, first.value.post.id, thread.postId]);
      expect(full[0]!.contributedAt).toBe(plus(world.start, 2));
      expect(full[2]!.opening).toBe(true);
      expect(full.slice(0, 2).every(({ opening }) => !opening)).toBe(true);
      expect((await activity.select([thread.id], Date.now() + 30_000))[0]).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: 2 },
        lastContributionAt: plus(world.start, 2),
      });
      const populated = await current();
      expect(populated).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: 2 },
        lastContributionAt: plus(world.start, 2),
      });

      await world.time(plus(world.start, 3));
      const edited = await world.capture(partition, () =>
        world.command(
          'POST',
          `/v1/posts/${first.value.post.id}/revisions`,
          {
            body: fromPlainText('Old wording corrected'),
            licence: 'CC0-1.0',
            subjectIds: [],
          },
          world.base.author,
          200,
        ),
      );
      await runtime.consume(edited.envelopes);
      expect((await source()).contributions).toEqual(full);
      expect((await activity.select([thread.id], Date.now() + 30_000))[0]!.status).toBe('current');
      expect((await current()).lastContributionAt).toBe(plus(world.start, 2));

      const erased = await world.capture(partition, async () => {
        const result = await world.call('DELETE', `/v1/posts/${second.value.post.id}`, {
          bearer: world.base.author.bearer,
          key: crypto.randomUUID(),
        });
        requireStatus(result, 204);
      });
      await runtime.consume(erased.envelopes);
      expect((await source()).contributions.map(({ postId }) => postId)).toEqual([first.value.post.id, thread.postId]);
      expect((await activity.confirm([populated], Date.now() + 30_000))[0]!.status).toBe('withheld');
      expect((await activity.select([thread.id], Date.now() + 30_000))[0]).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: 1 },
        lastContributionAt: plus(world.start, 1),
      });
      expect(await current()).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: 1 },
        lastContributionAt: plus(world.start, 1),
      });
      // Delayed publication cannot re-admit a now erased episode.
      for (const event of latestEvents) await effect.run(event);
      expect((await source()).contributions.map(({ postId }) => postId)).toEqual([first.value.post.id, thread.postId]);

      const restored = await world.capture(partition, async () => {
        const result = await world.call('POST', `/v1/posts/${second.value.post.id}:restore`, {
          bearer: world.base.author.bearer,
          key: crypto.randomUUID(),
        });
        requireStatus(result, 204);
      });
      await runtime.consume(restored.envelopes);
      expect((await source()).contributions).toEqual(full);
      expect(await current()).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: 2 },
        lastContributionAt: plus(world.start, 2),
      });
      const before = (await source()).anchor.position;
      for (const event of [...latestEvents].reverse()) await effect.run(event);
      expect((await source()).anchor.position).toBe(before);
      const batch = await readConversationActivitySources(world.pool, [thread.id, thread.id], Date.now() + 30_000);
      expect(batch).toHaveLength(1);
      expect(batch[0]!.coverage).toBe('unproven');
      expect(batch[0]!.contributions).toEqual(full);

      // Start a fresh worker with the completed home and the new command waiting in its real log.
      await runtime.stop();
      runtime = undefined;
      const late = await publish(lateTarget, plus(world.start, 4));
      runtime = await startRankingWorker(world, [partition, emptyHome]);
      await runtime.consume(late.envelopes);
      for (let page = 0; page < 3; page++) {
        await repairConversationActivityPage(world.pool, emptyHome, Date.now() + 30_000);
        if ((await activity.select([lateTarget.id], Date.now() + 30_000))[0]?.status === 'current') break;
      }
      expect((await activity.select([lateTarget.id], Date.now() + 30_000))[0]).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: 0 },
      });

      const beforeTakedown = await current();
      await world.grant(thread.id, world.base.governance, ['moderation:takedown']);
      const moderated = await world.capture(partition, () =>
        world.command(
          'POST',
          `/v1/threads/${thread.id}:takeDown`,
          { reason: 'Withdraw the discussion thread' },
          world.base.governance,
          200,
        ),
      );
      await runtime.consume(moderated.envelopes);
      expect((await activity.confirm([beforeTakedown], Date.now() + 30_000))[0]!.status).toBe('withheld');
      // Board takedown is no longer mounted. Its retained event still needs
      // the decision committed in the same transaction for the party locator.
      const invalidated = await world.capture(boardHome, () =>
        runCommand(world.pool, { maintenance: true, partition: boardHome }, async (tx, { transactionId }) => {
          await insertDecision.run(tx, {
            route: boardRoute,
            decision_id: newId(boardRoute),
            target_kind: 'board',
            target_id: boardId,
            board_id: boardId,
            statement: 'Withdraw the board',
            revision_id: null,
            prior_visibility: null,
            decider_account_id: world.base.governance.accountId,
            security_revision: '2',
            recorded_transaction_id: transactionId,
            decided_at: plus(world.start, 5),
          });
          return {
            value: null,
            events: [
              {
                type: 'com.rezics.content.moderation.takedown.v1',
                subject: boardId,
                data: { targetKind: 'board', targetId: boardId, securityRevision: '2' },
              },
            ],
          };
        }),
      );
      await runtime.consume(invalidated.envelopes);
      await runtime.stop();
      runtime = undefined;

      // One moved discussion also blocks its board page. A separate discussion in the
      // next batch still gets its census and recount on successive scheduled passes.
      const writable = openingTarget().home;
      const independent = await world.thread(await world.place(), plus(world.start, 6), writable);
      const homes = [partition, boardHome, writable];
      const scheduled = () => pendingConversationActivityHomes(world.pool, homes, Date.now() + 30_000);
      await world.pool.query(
        "UPDATE core.partition SET write_state='moved', moved_to='other-home' WHERE partition_no=$1",
        [partition],
      );
      try {
        expect(await scheduled()).toEqual([boardHome, writable]);
        await expect(repairConversationActivityPage(world.pool, partition, Date.now() + 30_000)).rejects.toThrow(
          'Conversation activity repair partition is unavailable',
        );
        await expect(repairConversationActivityPage(world.pool, boardHome, Date.now() + 30_000)).rejects.toThrow(
          'Conversation activity target partition is unavailable',
        );
        await repairScheduledConversationActivityWindow(world.pool, homes, 1, Date.now);
        await repairScheduledConversationActivityWindow(world.pool, homes, 1, Date.now);
        await expectLiveActivity(world.pool, independent.thread.id, 0);
        expect(await scheduled()).toEqual([boardHome]);
      } finally {
        await world.pool.query("UPDATE core.partition SET write_state='active', moved_to=NULL WHERE partition_no=$1", [
          partition,
        ]);
      }
      expect(await scheduled()).toEqual([partition, boardHome]);
      expect(await repairConversationActivityPage(world.pool, boardHome, Date.now() + 30_000)).toMatchObject({
        kind: 'board',
        scannedThreads: 3, // The base target and both command-created openings.
      });
      expect(await due()).toContain(emptyHome);
      expect(await repairConversationActivityPage(world.pool, emptyHome, Date.now() + 30_000)).toMatchObject({
        kind: 'thread',
        completedThreads: 1,
      });
      expect((await activity.select([thread.id], Date.now() + 30_000))[0]).toMatchObject({
        status: 'withheld',
        reason: 'unsupported-cohort',
      });
    } finally {
      try {
        await runtime?.stop();
      } finally {
        await world.base.system.close();
      }
    }
  },
  600_000,
);

test.serial(
  'a signed full discussion follows a reply appended during hydration without moving its selected interval',
  async () => {
    const world = await createRankingWorld();
    try {
      const { thread } = await world.thread(await world.place(), world.start);
      const partition = partitionOf(routeOf(thread.id)!);
      const publish = (index: number) =>
        world.reply(thread, world.base.author, new Date(Date.parse(world.start) + index * 100).toISOString());
      const replies: { id: string; revisionId: string; viewerReaction: null }[] = [];
      for (let i = 1; i <= READING_PAGE_REPLY_LIMIT; i++) {
        const { id, revisionId } = (await publish(i)).value.post;
        replies.push({ id, revisionId, viewerReaction: null });
      }
      const batch = createConversationActivityBatch(world.pool);
      for (let i = 0; i < 10; i++) {
        const page = await repairConversationActivityPage(world.pool, partition, Date.now() + 30_000);
        if (page.kind === 'idle') break;
      }
      const original = await batch.select([thread.id], Date.now() + 30_000);
      expect(original[0]).toMatchObject({
        status: 'current',
        replyCount: { kind: 'exact', value: READING_PAGE_REPLY_LIMIT },
      });
      const path = `/v1/threads/${thread.id}/reading-page`;
      const reader = { bearer: world.base.other.bearer };
      // Count a cold request separately from the concurrent writer. No
      // action eligibility or decoded bytes may survive the request.
      const cold = observeSql(world.pool);
      const originalPage = await world.call('GET', path, reader).finally(() => cold.close());
      requireStatus(originalPage, 200);
      expect(originalPage.value?.replies.items).toMatchObject(replies);
      expect(originalPage.value?.actions.state).toBe('current');
      expect(originalPage.value?.replies.next).toBeNull();
      const sets = cold.records.filter(({ statement }) => statement === heads.sql);
      const ids = [thread.postId, ...replies.map(({ id }) => id)];
      expect(sets.map(({ parameters }) => parameters[heads.params.indexOf('first_limit')])).toEqual([
        ids.length,
        0,
        0,
        ids.length,
        0,
      ]);
      expect(sets.map(({ parameters }) => parameters[heads.params.indexOf('post_ids')])).toEqual([
        [],
        ids,
        ids,
        [],
        ids,
      ]);
      expect(cold.records.some(({ statement }) => statement === actionSources.sql)).toBeFalse();
      const places = cold.records.filter(({ statement }) => statement === containers.sql);
      expect(places).toHaveLength(1);
      const targets = JSON.parse(String(places[0]!.parameters[containers.params.indexOf('keys')]));
      expect(targets).toHaveLength(1);
      expect(targets[0].id).toBe(thread.id);
      console.info(
        'discussion-window-work',
        JSON.stringify({
          sql: cold.records.length,
          headSets: sets.length,
          actionParents: targets.length,
        }),
      );
      const observer = observeSql(world.pool);
      const barrier = observer.hold({ statement: counts.sql }, 'before');
      const pending = world.call('GET', path, reader);
      let appended: Awaited<ReturnType<typeof publish>>;
      try {
        await Promise.race([
          barrier.entered,
          pending.then((result) => {
            throw new Error(`Signed opening returned ${result.response.status} before hydration`);
          }),
        ]);
        appended = await publish(READING_PAGE_REPLY_LIMIT + 1);
        // Admit the real publication while the response still holds the old activity observation.
        await admitActivity(world.pool, appended.envelopes);
      } finally {
        barrier.release();
        await pending.catch(() => {});
        await observer.close();
      }
      const first = await pending;
      requireStatus(first, 200);
      expect(observer.records.filter(({ statement }) => statement === activityKeys.sql)).toHaveLength(3);
      expect(first.value?.conversationActivity).toMatchObject({
        state: 'current',
        count: { kind: 'exact', value: READING_PAGE_REPLY_LIMIT + 1 },
        lastActivityAt: appended.value.post.createdAt,
      });
      expect(first.value?.thread.firstPost.id).toBe(thread.postId);
      // The concurrent command also reads its own new reply. Count only
      // the original opening's exact probes and the reader's ordered batch.
      const openingRevision = first.value!.thread.firstPost.revisionId;
      const openingBodies = observer.records.filter(
        ({ statement, parameters }) =>
          statement === chain.sql &&
          parameters[chain.params.indexOf('include_body')] === true &&
          parameters[chain.params.indexOf('id')] === openingRevision,
      );
      expect(openingBodies).toHaveLength(1);
      const replyBodies = observer.records.filter(
        ({ statement, parameters }) =>
          statement === revisions.sql && parameters[revisions.params.indexOf('include_body')] === true,
      );
      expect(replyBodies).toHaveLength(1);
      const keys = JSON.parse(String(replyBodies[0]!.parameters[revisions.params.indexOf('keys')]));
      expect(keys.map((key: { id: string }) => key.id)).toEqual(replies.map(({ revisionId }) => revisionId));
      expect(first.value?.replies.items).toMatchObject(replies);
      expect(first.value?.replies.items).toHaveLength(READING_PAGE_REPLY_LIMIT);
      expect(first.value?.actions.state).toBe('current');
      expect(first.value?.watch.state).toBe('current');
      expect(first.value?.replies.next).toBeString();
      const continuation = observeSql(world.pool);
      const next = await world
        .call('GET', path + '?cursor=' + encodeURIComponent(first.value!.replies.next), reader)
        .finally(() => continuation.close());
      requireStatus(next, 200);
      const fresh = continuation.records.filter(
        ({ statement, parameters }) =>
          statement === chain.sql && parameters[chain.params.indexOf('include_body')] === true,
      );
      expect(fresh.map(({ parameters }) => parameters[chain.params.indexOf('id')])).toEqual([
        openingRevision,
        appended.value.post.revisionId,
      ]);
      expect(next.value?.replies.items).toMatchObject([
        { id: appended.value.post.id, revisionId: appended.value.post.revisionId, viewerReaction: null },
      ]);
      expect(next.value?.replies.items).toHaveLength(1);
      expect(next.value?.replies.next).toBeNull();
      // Losing a selected Post after action hydration invalidates the full
      // opening, even with a current activity count and a complete lookahead.
      const invalidated = observeSql(world.pool);
      const stop = invalidated.hold({ statement: counts.sql }, 'before');
      const changing = world.call('GET', path, reader);
      const [withdrawn] = replies;
      try {
        await Promise.race([
          stop.entered,
          changing.then((result) => {
            throw new Error(`Signed opening returned ${result.response.status} before denial`);
          }),
        ]);
        await seedResourceDenial(world.pool, routeOf(thread.id)!, withdrawn!.id, world.base.other.accountId, [
          'post:read',
        ]);
      } finally {
        stop.release();
        await changing.catch(() => {});
        await invalidated.close();
      }
      const closed = await changing;
      requireStatus(closed, 503);
      expect(closed.value?.code).toBe('dependency_unavailable');
      expect(closed.value).not.toHaveProperty('actions');
      expect(closed.value).not.toHaveProperty('replies');
      expect(closed.text).not.toContain(withdrawn!.id);
      const refreshed = await world.call('GET', path, reader);
      requireStatus(refreshed, 200);
      expect(refreshed.text).not.toContain(withdrawn!.id);
      expect(refreshed.value?.replies.items).toMatchObject([
        ...replies.slice(1),
        { id: appended.value.post.id, revisionId: appended.value.post.revisionId },
      ]);
      // Other consumers still reject a changed witness.
      expect(await batch.confirm(original, Date.now() + 30_000)).toMatchObject([
        { status: 'withheld', reason: 'stale' },
      ]);
    } finally {
      await world.base.system.close();
    }
  },
  240_000,
);

test('conversation reply count distinguishes exact zero from the disclosed lower bound', () => {
  expect(toConversationActivityReplyCount(0n)).toEqual({ kind: 'exact', value: 0 });
  expect(toConversationActivityReplyCount(10_001n)).toEqual({ kind: 'lower-bound', value: 10_000 });
});

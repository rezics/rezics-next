import { expect, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { projectDiscussionClassification } from '../../src/content/classification-maintenance.ts';
import readiness from '../../src/content/classification-ready.sql';
import type { PublicDiscussionResponse } from '../../src/content/classification-schemas.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { realmBoardWorld } from './realm-board-create-support.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { replayDiscussionEvents } from './support/discussion-place-seed.ts';
import { observeSql } from './support/sql-observer.ts';

test('managed windows preserve publication order and paginate the reader’s visible activity independently', async () => {
  const w = await realmBoardWorld();
  const { admin, pool } = w.db;
  try {
    pool.options.max = 3;
    const reader = await w.person();
    const viewer = { bearer: reader.bearer };
    const realmId = w.realm.realmId as string;
    await w.checked(
      'PUT',
      '/v1/publication-places/' + realmId + '/answer-policy',
      {
        expectedRevision: 0,
        mode: 'discussions',
      },
      204,
    );
    const base = '/v1/realms/' + realmId;
    const directory = base + '/discussionClassifications';
    const browse = base + '/publicDiscussionClassifications';
    for (const account of [w.owner, reader])
      await w.checked('POST', '/v1/grants', {
        resource: PLATFORM_RESOURCE,
        subject: { kind: 'account', id: account.accountId },
        actions: ['gate:realm_discussion_classification'],
        valid: '(,)',
      });
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:open', undefined, 200);
    await w.checked(
      'PUT',
      base + '/discussionFields',
      {
        policyRevision: 0,
        fields: [
          {
            id: crypto.randomUUID(),
            name: 'Section',
            source: 'assignment',
            required: false,
            maximum: 1,
            options: ['Reports', 'Other'].map((label) => ({ id: crypto.randomUUID(), label, managerOnly: false })),
          },
        ],
      },
      200,
    );
    const get = (path: string) => w.checked('GET', path, undefined, 200, viewer);
    const fields = (await get(directory + '?fieldsOnly=yes')).fields;
    const [reports, other] = fields[0].options.map((option: { id: string }) => option.id);
    const body = { placeId: realmId, licence: 'MIT', body: fromPlainText('Report') };
    const { thread: draft } = await w.checked('POST', '/v1/threads', {
      ...body,
      title: 'Delayed publication',
      visibility: 'draft',
    });
    const publish = async (title: string) =>
      (
        await w.checked('POST', '/v1/threads', {
          ...body,
          title,
          visibility: 'published',
          classification: { policyRevision: 1, choices: [reports] },
        })
      ).thread;
    const initial: { id: string; boardId: string; firstPost: { id: string } }[] = [];
    for (let i = 1; i <= 13; i++) initial.push(await publish('Report ' + i));
    const boardId = initial[0]!.boardId;
    const status = () => readiness.run(pool, { route: routeOf(boardId)!, board_id: boardId });
    expect((await status())?.ready).toBe(true);
    const ids = (page: Record<string, unknown>) => (page.discussions as { id: string }[]).map((item) => item.id);
    const oldest = directory + '?filters=' + reports + '&sort=oldest';
    const newest = browse + '?filters=' + reports + '&sort=newest';
    const more = (cursor: string) => '&cursor=' + encodeURIComponent(cursor);
    const invalid = async (path: string) =>
      expect((await w.call('GET', path, undefined, viewer)).value.code).toBe('invalid_cursor');

    // The oldest report sits outside the first publication window. A reply must move it
    // across that boundary only for readers who can still read the reply.
    const firstReport = initial[0]!;
    const respond = (threadId = firstReport.id) =>
      w.checked('POST', '/v1/threads/' + threadId + '/posts', {
        licence: 'MIT',
        body: fromPlainText('A new development on an older report.'),
      });
    // The ninth denied reply will put proof of absence just beyond the first batch of eight.
    for (let index = 0; index < 8; index++) {
      const { post } = await respond();
      await seedResourceDenial(admin, routeOf(post.id)!, post.id, reader.accountId, ['post:read']);
    }
    const { post: reply } = await respond();
    const partitions = new Map<number, number>();
    for (const { id } of initial) {
      const route = routeOf(id)!;
      partitions.set(partitionOf(route), route);
    }
    for (const route of partitions.values()) await replayDiscussionEvents(pool, route);
    const before = await status();
    expect(before?.ready).toBe(true);
    const active = browse + '?filters=' + reports + '&sort=active';
    async function walk(path: string, bearer?: string, start?: string) {
      const discussions: PublicDiscussionResponse['discussions'] = [];
      const cursors = new Set<string>();
      let suffix = start ? more(start) : '';
      for (;;) {
        const response = await w.kernel.handle(
          new Request('http://kernel.test' + path + suffix, {
            headers: bearer ? { authorization: 'Bearer ' + bearer } : {},
          }),
        );
        expect(response.status).toBe(200);
        const page = (await response.json()) as PublicDiscussionResponse;
        discussions.push(...page.discussions);
        if (!page.nextCursor) return { discussions, firstCursor: cursors.values().next().value };
        expect(cursors.has(page.nextCursor)).toBe(false);
        cursors.add(page.nextCursor);
        expect(cursors.size).toBeLessThan(2 * initial.length);
        suffix = more(page.nextCursor);
      }
    }
    const publishedIds = initial.map(({ id }) => id).reverse();
    const bumped = [firstReport.id, ...publishedIds.slice(0, -1)];
    const personal = await walk(active, reader.bearer);
    expect(ids(personal)).toEqual(bumped);
    expect(ids(await get(newest))).toEqual(publishedIds.slice(0, 12));
    const visible = personal.discussions[0]!.activity;
    expect(visible).toMatchObject({ replyStatus: 'unaccepted', latestReply: { postId: reply.id } });
    expect(Date.parse(visible.latestReply!.at)).toBe(Date.parse(reply.createdAt));
    const recent = '/v1/publication-places/' + realmId + '/threads?kind=discussion&sort=recent&limit=1';
    const board = await get(recent);
    expect(board.threads[0]).toMatchObject({ id: firstReport.id, activity: visible });
    expect(board.rankRefreshedAt).toBeNull();
    await invalid(recent.replace('recent', 'active') + more(board.next));
    expect(personal.firstCursor).toBeString();
    await invalid(newest + more(personal.firstCursor!));
    await invalid(active + '&replyStatus=no-replies' + more(personal.firstCursor!));

    await seedResourceDenial(admin, routeOf(reply.id)!, reply.id, reader.accountId, ['post:read']);
    const displaced = await get(recent);
    expect(displaced.threads).toEqual([]);
    expect(displaced.next).toBeString();
    const reordered = await get(recent + more(displaced.next));
    expect(reordered.threads[0].id).toBe(publishedIds[0]!);
    const denied = await walk(active, reader.bearer);
    expect(ids(denied)).toEqual(publishedIds);
    expect(denied.discussions.at(-1)!.activity).toEqual({ replyStatus: 'no-replies' });
    const disclosed = JSON.stringify(denied.discussions);
    expect(disclosed).not.toContain(reply.id);
    expect(disclosed).not.toContain(visible.latestReply!.at);
    const guest = await walk(active);
    expect(ids(guest)).toEqual(bumped);
    expect(guest.discussions[0]!.activity).toEqual(visible);
    await invalid(active + more(guest.firstCursor!));
    expect(ids(await walk(active + '&replyStatus=unaccepted', reader.bearer))).toEqual([]);
    expect(ids(await walk(active + '&replyStatus=unaccepted'))).toEqual([firstReport.id]);

    const first = await get(oldest);
    expect(ids(first)).toEqual(initial.slice(0, 12).map((item) => item.id));
    expect(first.coverage).toBe('incomplete');
    expect(first.discussions[0].activity).toEqual({ replyStatus: 'unknown' });
    const noReplies = oldest.replace(directory, browse) + '&replyStatus=no-replies';
    const sparse = await get(noReplies);
    expect(sparse.discussions).toEqual([]);
    expect(sparse.nextCursor).toBeString();
    expect(ids(await walk(noReplies, reader.bearer, sparse.nextCursor))).toEqual(initial.map(({ id }) => id));
    await invalid(noReplies.replace('no-replies', 'unaccepted') + more(sparse.nextCursor));
    // The filtered and active scans both paused inside the first report.
    // Never combine their old hidden prefix with a newly appended readable reply.
    const { post: added } = await respond();
    await invalid(noReplies + more(sparse.nextCursor));
    await invalid(active + more(denied.firstCursor!));
    // The smaller Board batch had already set the report aside as reply-free.
    await invalid(recent + more(displaced.next));
    await seedResourceDenial(admin, routeOf(added.id)!, added.id, reader.accountId, ['post:read']);

    // Two visible replies lead ten displaced openings, more than the cursor can carry.
    const { post: boundary } = await respond(initial[1]!.id);
    const { post: promoted } = await respond(initial[2]!.id);
    for (const item of initial.slice(3)) {
      const { post } = await respond(item.id);
      await seedResourceDenial(admin, routeOf(post.id)!, post.id, reader.accountId, ['post:read']);
    }
    for (const route of partitions.values()) await replayDiscussionEvents(pool, route);
    const prefix = await get(active);
    expect(ids(prefix)).toEqual([initial[2]!.id, initial[1]!.id]);
    expect(prefix.discussions[0].activity.latestReply.postId).toBe(promoted.id);
    expect(prefix.discussions[1].activity.latestReply.postId).toBe(boundary.id);
    expect(prefix.nextCursor).toBeString();
    // The last emitted position is unchanged, but the first would now appear again below it.
    await seedResourceDenial(admin, routeOf(promoted.id)!, promoted.id, reader.accountId, ['post:read']);
    await invalid(active + more(prefix.nextCursor));

    // With all twelve displaced, the oldest report must wait for every discarded row.
    await seedResourceDenial(admin, routeOf(boundary.id)!, boundary.id, reader.accountId, ['post:read']);
    const overflow = await walk(active, reader.bearer);
    expect(ids(overflow)).toEqual(publishedIds);
    expect(overflow.firstCursor!.length).toBeLessThanOrEqual(2560);

    const trace = observeSql(pool);
    const duringAppend = async () => {
      await status();
      const statement = trace.records.find((record) => record.statement.includes('content.classification_generation'))!;
      const hold = trace.hold({ statement: statement.statement }, 'after');
      const pending = get(newest);
      try {
        await Promise.race([
          hold.entered,
          pending.then(() => {
            throw new Error('Expected initial board observation');
          }),
        ]);
        await publish('Published during the first read');
      } finally {
        hold.release();
      }
      return pending;
    };
    const last = await duringAppend().finally(() => trace.close());
    expect(last.coverage).toBe('current');
    expect(ids(last)).toEqual(
      initial
        .slice(1)
        .reverse()
        .map((item) => item.id),
    );
    const appended = await publish('Published between reads');
    const after = await status();
    expect(after?.generation).not.toBe(before?.generation);
    expect(after?.continuation).toBe(before?.continuation);
    expect(after?.high_thread_id).toBe(appended.id);
    expect(ids(await get(newest))[0]).toBe(appended.id);
    for (const [path, cursor, expected] of [
      [oldest, first.nextCursor, initial[12]!.id],
      [newest, last.nextCursor, initial[0]!.id],
    ] as const) {
      const tail = await get(path + more(cursor));
      expect(tail).toMatchObject({ coverage: 'current', nextCursor: null });
      expect(ids(tail)).toEqual([expected]);
    }
    await invalid(oldest.replace(directory, browse) + more(first.nextCursor));
    await invalid(oldest.replace(reports, other) + more(first.nextCursor));
    await invalid(oldest + '&questionsOnly=yes' + more(first.nextCursor));
    await invalid(oldest + '&answerStatus=no-accepted-answer' + more(first.nextCursor));

    // An old position grants no authority over its next opening.
    const hidden = initial[12]!.firstPost.id;
    await seedResourceDenial(admin, routeOf(hidden)!, hidden, reader.accountId, ['post:read']);
    expect(ids(await get(oldest + more(first.nextCursor)))).toEqual([]);
    await w.checked(
      'POST',
      '/v1/posts/' + draft.firstPost.id + '/revisions',
      {
        body: fromPlainText('Now public'),
        visibility: 'published',
        licence: 'MIT',
        classification: { policyRevision: 1, choices: [reports] },
      },
      200,
      { headers: { 'if-match': JSON.stringify(draft.firstPost.revisionId) } },
    );
    await projectDiscussionClassification(pool, boardId, draft.id);
    // The draft predates every report. Its first publication is the newest
    // key in both the choice directory and the unfiltered directory.
    const released = await status();
    expect(released?.continuation).toBe(before?.continuation);
    expect(released?.high_thread_id).toBe(draft.id);
    expect(ids(await get(oldest + more(first.nextCursor)))).toEqual([]);
    expect(ids(await get(newest + more(last.nextCursor)))).toEqual([initial[0]!.id]);
    expect(ids(await get(newest))[0]).toBe(draft.id);
    expect(ids(await get(directory + '?sort=newest'))[0]).toBe(draft.id);
    expect(ids(await get(browse + '?sort=oldest'))[0]).toBe(initial[0]!.id);

    // A source withdrawal blocks a complete continuation even before delivery.
    const prior = await get(newest);
    await admin.query(
      "UPDATE content.thread SET visibility='taken_down',security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2",
      [routeOf(appended.id), appended.id],
    );
    await invalid(newest + more(prior.nextCursor));
    const partial = await get(newest);
    expect(partial.coverage).toBe('incomplete');
    expect(ids(partial)).not.toContain(appended.id);
    await projectDiscussionClassification(pool, boardId, appended.id);
    await invalid(newest + more(prior.nextCursor));
    expect((await status())?.ready).toBe(true);
    await w.checked('POST', '/v1/platform/exposure/realm_discussion_directory:close', undefined, 200);
  } finally {
    await w.close();
  }
}, 120_000);

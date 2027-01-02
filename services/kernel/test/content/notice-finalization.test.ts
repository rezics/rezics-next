import { expect, spyOn, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import {
  deleteExpiredNoticesPage,
  eraseAccountNoticesPage,
  finalizeOptionalNotice,
  finalizeDiscussionViewNotice,
  withWritableNoticeRoute,
} from '../../src/content/notices.ts';
import { createModerationDecisionEffect } from '../../src/content/moderation-decisions.ts';
import { createReplyNoticeEffect } from '../../src/content/reply-notices.ts';
import { readDueContentRetention } from '../../src/content/retention-routes.ts';
import { postReadableByAccount } from '../../src/content/reads.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import { createContentNotificationDriver } from './notification-driver.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

const mentions = (...accounts: string[]) => ({
  version: 'rezics-document-v1',
  profile: 'blocks',
  doc: {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: accounts.map((accountId) => ({
          type: 'mention',
          attrs: { accountId },
        })),
      },
    ],
  },
});

type ManagedMutePage = {
  viewer: { accountId: string };
  items: {
    id: string;
    target: { state: 'available'; threadId: string; title: string | null } | { state: 'withheld' };
  }[];
  next: string | null;
};

test('notice writes discard a checkout when a successful BEGIN reaches the deadline', async () => {
  const route = 0x1234;
  const notice = {
    recipientId: newId(route),
    noticeId: newId(route),
    kind: 'reply' as const,
    actorId: null,
    threadId: null,
    postId: null,
    decisionId: null,
    reportId: null,
    sourceId: newId(route),
    createdAt: new Date().toISOString(),
  };
  const start = Date.now();
  const deadline = start + 30_000;
  const now = spyOn(Date, 'now');
  try {
    for (const statement of ['BEGIN', 'BEGIN ISOLATION LEVEL READ COMMITTED']) {
      now.mockReturnValue(start);
      const queries: string[] = [];
      const releases: (Error | undefined)[] = [];
      const pool = {
        connect: async () => ({
          async query(input: { text: string }) {
            queries.push(input.text);
            now.mockReturnValue(deadline);
            return { rows: [] };
          },
          release(error?: Error) {
            releases.push(error);
          },
        }),
      } as unknown as Pool;
      const write =
        statement === 'BEGIN'
          ? withWritableNoticeRoute(pool, route, async () => undefined, deadline)
          : finalizeOptionalNotice(pool, notice, true, deadline);
      const failure = await write.catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(AccessUnavailableError);
      expect(failure).toMatchObject({ reason: 'deadline' });
      expect(queries).toEqual([statement]);
      expect(releases).toHaveLength(1);
      expect(releases[0]).toBe(failure);
    }
  } finally {
    now.mockRestore();
  }
});

test('discussion mute gates exact optional delivery, preserves moderation and retires its private rows', async () => {
  const f = await replyNoticeFixture();
  try {
    const { recipient, actor, principal, access, grant } = f.accounts;
    const route = routeOf(recipient)!;
    const target = await f.thread();
    const other = await f.thread();
    const listPath = `/v1/accounts/${recipient}/notification-mutes`;
    const otherAccountPath = `/v1/accounts/${actor}/notification-mutes`;
    const clearPath = `${listPath}:clear`;
    const mutePath = `${listPath}/${target.id}`;
    const mute = (muted: boolean) => f.call(recipient, 'PUT', mutePath, { muted });
    const clear = (muteId: string) => f.call(recipient, 'POST', clearPath, { muteId });
    const list = (query = '') => f.call(recipient, 'GET', `${listPath}${query}`);
    const reply = createReplyNoticeEffect(f.db.pool, access);
    const deliver = async (postId: string) => reply.run((await f.envelope(postId)).events.find(Boolean)!);

    expect(await f.call(null, 'GET', listPath)).toMatchObject({ status: 401 });
    expect(await f.call(actor, 'GET', listPath)).toMatchObject({ status: 404 });
    expect(await list()).toMatchObject({
      status: 200,
      value: { viewer: { accountId: recipient }, items: [], next: null },
    });
    expect(await f.call(actor, 'GET', mutePath)).toMatchObject({ status: 404 });
    expect(await f.call(actor, 'PUT', mutePath, { muted: true })).toMatchObject({ status: 404 });
    expect(await f.call(recipient, 'GET', mutePath)).toMatchObject({ status: 200, value: { muted: false } });
    expect(await mute(true)).toMatchObject({ status: 200, value: { muted: true } });
    expect((await f.call(recipient, 'GET', mutePath)).headers.get('cache-control')).toBe('private, no-store');
    const mutedPost = await f.post(target.id);
    const otherPost = await f.post(other.id);
    const late = await f.post(target.id);
    await deliver(mutedPost.id);
    await deliver(otherPost.id);
    expect(await f.notices(mutedPost.id)).toEqual([]);
    expect(await f.notices(otherPost.id)).toEqual([
      expect.objectContaining({ kind: 'reply', recipient_id: recipient }),
    ]);

    expect(await f.call(recipient, 'PUT', `${listPath}/${other.id}`, { muted: true })).toMatchObject({ status: 200 });
    const first = await list('?limit=1');
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('private, no-store');
    const firstPage = first.value as ManagedMutePage;
    expect(firstPage.viewer).toEqual({ accountId: recipient });
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.next).toEqual(expect.any(String));
    const cursorParameter = `&cursor=${encodeURIComponent(firstPage.next!)}`;
    const second = await list(`?limit=1${cursorParameter}`);
    expect(second).toMatchObject({ status: 200, value: { viewer: { accountId: recipient }, next: null } });
    const secondPage = second.value as ManagedMutePage;
    expect(secondPage.items).toHaveLength(1);

    const items = [...firstPage.items, ...secondPage.items];
    const targetMute = items.find((item) => item.target.state === 'available' && item.target.threadId === target.id)!;
    const otherMute = items.find((item) => item.target.state === 'available' && item.target.threadId === other.id)!;
    expect(targetMute).toEqual({
      id: expect.any(String),
      target: { state: 'available', threadId: target.id, title: 'Reply notices' },
    });
    expect(otherMute).toEqual({
      id: expect.any(String),
      target: { state: 'available', threadId: other.id, title: 'Reply notices' },
    });
    expect(targetMute.id).not.toBe(target.id);
    expect(otherMute.id).not.toBe(other.id);
    expect(otherMute.id).not.toBe(targetMute.id);

    const newDevice = await f.newReadClient(recipient);
    expect(await newDevice(listPath)).toMatchObject({ status: 200, value: { items, next: null } });
    expect(await newDevice(`${listPath}?limit=1${cursorParameter}`)).toMatchObject({
      status: 400,
      value: { code: 'invalid_cursor' },
    });
    expect(await list(`?limit=2${cursorParameter}`)).toMatchObject({ status: 400, value: { code: 'invalid_cursor' } });
    expect(await f.call(actor, 'GET', otherAccountPath)).toMatchObject({
      status: 200,
      value: { viewer: { accountId: actor }, items: [], next: null },
    });
    expect(await f.call(actor, 'GET', `${otherAccountPath}?limit=1${cursorParameter}`)).toMatchObject({
      status: 400,
      value: { code: 'invalid_cursor' },
    });
    expect(await f.call(actor, 'POST', clearPath, { muteId: targetMute.id })).toMatchObject({ status: 404 });
    expect(await clear(otherMute.id)).toMatchObject({ status: 204 });
    expect(await mute(true)).toMatchObject({ status: 200, value: { muted: true } });
    expect(await list()).toMatchObject({ status: 200, value: { items: [targetMute], next: null } });

    expect(await clear(targetMute.id)).toMatchObject({ status: 204 });
    expect(await clear(targetMute.id)).toMatchObject({ status: 204 });
    await deliver(late.id);
    await deliver(mutedPost.id);
    expect(await f.notices(late.id)).toEqual([]);
    expect(await f.notices(mutedPost.id)).toEqual([]);
    const subsequent = await f.post(target.id);
    await deliver(subsequent.id);
    expect(await f.notices(subsequent.id)).toEqual([
      expect.objectContaining({ kind: 'reply', recipient_id: recipient }),
    ]);

    expect(await mute(true)).toMatchObject({ status: 200, value: { muted: true } });
    const remuted = await list();
    expect(remuted).toMatchObject({ status: 200, value: { next: null } });
    const remutedPage = remuted.value as ManagedMutePage;
    expect(remutedPage.items).toHaveLength(1);
    const replacement = remutedPage.items[0]!;
    expect(replacement.target).toEqual(targetMute.target);
    expect(replacement.id).not.toBe(targetMute.id);
    expect(await clear(targetMute.id)).toMatchObject({ status: 204 });
    expect(await f.call(recipient, 'GET', mutePath)).toMatchObject({ status: 200, value: { muted: true } });
    await grant(principal, 'moderation:takedown', { route: routeOf(target.firstPost.id)!, id: target.firstPost.id });
    expect(
      await f.call(principal, 'POST', `/v1/posts/${target.firstPost.id}:takeDown`, { reason: 'Opening unavailable' }),
    ).toMatchObject({ status: 200 });
    const type = 'com.rezics.content.moderation.takedown.v1';
    const [decision] = (
      await f.db.admin.query("SELECT * FROM core.outbox WHERE type=$1 AND data->>'targetId'=$2", [
        type,
        target.firstPost.id,
      ])
    ).rows;
    expect(decision).toBeDefined();
    await createModerationDecisionEffect(f.db.pool).run({
      specversion: '1.0',
      id: decision.id,
      source: `urn:rezics:log:${decision.partition_no}.${decision.epoch}`,
      type,
      time: new Date(decision.recorded_at).toISOString(),
      datacontenttype: 'application/json',
      sequence: String(decision.position).padStart(19, '0'),
      subject: decision.subject,
      data: decision.data,
    });
    const inbox = await f.call(recipient, 'GET', `/v1/accounts/${recipient}/notifications`);
    expect(inbox.value.items).toContainEqual(expect.objectContaining({ kind: 'moderation_decision' }));
    expect(await f.call(recipient, 'GET', mutePath)).toMatchObject({ status: 404 });
    expect(await mute(true)).toMatchObject({ status: 404 });
    const concealed = await newDevice(listPath);
    expect(concealed.status).toBe(200);
    expect(concealed.value).toEqual({
      viewer: { accountId: recipient },
      items: [{ id: replacement.id, target: { state: 'withheld' } }],
      next: null,
    });
    const concealedJson = JSON.stringify(concealed.value);
    expect(concealedJson).not.toContain(target.id);
    expect(concealedJson).not.toContain(target.firstPost.id);
    expect(concealedJson).not.toContain('Reply notices');
    expect(await clear(replacement.id)).toMatchObject({ status: 204 });
    expect(await clear(replacement.id)).toMatchObject({ status: 204 });
    expect(await newDevice(listPath)).toMatchObject({ status: 200, value: { items: [], next: null } });
    expect(await mute(false)).toMatchObject({ status: 200, value: { muted: false } });
    expect(
      await f.call(recipient, 'PUT', `/v1/accounts/${recipient}/notification-mutes/${newId(route)}`, { muted: false }),
    ).toMatchObject({ status: 200, value: { muted: false } });
    expect(
      (
        await f.db.admin.query(
          'SELECT thread_id FROM content.conversation_notice_mute WHERE route=$1 AND account_id=$2 ORDER BY thread_id',
          [route, recipient],
        )
      ).rows,
    ).toEqual([target.id, other.id].sort().map((thread_id) => ({ thread_id })));

    const idleRoute = (route + 1) % 65_536;
    await f.db.admin.query(
      "INSERT INTO content.conversation_notice_mute(route,account_id,thread_id,unmuted_at) VALUES ($1,$2,$3,'2000-01-01T00:00:00Z')",
      [idleRoute, newId(idleRoute), target.id],
    );
    const cutoff = '2000-01-02T00:00:00Z';
    const due = await readDueContentRetention(f.db.pool, 'notice', cutoff, {});
    expect(due.work.flatMap(({ routes }) => routes)).toEqual([idleRoute]);
    expect(await deleteExpiredNoticesPage(f.db.pool, idleRoute, new Date(cutoff))).toBe(1);

    let next: string | null = null;
    do {
      ({ next } = await eraseAccountNoticesPage({ pool: f.db.pool }, recipient, next));
    } while (next !== null);
    expect(
      (
        await f.db.admin.query('SELECT 1 FROM content.conversation_notice_mute WHERE route=$1 AND account_id=$2', [
          route,
          recipient,
        ])
      ).rows,
    ).toEqual([]);
  } finally {
    await f.close();
  }
}, 120_000);

test('a published opening delivers mentions once and required outcomes survive optional toggles', async () => {
  const driver = await createContentNotificationDriver();
  try {
    const people = await driver.provision();
    const created = await driver.createThread(
      {
        placeId: people.publicPlaceId,
        visibility: 'published',
        body: mentions(people.mentioned.id, people.mentioned.id, people.author.id),
      },
      { actor: people.author, key: JSON.stringify(randomUUID()) },
    );
    expect(created.response.status).toBe(201);
    const thread = created.value!;
    await driver.effects('drain');
    const inbox = () => driver.inbox(people.mentioned.id, people.mentioned);
    expect((await inbox()).value!.items).toEqual([
      expect.objectContaining({
        kind: 'mention',
        target: { threadId: thread.id, postId: thread.firstPost.id },
      }),
    ]);
    expect((await driver.inbox(people.author.id, people.author)).value!.items).toEqual([]);
    await driver.effects('replay');
    expect((await inbox()).value!.items).toHaveLength(1);
    for (const kind of ['reply', 'mention'] as const)
      await driver.fixtures.notificationAllowed(people.author, kind, false);
    expect(
      (
        await driver.takedown({ kind: 'post', id: thread.firstPost.id }, 'Required outcome', {
          actor: people.moderator,
          key: JSON.stringify(randomUUID()),
        })
      ).response.status,
    ).toBe(200);
    await driver.effects('drain');
    expect((await driver.inbox(people.author.id, people.author)).value!.items).toContainEqual(
      expect.objectContaining({ kind: 'moderation_decision' }),
    );
  } finally {
    await driver.close();
  }
}, 120_000);

test('current recipient preference or eligibility before commit suppresses permanently across effect redrive', async () => {
  const f = await replyNoticeFixture();
  try {
    const recipient = f.accounts.recipient;
    const route = routeOf(recipient)!;
    for (const denial of ['preference', 'account'] as const) {
      const thread = await f.thread();
      const post = await f.post(thread.id);
      const event = (await f.envelope(post.id)).events.find(Boolean)!;
      const deadline = Date.now() + 30_000;
      const readable = await postReadableByAccount(
        { pool: f.db.pool, access: f.accounts.access },
        recipient,
        thread.id,
        post.id,
        { deadline },
      );
      expect(readable).toBe(true);
      if (denial === 'preference') {
        expect(
          (
            await f.call(recipient, 'PATCH', `/v1/accounts/${recipient}/preferences`, {
              expectedVersion: 0,
              notifications: { reply: false },
            })
          ).status,
        ).toBe(200);
      } else {
        await f.db.admin.query("UPDATE access.account SET state='pending' WHERE route=$1 AND account_id=$2", [
          route,
          recipient,
        ]);
      }
      await finalizeOptionalNotice(
        f.db.pool,
        {
          recipientId: recipient,
          noticeId: newId(route),
          kind: 'reply',
          actorId: f.accounts.actor,
          threadId: thread.id,
          postId: post.id,
          sourceId: post.id,
          decisionId: null,
          reportId: null,
          createdAt: event.time,
        },
        readable,
        deadline,
      );
      expect(await f.notices(post.id)).toEqual([]);
      await f.db.admin.query("UPDATE access.account SET state='active' WHERE route=$1 AND account_id=$2", [
        route,
        recipient,
      ]);
      await f.db.admin.query('DELETE FROM access.account_preferences WHERE route=$1 AND account_id=$2', [
        route,
        recipient,
      ]);
      // Run the real effect again, including the crash window before DBOS records
      // success: the already committed recipient refusal must still win.
      await createReplyNoticeEffect(f.db.pool, f.accounts.access).run(event);
      expect(await f.notices(post.id)).toEqual([]);
    }
  } finally {
    await f.close();
  }
}, 120_000);

test('a withdrawn view spends no decision, even with delivery off, and surviving matches send only once', async () => {
  const f = await replyNoticeFixture();
  try {
    const { principal: recipientId, recipient: actorId } = f.accounts;
    const preference = (expectedVersion: number, enabled: boolean) =>
      f.call(recipientId, 'PATCH', `/v1/accounts/${recipientId}/preferences`, {
        expectedVersion,
        notifications: { discussion_view: enabled },
      });
    for (const first of ['discussion_view', 'publication_activity', 'withdrawn', 'withdrawn-while-disabled']) {
      const {
        id: threadId,
        firstPost: { id: postId },
      } = await f.thread();
      const match = { recipientId, actorId, threadId, postId, createdAt: new Date().toISOString() };
      const deadline = Date.now() + 30_000;
      const view = (active: boolean) =>
        finalizeDiscussionViewNotice(f.db.pool, { ...match, readable: true }, deadline, async () => active);
      const place = () =>
        finalizeOptionalNotice(
          f.db.pool,
          {
            ...match,
            noticeId: newId(routeOf(recipientId)!),
            kind: 'publication_activity',
            sourceId: postId,
            decisionId: null,
            reportId: null,
          },
          true,
          deadline,
        );
      if (first === 'withdrawn-while-disabled') {
        const disabled = await preference(0, false);
        expect(disabled.status).toBe(200);
        expect(await view(false)).toBe('reconsider');
        expect((await preference(disabled.value.version, true)).status).toBe(200);
      } else if (first === 'withdrawn') {
        expect(await view(false)).toBe('reconsider');
      }
      if (first === 'publication_activity' || first === 'withdrawn') await place();
      // A surviving subscription can qualify on a later answer. A prior real decision still wins.
      await view(true);
      await view(true);
      await place();
      expect(await f.notices(postId)).toMatchObject([
        {
          recipient_id: recipientId,
          kind: first === 'publication_activity' || first === 'withdrawn' ? 'publication_activity' : 'discussion_view',
        },
      ]);
    }
  } finally {
    await f.close();
  }
}, 120_000);

import { expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import { createMentionNoticeEffect } from '../../src/content/mention-notices.ts';
import { createReplyNoticeEffect } from '../../src/content/reply-notices.ts';
import { routeOf } from '../../src/route/route.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

test('Reply and Mention seek across pages with current disclosure, filter-bound cursors and exact acknowledgement', async () => {
  const f = await replyNoticeFixture();
  try {
    const { actor, recipient, access, grant } = f.accounts;
    const base = `/v1/accounts/${recipient}/notifications`;
    const read = (path: string) => f.call(recipient, 'GET', path);
    const mentionThread = await f.thread(actor);
    const replyThread = await f.thread(recipient);
    const mentionEffect = createMentionNoticeEffect(f.db.pool, access);
    const replyEffect = createReplyNoticeEffect(f.db.pool, access);
    const mentionedBody = normalizeDocument({
      version: 'rezics-document-v1',
      profile: 'text',
      doc: {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            attrs: { id: 'notification-mention' },
            content: [{ type: 'mention', attrs: { accountId: recipient } }],
          },
        ],
      },
    });
    const publishMention = async () => {
      const created = await f.call(actor, 'POST', `/v1/threads/${mentionThread.id}/posts`, {
        body: mentionedBody,
        licence: 'MIT',
        subjectIds: [],
      });
      expect(created.status).toBe(201);
      const postId: string = created.value.post.id;
      await grant(recipient, 'post:read', { route: routeOf(postId)!, id: postId });
      await mentionEffect.run((await f.envelope(postId)).events.find(Boolean)!);
      expect(await f.notices(postId)).toEqual([expect.objectContaining({ recipient_id: recipient, kind: 'mention' })]);
      return postId;
    };

    const older = await publishMention();
    const newer = await publishMention();
    const unrelated: string[] = [];
    for (let index = 0; index < 5; index++) {
      const { id } = await f.post(replyThread.id);
      await replyEffect.run((await f.envelope(id)).events.find(Boolean)!);
      unrelated.push(id);
    }
    const hidden: string[] = [];
    for (let index = 0; index < 4; index++) hidden.push(await publishMention());
    await f.db.admin.query(
      `INSERT INTO access.resource_denial (route,resource_id,subject_id,action,reason,valid,transaction_id)
       SELECT $1,post_id,$2,'post:read','resource','(,)',$2 FROM unnest($3::uuid[]) AS posts(post_id)`,
      [routeOf(mentionThread.id), recipient, hidden],
    );

    const all = await read(`${base}?limit=20`);
    expect(all.status).toBe(200);
    expect(all.value.items.map((item: { kind: string; postId: string }) => [item.kind, item.postId])).toEqual([
      ...unrelated.toReversed().map((id) => ['reply', id]),
      ['mention', newer],
      ['mention', older],
    ]);
    expect((await f.call(actor, 'GET', `${base}?kind=mention`)).status).toBe(404);
    expect((await read(`${base}/count`)).value).toMatchObject({ count: unrelated.length + 2, capped: false });

    const replies = `${base}?selection=unread&kind=reply&limit=3`;
    const recent = await read(replies);
    expect(recent.value).toMatchObject({
      selection: 'unread',
      kind: 'reply',
      next: expect.any(String),
      actions: { markSeen: null },
    });
    const cursor = encodeURIComponent(recent.value.next);
    expect((await read(`${base}?selection=unread&kind=mention&limit=3&cursor=${cursor}`)).status).toBe(400);
    const earlier = await read(`${replies}&cursor=${cursor}`);
    expect(earlier.value).toMatchObject({ next: null, actions: { markSeen: null } });
    const items = [...recent.value.items, ...earlier.value.items];
    expect(items.map((item) => item.actions.open.postId)).toEqual(unrelated.toReversed());
    for (const item of items) {
      expect(item.actions.open).toEqual({ kind: 'thread_post', threadId: replyThread.id, postId: item.postId });
      expect(item.target.place).toMatchObject({ kind: 'realm', id: f.placeId, title: expect.any(String) });
    }

    const scope = `${base}?limit=1&kind=mention`;
    const first = await read(scope);
    expect(first.status).toBe(200);
    expect(first.value).toMatchObject({
      items: [],
      kind: 'mention',
      selection: 'all',
      next: expect.any(String),
      actions: { markSeen: null },
    });
    for (const postId of hidden) expect(JSON.stringify(first.value)).not.toContain(postId);
    const afterHidden = encodeURIComponent(first.value.next);
    expect((await read(`${base}?limit=1&kind=moderation_decision&cursor=${afterHidden}`)).status).toBe(400);
    expect(await read(`${base}?limit=1&cursor=${afterHidden}`)).toMatchObject({
      status: 400,
      value: { code: 'invalid_cursor' },
    });
    expect((await read(`${scope}&selection=unread&cursor=${afterHidden}`)).status).toBe(400);
    const unfiltered = await read(`${base}?limit=1`);
    expect(unfiltered.value).not.toHaveProperty('kind');
    expect((await read(`${scope}&cursor=${encodeURIComponent(unfiltered.value.next)}`)).status).toBe(400);

    const second = await read(`${scope}&cursor=${afterHidden}`);
    expect(second.status).toBe(200);
    expect(second.value.items).toEqual([expect.objectContaining({ postId: newer, kind: 'mention', unread: true })]);
    expect(second.value.actions.markSeen).toBeNull();
    const last = await read(`${scope}&cursor=${encodeURIComponent(second.value.next)}`);
    expect(last.status).toBe(200);
    expect(last.value.items).toEqual([expect.objectContaining({ postId: older, kind: 'mention', unread: true })]);
    expect(last.value.next).toBeNull();
    expect(last.value.actions.markSeen).toBeNull();

    expect((await f.call(recipient, 'POST', second.value.items[0].actions.markSeen.path)).status).toBe(204);
    const unread = await read(`${base}?limit=10&kind=mention&selection=unread`);
    expect(unread.status).toBe(200);
    expect(unread.value.items).toEqual([expect.objectContaining({ postId: older, kind: 'mention', unread: true })]);
    expect(unread.value.actions.markSeen).toBeNull();
    expect((await read(`${base}/count`)).value).toMatchObject({ count: unrelated.length + 1, capped: false });
  } finally {
    await f.close();
  }
}, 120_000);

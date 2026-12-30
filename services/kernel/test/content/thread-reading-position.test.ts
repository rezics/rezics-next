import { expect, test } from 'bun:test';
import { newId, routeOf } from '../../src/route/route.ts';
import { eraseAccountNoticesPage } from '../../src/content/notices.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

test('discussion position is private, revisitable, idempotent and redacted after target revocation', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const owner = fixture.accounts.recipient;
    const peer = fixture.accounts.actor;
    const thread = await fixture.thread();
    const reply = await fixture.post(thread.id);
    const otherThread = await fixture.thread();
    const path = `/v1/threads/${thread.id}/reading-position`;
    const original = crypto.randomUUID();
    const put = (postId: string | null, key?: string) => fixture.call(owner, 'PUT', path, { postId }, key);
    const read = (account = owner) => fixture.call(account, 'GET', path);

    const empty = await read();
    expect(empty).toMatchObject({ status: 200, value: { state: 'none' } });
    expect(empty.headers.get('cache-control')).toBe('private, no-store');
    expect((await put(otherThread.firstPost.id)).status).toBe(404);
    expect((await put(reply.id, original)).status).toBe(204);
    expect(await read()).toMatchObject({ status: 200, value: { state: 'saved', postId: reply.id } });
    expect(await read(peer)).toMatchObject({ status: 200, value: { state: 'none' } });

    expect((await put(thread.firstPost.id)).status).toBe(204);
    expect((await put(reply.id, original)).status).toBe(204);
    expect(await read()).toMatchObject({ status: 200, value: { state: 'saved', postId: thread.firstPost.id } });
    expect((await put(null, original)).status).toBe(422);
    expect((await put(reply.id)).status).toBe(204);
    await seedResourceDenial(fixture.db.pool, routeOf(reply.id)!, reply.id, owner, ['post:read']);
    const restart = await read();
    expect(restart.status).toBe(200);
    expect(restart.value).toEqual({ state: 'restart' });
    expect((await put(reply.id, original)).status).toBe(404);
    expect((await put(null)).status).toBe(204);
    expect(await read()).toMatchObject({ status: 200, value: { state: 'none' } });

    await seedResourceDenial(fixture.db.pool, routeOf(fixture.placeId)!, fixture.placeId, owner, ['realm:read']);
    expect((await read()).status).toBe(404);
    expect((await put(null)).status).toBe(404);

    const events = await fixture.db.admin.query<{ data: unknown }>(
      "SELECT data FROM core.outbox WHERE subject=$1 AND type='com.rezics.content.thread.reading-position.changed.v1'",
      [owner],
    );
    expect(events.rows).toEqual(Array.from({ length: 4 }, () => ({ data: {} })));
  } finally {
    await fixture.close();
  }
}, 120_000);

test('removing a position retains it and refuses to replace another saved position', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const reader = fixture.accounts.recipient;
    const thread = await fixture.thread();
    const reply = await fixture.post(thread.id);
    const path = `/v1/threads/${thread.id}/reading-position`;
    const save = (postId: string | null) => fixture.call(reader, 'PUT', path, { postId });
    const trash = `/v1/accounts/${reader}/trash`;
    expect((await save(reply.id)).status).toBe(204);
    expect((await save(null)).status).toBe(204);
    const [item] = (await fixture.call(reader, 'GET', trash)).value.items;
    expect(item.kind).toBe('thread_position');
    const restore = () => fixture.call(reader, 'POST', trash + '/' + item.ticket + '/restore');
    expect((await save(thread.firstPost.id)).status).toBe(204);
    expect((await restore()).status).toBe(409);
    expect((await fixture.call(reader, 'GET', path)).value.postId).toBe(thread.firstPost.id);
    expect((await save(null)).status).toBe(204);
    expect((await restore()).status).toBe(200);
    expect((await fixture.call(reader, 'GET', path)).value.postId).toBe(reply.id);
    expect((await restore()).status).toBe(404);
  } finally {
    await fixture.close();
  }
}, 120_000);

test('account cleanup deletes bounded pages of discussion positions without touching another reader', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const owner = fixture.accounts.recipient;
    const peer = fixture.accounts.actor;
    const ids = Array.from({ length: 51 }, () => newId(10));
    for (const account of [owner, peer]) {
      await fixture.db.admin.query(
        `INSERT INTO content.thread_reading_position(route, account_id, thread_id, post_id)
         SELECT $1,$2,id,id FROM unnest($3::uuid[]) id`,
        [routeOf(account), account, ids],
      );
    }
    const first = await eraseAccountNoticesPage(
      { pool: fixture.db.pool },
      owner,
      JSON.stringify({
        version: 1,
        accountId: owner,
        stage: 'discussion-positions',
        noticeAfter: null,
        finalizationAfter: null,
      }),
    );
    expect(first).toMatchObject({ found: 50, next: expect.any(String) });
    const last = await eraseAccountNoticesPage({ pool: fixture.db.pool }, owner, first.next);
    expect(last).toEqual({ found: 1, pending: 0, next: null });
    const remaining = await fixture.db.admin.query(
      `SELECT account_id::text, count(*)::integer AS size FROM content.thread_reading_position
       WHERE account_id IN ($1,$2) GROUP BY account_id`,
      [owner, peer],
    );
    expect(remaining.rows).toEqual([{ account_id: peer, size: 51 }]);
  } finally {
    await fixture.close();
  }
}, 120_000);

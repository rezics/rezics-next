import { fromPlainText } from '@rezics/document';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { routeOf } from '../../src/route/route.ts';
import { replayDiscussionEvents } from './support/discussion-place-seed.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { grantResource } from './support/native-board-host.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';

test('private unread markers follow the chosen edge and conceal a withdrawn target on both reads and retries', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { recipient: reader, actor: peer } = fixture.accounts;
    const thread = await fixture.thread();
    const reply = await fixture.post(thread.id);
    const path = `/v1/threads/${thread.id}/read-frontier`;
    const list = '/v1/me/thread-read-frontiers';
    const read = () => fixture.call(reader, 'GET', path);
    const through = { expectedVersion: null, mark: { edge: 'through', postId: thread.firstPost.id } };
    const key = randomUUID();
    expect((await fixture.call(reader, 'PUT', path, through, key)).status).toBe(204);
    const first = await read();
    expect(first.headers.get('cache-control')).toBe('private, no-store');
    expect(first.value).toEqual({
      state: 'marked',
      version: expect.any(String),
      mark: through.mark,
      next: { state: 'unread', postId: reply.id },
    });
    expect((await fixture.call(reader, 'GET', list)).value.items).toMatchObject([
      { threadId: thread.id, frontier: first.value },
    ]);
    expect((await fixture.call(peer, 'GET', list)).value.items).toEqual([]);
    expect((await fixture.call(reader, 'PUT', path, through)).status).toBe(409);

    const from = { expectedVersion: first.value.version, mark: { edge: 'from', postId: reply.id } };
    const secondKey = randomUUID();
    expect((await fixture.call(reader, 'PUT', path, from, secondKey)).status).toBe(204);
    expect((await fixture.call(reader, 'PUT', path, through, key)).status).toBe(204);
    const second = await read();
    expect(second.value).toMatchObject({ mark: from.mark, next: { state: 'unread', postId: reply.id } });
    expect(second.value.version).not.toBe(first.value.version);

    await seedResourceDenial(fixture.db.pool, routeOf(reply.id)!, reply.id, reader, ['post:read']);
    const restart = { state: 'restart', version: second.value.version };
    expect((await read()).value).toEqual(restart);
    expect((await fixture.call(reader, 'GET', list)).value.items[0].frontier).toEqual(restart);
    expect((await fixture.call(reader, 'PUT', path, from, secondKey)).status).toBe(404);
    expect((await fixture.call(reader, 'PUT', path, { expectedVersion: restart.version, mark: null })).status).toBe(
      204,
    );
    expect((await read()).value).toEqual({ state: 'none' });
    const trash = '/v1/accounts/' + reader + '/trash';
    const [item] = (await fixture.call(reader, 'GET', trash)).value.items;
    expect(item.kind).toBe('thread_frontier');
    expect((await fixture.call(reader, 'POST', trash + '/' + item.ticket + '/clear')).status).toBe(200);
    expect((await fixture.call(reader, 'GET', trash + '/' + item.ticket)).status).toBe(404);
    const kept = await fixture.db.admin.query(
      'SELECT post_id FROM content.thread_read_frontier WHERE account_id=$1 AND deletion_id IS NOT NULL',
      [reader],
    );
    expect(kept.rows).toEqual([{ post_id: reply.id }]);
  } finally {
    await fixture.close();
  }
}, 120_000);

test('a deleted public parent preserves only the nested reply admitted for each visitor', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { recipient: reader, actor: author } = fixture.accounts;
    const thread = await fixture.thread();
    const parent = await fixture.post(thread.id, author);
    const child = await fixture.post(thread.id, author, parent.id);
    const posts = `/v1/threads/${thread.id}/posts`;
    const frontier = `/v1/threads/${thread.id}/read-frontier`;
    const recent = `/v1/publication-places/${fixture.placeId}/threads?kind=discussion&sort=recent`;
    const exact = '/v1/posts/' + child.id;
    const mark = { edge: 'through', postId: thread.firstPost.id };
    expect((await fixture.call(reader, 'PUT', frontier, { expectedVersion: null, mark })).status).toBe(204);
    expect((await fixture.call(author, 'DELETE', '/v1/posts/' + parent.id)).status).toBe(204);
    await replayDiscussionEvents(fixture.db.pool, routeOf(thread.id)!);

    const activity = async (viewer: string | null) => {
      const page = await fixture.call(viewer, 'GET', recent);
      expect(page.status).toBe(200);
      expect(page.value.threads).toMatchObject([{ id: thread.id }]);
      return page.value.threads[0].activity;
    };
    const visible = { replyStatus: 'unaccepted', latestReply: { postId: child.id } };
    for (const viewer of [null, reader]) {
      const listed = await fixture.call(viewer, 'GET', posts);
      expect(listed.value.posts).toContainEqual(expect.objectContaining({ id: child.id, parentId: parent.id }));
      expect((await fixture.call(viewer, 'GET', exact)).value.post).toMatchObject({
        id: child.id,
        revisionId: child.revisionId,
      });
      expect(await activity(viewer)).toMatchObject(visible);
    }
    expect((await fixture.call(reader, 'GET', frontier)).value.next).toEqual({ state: 'unread', postId: child.id });

    // The placeholder itself carries no entitlement. The exact reader must still
    // check the erased ancestor for the visitor before the list can link its child.
    await seedResourceDenial(fixture.db.pool, routeOf(parent.id)!, parent.id, reader, ['post:read']);
    expect((await fixture.call(reader, 'GET', exact)).status).toBe(404);
    expect(await activity(reader)).toEqual({ replyStatus: 'no-replies' });
    expect((await fixture.call(reader, 'GET', frontier)).value.next).toEqual({ state: 'caught_up' });
    expect(await activity(null)).toMatchObject(visible);
  } finally {
    await fixture.close();
  }
}, 120_000);

test('an unread continuation crosses a full hidden range for this reader alone', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { recipient: reader, actor: peer } = fixture.accounts;
    const thread = await fixture.thread();
    const path = `/v1/threads/${thread.id}`;
    const marker = path + '/read-frontier';
    const mark = { edge: 'through', postId: thread.firstPost.id };
    expect((await fixture.call(reader, 'PUT', marker, { expectedVersion: null, mark })).status).toBe(204);
    for (let index = 0; index < 20; index++) {
      const hidden = await fixture.post(thread.id);
      await seedResourceDenial(fixture.db.pool, routeOf(hidden.id)!, hidden.id, reader, ['post:read']);
    }
    const exhausted = (await fixture.call(reader, 'GET', marker)).value;
    expect(exhausted.next).toEqual({ state: 'caught_up' });
    const visible = await fixture.post(thread.id);
    const sparse = (await fixture.call(reader, 'GET', marker)).value;
    expect(sparse.next).toEqual({ state: 'more', cursor: expect.any(String) });
    const destination = path + '/reading-page?cursor=' + encodeURIComponent(sparse.next.cursor);
    expect((await fixture.call(peer, 'GET', destination)).value.code).toBe('invalid_cursor');
    expect((await fixture.call(reader, 'GET', destination)).value.replies.items).toMatchObject([{ id: visible.id }]);
    expect((await fixture.call(reader, 'GET', marker)).value).toMatchObject({
      version: exhausted.version,
      mark,
      next: { state: 'more' },
    });
  } finally {
    await fixture.close();
  }
}, 120_000);

test('a private discussion list rechecks a Realm on selection and permits deletion after loss of access', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { recipient: reader, actor: peer } = fixture.accounts;
    const path = '/v1/me/discussion-lists';
    const slot = 1;
    const create = { slot, expectedVersion: null, list: { title: 'Reading group', realmIds: [fixture.placeId] } };
    const key = randomUUID();
    const select = () => fixture.call(reader, 'GET', path + '?slot=1');
    expect((await fixture.call(reader, 'PUT', path, create, key)).status).toBe(204);
    const page = await select();
    expect(page.headers.get('cache-control')).toBe('private, no-store');
    expect(page.value.selected).toMatchObject({
      slot,
      version: expect.any(String),
      sources: [{ state: 'available', id: fixture.placeId }],
    });
    expect((await fixture.call(peer, 'GET', path + '?slot=1')).value).toEqual({ items: [], selected: null });
    expect((await fixture.call(reader, 'PUT', path, create)).status).toBe(409);

    await seedResourceDenial(fixture.db.pool, routeOf(fixture.placeId)!, fixture.placeId, reader, ['realm:read']);
    expect((await select()).value.selected.sources).toEqual([{ state: 'unavailable' }]);
    expect((await fixture.call(reader, 'PUT', path, create, key)).status).toBe(404);
    const remove = { slot, expectedVersion: page.value.selected.version, list: null };
    expect((await fixture.call(reader, 'PUT', path, remove)).status).toBe(204);
    expect((await select()).value).toEqual({ items: [], selected: null });
    const trash = '/v1/accounts/' + reader + '/trash';
    const [item] = (await fixture.call(reader, 'GET', trash)).value.items;
    expect(item.kind).toBe('discussion_list');
    expect((await fixture.call(reader, 'GET', trash + '/' + item.ticket)).value).toEqual({ title: 'Reading group' });
    expect((await fixture.call(reader, 'POST', trash + '/' + item.ticket + '/restore')).status).toBe(404);
    expect((await select()).value).toEqual({ items: [], selected: null });
  } finally {
    await fixture.close();
  }
}, 120_000);

test('only a place moderator can lock and reopen replies and an old receipt cannot relock the thread', async () => {
  const fixture = await replyNoticeFixture();
  try {
    const { recipient: author, actor: peer, principal: moderator, grant } = fixture.accounts;
    const thread = await fixture.thread();
    const path = `/v1/threads/${thread.id}/reply-lock`;
    const lock = { expectedVersion: null, reason: 'concluded' };
    await grant(moderator, 'moderation:takedown', grantResource(fixture.placeId));
    expect((await fixture.call(author, 'GET', path)).value).toEqual({ version: null, reason: null, canManage: false });
    expect((await fixture.call(author, 'PUT', path, lock)).status).toBe(403);

    const key = randomUUID();
    expect((await fixture.call(moderator, 'PUT', path, lock, key)).status).toBe(204);
    const locked = await fixture.call(moderator, 'GET', path);
    expect(locked.value).toEqual({ version: expect.any(String), reason: lock.reason, canManage: true });
    const reply = { body: fromPlainText('New reply'), licence: 'MIT', subjectIds: [] };
    const post = () => fixture.call(peer, 'POST', `/v1/threads/${thread.id}/posts`, reply);
    expect((await post()).status).toBe(409);
    const open = { expectedVersion: locked.value.version, reason: null };
    expect((await fixture.call(moderator, 'PUT', path, open)).status).toBe(204);
    expect((await fixture.call(moderator, 'PUT', path, lock)).status).toBe(409);
    expect((await fixture.call(moderator, 'PUT', path, lock, key)).status).toBe(204);
    expect((await post()).status).toBe(201);

    await seedResourceDenial(fixture.db.pool, routeOf(fixture.placeId)!, fixture.placeId, moderator, [
      'moderation:takedown',
    ]);
    expect((await fixture.call(moderator, 'PUT', path, lock, key)).status).toBe(403);
  } finally {
    await fixture.close();
  }
}, 120_000);

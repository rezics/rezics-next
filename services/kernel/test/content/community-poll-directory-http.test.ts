import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { createReactionRelayBase } from './reaction-relay-convergence-fixture.ts';
import { routeOf } from '../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

test('the gated Realm poll directory pages the current public state without another Realm or protected opening', async () => {
  const fixture = await createReactionRelayBase();
  const { system, author, other, mainTarget, command, call } = fixture;
  const pool = system.database.pool;
  const gate = 'gate:community_poll_directory';
  const path = `/v1/realms/${mainTarget.realmId}/polls`;
  const list = (query = '', bearer = author.bearer, route = path) => call('GET', route + query, { bearer });
  const question = (title: string) => `Which option for ${title}?`;
  const createPoll = async (
    placeId: string,
    title: string,
    visibility: 'published' | 'protected' = 'published',
    closesAt?: string,
  ) => {
    const created = await command<{ thread: { id: string; firstPost: { id: string } } }>('POST', '/v1/threads', {
      placeId,
      kind: 'discussion',
      title,
      visibility,
      body: fromPlainText(title),
      licence: 'CC0-1.0',
      subjectIds: [],
      poll: {
        question: question(title),
        options: [
          { kind: 'text', label: 'A' },
          { kind: 'text', label: 'B' },
        ],
        ...(closesAt === undefined ? {} : { closesAt }),
      },
    });
    return created.thread;
  };
  try {
    await installIdentityGrants(pool, GLOBAL_CONTEXT, author.accountId, ['gate:any']);
    expect((await list()).value).toMatchObject({ code: 'platform_closed' });
    await installIdentityGrants(pool, GLOBAL_CONTEXT, author.accountId, [gate]);
    await installIdentityGrants(pool, GLOBAL_CONTEXT, other.accountId, [gate]);

    const foreign = await fixture.createRealmTarget('Polls in another Realm', 'public');
    const privateRealm = await fixture.createRealmTarget('Protected poll Realm', 'protected');
    const start = Date.now();
    await system.clock.setCommandTime(new Date(start).toISOString());
    const closesAt = new Date(start + 30_000).toISOString();
    const first = await createPoll(mainTarget.realmId, 'No deadline');
    const second = await createPoll(mainTarget.realmId, 'Scheduled cutoff', 'published', closesAt);
    await createPoll(mainTarget.realmId, 'Protected opening', 'protected');
    await createPoll(foreign.realmId, 'Foreign opening');
    await createPoll(privateRealm.realmId, 'Protected Realm opening');

    const page = await list('?status=open&limit=1');
    expect(page.response.status).toBe(200);
    expect(page.response.headers.get('cache-control')).toBe('private, no-store');
    expect(page.value?.items).toEqual([
      {
        threadId: first.id,
        boardId: mainTarget.boardId,
        title: 'No deadline',
        question: question('No deadline'),
        state: 'open',
        closesAt: null,
      },
    ]);
    expect(typeof page.value?.next).toBe('string');
    const cursor = encodeURIComponent(page.value!.next);
    const continuation = `?status=open&limit=1&cursor=${cursor}`;
    const next = await list(continuation);
    expect(next.response.status).toBe(200);
    expect(next.value?.items).toEqual([
      {
        threadId: second.id,
        boardId: mainTarget.boardId,
        title: 'Scheduled cutoff',
        question: question('Scheduled cutoff'),
        state: 'open',
        closesAt,
      },
    ]);
    expect(next.value?.next).toBeNull();
    expect((await list(`?status=closed&limit=1&cursor=${cursor}`)).value).toMatchObject({ code: 'invalid_cursor' });
    expect((await list(continuation, other.bearer)).value).toMatchObject({ code: 'invalid_cursor' });
    expect((await list(continuation, author.bearer, `/v1/realms/${foreign.realmId}/polls`)).value).toMatchObject({
      code: 'invalid_cursor',
    });
    expect((await list('', author.bearer, `/v1/realms/${privateRealm.realmId}/polls`)).response.status).toBe(404);
    expect((await list('?status=closed')).value).toEqual({ items: [], next: null });

    const closed = await call('POST', `/v1/threads/${first.id}/poll:close`, {
      bearer: author.bearer,
      key: randomUUID(),
    });
    expect(closed.response.status, closed.text).toBe(204);
    await system.clock.setCommandTime(closesAt);
    expect((await list('?status=open')).value).toEqual({ items: [], next: null });
    const closedPage = await list('?status=closed');
    expect(closedPage.value?.items.map(({ threadId }: { threadId: string }) => threadId)).toEqual([
      second.id,
      first.id,
    ]);

    const pollPublished = async () => {
      const result = await pool.query(
        'SELECT directory_published FROM content.community_poll WHERE route=$1 AND thread_id=$2',
        [routeOf(second.id), second.id],
      );
      expect(result.rowCount).toBe(1);
      return result.rows[0].directory_published;
    };
    expect(await pollPublished()).toBe(true);
    const removed = await call('DELETE', `/v1/posts/${second.firstPost.id}`, {
      bearer: author.bearer,
      key: randomUUID(),
    });
    expect(removed.response.status, removed.text).toBe(204);
    expect(await pollPublished()).toBe(false);
    const afterDelete = await list('?status=closed');
    expect(afterDelete.value?.items.map(({ threadId }: { threadId: string }) => threadId)).toEqual([first.id]);
    expect(afterDelete.value?.next).toBeNull();

    const restored = await call('POST', `/v1/posts/${second.firstPost.id}:restore`, {
      bearer: author.bearer,
      key: randomUUID(),
    });
    expect(restored.response.status, restored.text).toBe(204);
    const closedIds = async () =>
      (await list('?status=closed')).value?.items.map(({ threadId }: { threadId: string }) => threadId);
    expect(await pollPublished()).toBe(true);
    expect(await closedIds()).toEqual([second.id, first.id]);
    for (const visibility of ['protected', 'published']) {
      const changed = await pool.query(
        `UPDATE content.thread SET visibility=$3,security_revision=security_revision+1 WHERE route=$1 AND thread_id=$2`,
        [routeOf(second.id), second.id, visibility],
      );
      expect(changed.rowCount).toBe(1);
      expect(await pollPublished()).toBe(visibility === 'published');
      expect(await closedIds()).toEqual(visibility === 'published' ? [second.id, first.id] : [first.id]);
    }
    const grant = await pool.query(
      `DELETE FROM access.resource_grant
       WHERE route = 0 AND resource_id = $1 AND subject_kind = 'identity'
         AND subject_id = $2 AND subject_role = '' AND action = $3`,
      [GLOBAL_CONTEXT, author.accountId, gate],
    );
    expect(grant.rowCount).toBe(1);
    const revoked = await list(continuation);
    expect(revoked.response.status).toBe(403);
    expect(revoked.value).toMatchObject({ code: 'platform_closed' });
    expect(revoked.text).not.toContain(question('Scheduled cutoff'));
  } finally {
    await system.close();
  }
}, 120_000);

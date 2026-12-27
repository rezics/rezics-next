import '../../src/http/kernel.ts';
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { createPublishingGrant, revokePublishingGrant } from '../../src/access/publishing-grants.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { deliverAuthorItems } from './support/deliver-author-items.ts';
import { seedResourceDenial } from './support/disclosure-fixtures.ts';
import { slowModeFixture } from './support/slow-mode-fixture.ts';

setDefaultTimeout(180_000);
let f: Awaited<ReturnType<typeof slowModeFixture>>;
beforeAll(async () => {
  f = await slowModeFixture();
});
afterAll(async () => {
  await f?.close();
});

async function ownerContext() {
  const deadline = Date.now() + 30_000;
  return { pool: f.pool, actor: await f.authenticate('author', deadline), deadline };
}

async function authorize(threadId?: string) {
  const dependencies = { pool: f.pool, access: f.system.access };
  const accountId = f.author.actor.accountId;
  const executor = f.system.actors.other.actor.accountId;
  const created = await createPublishingGrant(dependencies, await ownerContext(), {
    accountId,
    key: crypto.randomUUID(),
    grant: {
      recipient: { kind: 'account', id: executor },
      placeId: f.placeId,
      ...(threadId ? { threadId } : {}),
      actions: threadId ? ['post:create'] : ['thread:create', 'post:create'],
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    },
  });
  const { requestedBy } = created.value;
  const grantId = requestedBy.split(':').at(-1)!;
  return {
    executor,
    requestedBy,
    publishingAs: { accountId, grantId },
    revoke: async () =>
      revokePublishingGrant(dependencies, await ownerContext(), { accountId, grantId, key: crypto.randomUUID() }),
  };
}

async function emptyCommand(bearer: string, method: 'DELETE' | 'PUT', path: string, body?: unknown) {
  const response = await f.system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }),
  );
  return response.status;
}

test('delegated openings and replies retain private execution evidence and public owner rights across revocation', async () => {
  const { executor, publishingAs, requestedBy, revoke } = await authorize();
  const { accountId, grantId } = publishingAs;
  const author = { authorId: accountId, publishedByDelegate: true };
  const opening = {
    body: fromPlainText('Our shared announcement'),
    title: 'Announcement',
    licence: 'MIT',
    placeId: f.placeId,
    visibility: 'published',
    publishingAs,
  };
  const created = await f.call('POST', '/v1/threads', opening, { other: true });
  expect(created.status, JSON.stringify(created.value)).toBe(201);
  const { thread } = created.value;
  expect(thread).toMatchObject({ ...author, firstPost: author });
  const reply = { body: fromPlainText('One detail'), licence: 'MIT', publishingAs };
  const key = crypto.randomUUID();
  const publish = () => f.call('POST', `/v1/threads/${thread.id}/posts`, reply, { other: true, key });
  const published = await publish();
  expect(published.status, JSON.stringify(published.value)).toBe(201);
  const { post } = published.value;
  expect(post).toMatchObject({ ...author, parentId: null });
  expect((await publish()).value.post.id).toBe(post.id);

  const route = routeOf(thread.id)!;
  const { rows } = await f.pool.query(
    `SELECT p.author_account_id, w.actor_account_id AS executor, w.requested_by, c.actor_account_id AS receipt_owner
     FROM content.post AS p
     JOIN editorial.write_basis AS w ON w.partition_no=$1 AND w.transaction_id=p.recorded_transaction_id
     JOIN core.receipt AS c ON c.partition_no=w.partition_no AND c.transaction_id=w.transaction_id
     WHERE p.route=$2 AND p.thread_id=$3`,
    [partitionOf(route), route, thread.id],
  );
  const expected = { author_account_id: accountId, executor, requested_by: requestedBy, receipt_owner: executor };
  expect(rows).toEqual([expected, expected]);
  const page = await f.call('GET', `/v1/threads/${thread.id}/reading-page`, undefined, { anonymous: true });
  expect(page.status).toBe(200);
  expect(page.value.thread).toMatchObject({ ...author, firstPost: author });
  expect(page.value.replies.items).toMatchObject([{ ...author, id: post.id }]);
  expect(JSON.stringify(page.value)).not.toContain(grantId);
  expect(JSON.stringify(page.value)).not.toContain(executor);

  // Same key, same text. Removing the assignment changes the executor's command digest,
  // while the author has an independent receipt namespace and can publish directly.
  const direct = { body: reply.body, licence: reply.licence };
  const posts = `/v1/threads/${thread.id}/posts`;
  expect((await f.call('POST', posts, direct, { other: true, key })).status).toBe(422);
  const own = await f.call('POST', posts, direct, { key });
  expect(own.status).toBe(201);
  expect(own.value.post.id).not.toBe(post.id);
  expect(own.value.post).not.toHaveProperty('publishedByDelegate');

  // The same effect supplies both author contribution lists and account erasure locators.
  await deliverAuthorItems(thread.id, f.pool);
  for (const [list, item] of [
    ['threads', thread],
    ['posts', post],
  ] as const) {
    const owner = await f.call('GET', `/v1/accounts/${accountId}/${list}`);
    expect(owner.value[list]).toContainEqual(expect.objectContaining({ ...author, id: item.id }));
    const actor = await f.call('GET', `/v1/accounts/${executor}/${list}`);
    expect(actor.value[list]).not.toContainEqual(expect.objectContaining({ id: item.id }));
  }
  const path = `/v1/posts/${post.id}`;
  expect((await f.revise(post, {}, { other: true })).status).toBe(403);
  expect(await emptyCommand(f.system.actors.other.bearer, 'DELETE', path)).toBe(403);
  await revoke();
  expect((await publish()).status).toBe(403);
  const edited = await f.revise(post, {});
  expect(edited.status, JSON.stringify(edited.value)).toBe(200);
  expect(edited.value.post).toMatchObject(author);
  expect(await emptyCommand(f.author.bearer, 'DELETE', path)).toBe(204);
});

test('a thread-scoped grant cannot widen publication or let either account bypass slow mode', async () => {
  const thread = await f.thread();
  expect(thread).not.toHaveProperty('publishedByDelegate');
  const neighbour = await f.thread();
  const draft = await f.reply(thread.id, 'draft');
  const { publishingAs } = await authorize(thread.id);
  const direct = { body: fromPlainText('Public reply'), licence: 'MIT' };
  const reply = { ...direct, publishingAs };
  const posts = `/v1/threads/${thread.id}/posts`;
  const key = crypto.randomUUID();
  const publish = () => f.call('POST', posts, reply, { other: true, key });
  expect((await f.call('POST', `/v1/threads/${neighbour.id}/posts`, reply, { other: true })).status).toBe(403);
  expect((await f.call('POST', posts, { ...reply, parentId: draft.id }, { other: true })).status).toBe(404);
  for (const extra of [
    { visibility: 'draft' },
    { visibility: 'protected' },
    { subjectIds: [thread.id] },
    { mediaIds: [thread.id] },
  ]) {
    expect((await f.call('POST', posts, { ...reply, ...extra }, { other: true })).status).toBe(400);
  }
  expect((await f.set(60)).status).toBe(200);
  try {
    const first = await publish();
    expect(first.status, JSON.stringify(first.value)).toBe(201);
    expect((await publish()).value.post.id).toBe(first.value.post.id);
    for (const other of [false, true]) {
      const denied = await f.call('POST', posts, direct, { other });
      expect(denied.status).toBe(429);
      expect(denied.value.code).toBe('board_slow_mode');
    }
  } finally {
    await f.set(0);
  }
  const lock = { expectedVersion: null, reason: 'concluded' };
  expect(await emptyCommand(f.system.actors.moderator.bearer, 'PUT', `/v1/threads/${thread.id}/reply-lock`, lock)).toBe(
    204,
  );
  expect((await f.call('POST', posts, reply, { other: true })).status).toBe(409);
  // Locks block new effects. A current denial against the owner also blocks an old receipt.
  expect((await publish()).status).toBe(201);
  await seedResourceDenial(f.pool, routeOf(thread.id)!, thread.id, publishingAs.accountId, ['post:create']);
  expect((await publish()).status).toBe(403);
});

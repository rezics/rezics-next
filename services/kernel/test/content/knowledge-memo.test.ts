import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

setDefaultTimeout(180_000);
let fixture: Awaited<ReturnType<typeof postPublicationFixture>>;
let owner: string;
let base: string;

beforeAll(async () => {
  fixture = await postPublicationFixture();
  owner = fixture.author.actor.accountId;
  base = `/v1/accounts/${owner}/knowledge/memos`;
});

afterAll(async () => {
  await fixture?.close();
});

async function get(path: string) {
  const result = await fixture.call('GET', path);
  expect(result.status, JSON.stringify(result.value)).toBe(200);
  return result.value;
}

test('an account-only client can create and reopen a memo without Search or Subject scopes', async () => {
  const { system } = fixture;
  const accountId = system.actors.other.actor.accountId;
  const { bearer } = await system.auth.issue({
    accountId,
    clientId: system.auth.ordinaryClient.id,
    scopes: ['account:read', 'account:update'],
  });
  const url = `https://content.test/v1/accounts/${accountId}/knowledge/memos`;
  const authorization = `Bearer ${bearer}`;
  const input = { body: fromPlainText('On the way home') };
  const create = await system.kernel.handle(
    new Request(url, {
      method: 'POST',
      headers: {
        authorization,
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
      },
      body: JSON.stringify(input),
    }),
  );
  expect(create.status).toBe(200);
  expect(create.headers.get('cache-control')).toBe('private, no-store');
  const { memoId } = (await create.json()) as { memoId: string };
  const open = await system.kernel.handle(new Request(`${url}/${memoId}`, { headers: { authorization } }));
  expect(open.status).toBe(200);
  expect(open.headers.get('cache-control')).toBe('private, no-store');
  expect(await open.json()).toMatchObject({ ...input, memoId, subjectIds: [] });
});

test('one untitled line survives a lost acknowledgement and a tied capture time without a public anchor', async () => {
  const { call, command, pool } = fixture;
  const input = { body: fromPlainText('An unfinished idea') };
  expect((await call('POST', base, { body: fromPlainText('   ') })).status).toBe(400);
  expect((await call('POST', base, { ...input, visibility: 'public' })).status).toBe(400);
  expect((await call('POST', base, { body: fromPlainText('A block', 'blocks') })).status).toBe(400);

  const key = crypto.randomUUID();
  const [first, retry] = await Promise.all([call('POST', base, input, { key }), call('POST', base, input, { key })]);
  expect(first.status, JSON.stringify(first.value)).toBe(200);
  expect(retry).toEqual(first);
  const created = first.value;
  expect(Object.keys(created).sort()).toEqual(['memoId', 'revisionId', 'versionId']);
  expect((await call('POST', base, { body: fromPlainText('Different') }, { key })).status).toBe(422);
  const path = `${base}/${created.memoId}`;
  expect(await get(path)).toMatchObject({ ...created, ...input, subjectIds: [] });
  expect((await call('GET', path, undefined, { anonymous: true })).status).toBe(401);
  for (const target of [base, path, `${path}/history`])
    expect((await call('GET', target, undefined, { other: true })).status).toBe(404);
  expect((await call('POST', base, input, { key, other: true })).status).toBe(404);
  expect((await call('GET', `/v1/knowledge/documents/${created.memoId}`, undefined, { anonymous: true })).status).toBe(
    404,
  );
  const route = routeOf(owner)!;
  const events = await pool.query('SELECT type,data FROM core.outbox WHERE partition_no=$1 AND subject=$2', [
    partitionOf(route),
    created.memoId,
  ]);
  expect(events.rows).toEqual([{ type: 'com.rezics.content.knowledge.memo.changed.v1', data: {} }]);
  const notebooks = await pool.query(
    'SELECT 1 FROM content.knowledge_notebook WHERE route=$1 AND owner_account_id=$2 LIMIT 1',
    [route, owner],
  );
  expect(notebooks.rowCount).toBe(0);

  const second = await command(base, { body: fromPlainText('📝'.repeat(161)) }, 200);
  const ids = [created.memoId, second.memoId].sort().reverse();
  // Force the same sub-millisecond capture instant, with a sentinel later than all fixture writes.
  await pool.query(
    `UPDATE content.knowledge_memo SET created_at='2099-01-01T00:00:00.123456Z'
    WHERE route=$1 AND memo_id=ANY($2::uuid[])`,
    [route, ids],
  );
  const start = await get(`${base}?limit=1`);
  const cursor = encodeURIComponent(start.next);
  const continuation = await get(`${base}?limit=1&cursor=${cursor}`);
  const items = [...start.items, ...continuation.items];
  expect(items.map((item) => item.memoId)).toEqual(ids);
  expect(items.find((item) => item.memoId === second.memoId).excerpt).toBe('📝'.repeat(160));
  for (const item of items) expect(item).not.toHaveProperty('body');
  expect((await call('GET', `${base}?limit=1&state=trashed&cursor=${cursor}`)).status).toBe(400);
  expect((await call('GET', `${path}/history?limit=1&cursor=${cursor}`)).status).toBe(400);
});

test('a withdrawn book hides one link in current and exact reads without blocking a private edit or removal', async () => {
  const { call, command, pool } = fixture;
  const input = { body: fromPlainText('Compare the endings') };
  const created = await command(base, input, 200);
  const path = `${base}/${created.memoId}`;
  const before = await get(path);
  const book = async (en: string) =>
    (await command('/v1/subjects', { type: 'schema:Book', labels: { en } })).subject.id;
  const [a, b] = [await book('First edition'), await book('Revisited')];
  const link = { expectedVersionId: created.versionId, link: { add: a } };
  const key = crypto.randomUUID();
  const linked = await call('PUT', path, link, { key });
  expect(linked.status, JSON.stringify(linked.value)).toBe(200);
  const first = linked.value;
  expect(first.revisionId).not.toBe(created.revisionId);
  expect(await get(path)).toMatchObject({
    ...first,
    subjectIds: [a],
    sha256: before.sha256,
    createdAt: before.createdAt,
  });
  expect((await call('PUT', path, link)).status).toBe(412);
  expect((await call('PUT', path, { ...link, expectedVersionId: first.versionId })).status).toBe(400);
  const both = await command(path, { expectedVersionId: first.versionId, link: { add: b } }, 200, 'PUT');
  const visibility = (state: string) =>
    pool.query(
      'UPDATE semantic.subject SET visibility=$3,security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2',
      [routeOf(a), a, state],
    );
  await visibility('hidden');
  expect(await call('PUT', path, link, { key })).toEqual(linked);
  const exact = `${path}?revisionId=${first.revisionId}`;
  expect(await get(exact)).toMatchObject({ ...input, subjectIds: [null] });
  expect(await get(path)).toMatchObject({ ...both, subjectIds: [null, b] });
  const edited = await command(
    path,
    { expectedVersionId: both.versionId, body: fromPlainText('Reconsider chapter one') },
    200,
    'PUT',
  );
  expect(await get(path)).toMatchObject({ ...edited, subjectIds: [null, b], createdAt: before.createdAt });
  const removed = await command(path, { expectedVersionId: edited.versionId, link: { remove: 0 } }, 200, 'PUT');
  expect((await call('PUT', path, { expectedVersionId: removed.versionId, link: { add: a } })).status).toBe(404);
  await visibility('visible');
  expect((await get(exact)).subjectIds).toEqual([a]);
  expect((await get(path)).subjectIds).toEqual([b]);
  const page = await get(`${path}/history?limit=3`);
  const next = await get(`${path}/history?limit=3&cursor=${encodeURIComponent(page.next)}`);
  expect([...page.items, ...next.items].map((row) => row.revisionId).sort()).toEqual(
    [created, first, both, edited, removed].map((row) => row.revisionId).sort(),
  );
  expect(next.next).toBeNull();
});

test('restore revives the same revision without accepting an edit based on its pre-trash version', async () => {
  const { call, command } = fixture;
  const created = await command(base, { body: fromPlainText('Still private') }, 200);
  const path = `${base}/${created.memoId}`;
  const basis = { expectedVersionId: created.versionId };
  const trashed = await command(`${path}:trash`, basis, 200);
  expect(trashed.revisionId).toBe(created.revisionId);
  expect(trashed.versionId).not.toBe(created.versionId);
  for (const target of [path, `${path}/history`, `${path}?revisionId=${created.revisionId}`])
    expect((await call('GET', target)).status).toBe(404);
  expect((await get(base)).items).not.toContainEqual(expect.objectContaining({ memoId: created.memoId }));
  const trash = await get(`${base}?state=trashed`);
  expect(trash.items).toContainEqual(
    expect.objectContaining({ ...trashed, excerpt: 'Still private', restoreUntil: expect.any(String) }),
  );
  expect((await call('POST', `${path}:restore`, basis)).status).toBe(412);
  const restored = await command(`${path}:restore`, { expectedVersionId: trashed.versionId }, 200);
  expect(restored.revisionId).toBe(created.revisionId);
  expect(restored.versionId).not.toBe(created.versionId);
  expect((await call('PUT', path, { ...basis, body: fromPlainText('Stale edit') })).status).toBe(412);
  expect(await get(path)).toMatchObject(restored);
  expect((await get(`${path}/history`)).items).toHaveLength(1);

  const key = crypto.randomUUID();
  const latest = { expectedVersionId: restored.versionId };
  const again = await call('POST', `${path}:trash`, latest, { key });
  expect(again.status).toBe(200);
  // A hold preserves expired bytes for disposition. It cannot extend the owner's restore window.
  await fixture.pool.query(
    "UPDATE content.knowledge_memo SET deleted_at='2000-01-01T00:00:00Z',legal_hold=true WHERE route=$1 AND memo_id=$2",
    [routeOf(owner), created.memoId],
  );
  expect((await get(`${base}?state=trashed`)).items).not.toContainEqual(
    expect.objectContaining({ memoId: created.memoId }),
  );
  expect((await call('POST', `${path}:trash`, latest, { key })).status).toBe(404);
  expect((await call('POST', `${path}:restore`, { expectedVersionId: again.value.versionId })).status).toBe(404);
});

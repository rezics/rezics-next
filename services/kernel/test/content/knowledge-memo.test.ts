import { afterAll, beforeAll, expect, setDefaultTimeout, test } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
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
  expect(await open.json()).toMatchObject({ ...input, memoId, subjectIds: [], pinned: false, tags: [] });
  const search = await system.kernel.handle(
    new Request(`${url}:search`, {
      method: 'POST',
      headers: { authorization, 'content-type': 'application/json' },
      body: JSON.stringify({ q: 'WAY home' }),
    }),
  );
  expect(search.status).toBe(200);
  expect(search.headers.get('cache-control')).toBe('private, no-store');
  expect(await search.json()).toMatchObject({ items: [{ memoId, pinned: false, tags: [] }], examined: 1, next: null });

  const originalCapturedAt = '2000-10-27T23:59:59.123Z';
  const path = new URL(url).pathname;
  const imported = await fixture.call('POST', path, { ...input, originalCapturedAt }, { other: true });
  expect(imported.status).toBe(200);
  const first = await fixture.call('GET', path + '?limit=1', undefined, { other: true });
  expect(first.value).toMatchObject({ items: [{ memoId, originalCapturedAt: null }], next: expect.any(String) });
  const next = await fixture.call('GET', path + '?limit=1&cursor=' + encodeURIComponent(first.value.next), undefined, {
    other: true,
  });
  expect(next.value).toMatchObject({ items: [{ ...imported.value, originalCapturedAt }], next: null });
});

test('one untitled line survives a lost acknowledgement and a tied capture time without a public anchor', async () => {
  const { call, command, pool } = fixture;
  const input = { body: fromPlainText('An unfinished idea') };
  expect((await call('POST', base, { body: fromPlainText('   ') })).status).toBe(400);
  expect((await call('POST', base, { ...input, visibility: 'public' })).status).toBe(400);
  expect((await call('POST', base, { body: fromPlainText('A block', 'blocks') })).status).toBe(400);

  const key = crypto.randomUUID();
  const check = () => call('POST', base + '?receiptOnly=true', input, { key });
  expect((await check()).status).toBe(404);
  expect((await get(base)).items).toEqual([]);
  const [first, retry] = await Promise.all([call('POST', base, input, { key }), call('POST', base, input, { key })]);
  expect(first.status, JSON.stringify(first.value)).toBe(200);
  expect(retry).toEqual(first);
  expect(await check()).toEqual(first);
  expect((await call('POST', base + '?receiptOnly=true', { body: fromPlainText('New edit') }, { key })).status).toBe(
    422,
  );
  const created = first.value;
  expect(Object.keys(created).sort()).toEqual(['memoId', 'revisionId', 'versionId']);
  expect((await call('POST', base, { body: fromPlainText('Different') }, { key })).status).toBe(422);
  const path = `${base}/${created.memoId}`;
  expect(await get(path)).toMatchObject({ ...created, ...input, originalCapturedAt: null, subjectIds: [] });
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
  const both = await command(
    path,
    { expectedVersionId: first.versionId, link: { add: b }, tags: ['Close reading'] },
    200,
    'PUT',
  );
  const lookup = await command(`${base}:search`, { tag: 'close reading', q: 'endings' }, 200);
  expect(lookup.items[0]).toMatchObject({ ...both, tags: ['Close reading'] });
  expect(lookup.items[0]).not.toHaveProperty('subjectIds');
  // Two slots on the source can supply different continuations. Only the first also links the peer.
  const peer = await command(base, { body: fromPlainText('Check the illustration') }, 200);
  await command(`${base}/${peer.memoId}`, { expectedVersionId: peer.versionId, link: { add: a } }, 200, 'PUT');
  const { subjectSearch } = await get(path);
  const select = (slot: number) => ({
    memoId: both.memoId,
    versionId: both.versionId,
    slot,
    proof: subjectSearch[slot].proof,
  });
  const search = `${base}:search`;
  const pageInput = { topic: select(0), limit: 1 };
  const start = await command(search, pageInput, 200);
  expect(typeof start.next).toBe('string');
  const nextInput = { ...pageInput, cursor: start.next };
  const last = await command(search, nextInput, 200);
  expect([start.items[0].memoId, last.items[0].memoId].sort()).toEqual([both.memoId, peer.memoId].sort());
  expect((await call('POST', search, { ...nextInput, topic: select(1) })).status).toBe(400);
  expect((await call('POST', search, { topic: { ...select(0), slot: 1 } })).status).toBe(404);
  const visibility = (state: string) =>
    pool.query(
      'UPDATE semantic.subject SET visibility=$3,security_revision=security_revision+1 WHERE route=$1 AND subject_id=$2',
      [routeOf(a), a, state],
    );
  await visibility('hidden');
  const denied = await call('POST', search, nextInput);
  expect(denied.status).toBe(404);
  expect(denied.value).not.toHaveProperty('examined');
  expect(denied.value).not.toHaveProperty('items');
  expect((await command(search, { topic: select(1) }, 200)).items).toMatchObject([{ memoId: both.memoId }]);
  expect(await call('PUT', path, link, { key })).toEqual(linked);
  const exact = `${path}?revisionId=${first.revisionId}`;
  expect(await get(exact)).toMatchObject({ ...input, subjectIds: [null] });
  expect(await get(path)).toMatchObject({ ...both, subjectIds: [null, b] });
  const pinned = await command(path, { expectedVersionId: both.versionId, pinned: true }, 200, 'PUT');
  expect(pinned.revisionId).toBe(both.revisionId);
  expect((await call('POST', search, { topic: select(1) })).status).toBe(404);
  const edited = await command(
    path,
    { expectedVersionId: pinned.versionId, body: fromPlainText('Reconsider chapter one') },
    200,
    'PUT',
  );
  expect(await get(path)).toMatchObject({ ...edited, subjectIds: [null, b], createdAt: before.createdAt });
  const removed = await command(path, { expectedVersionId: edited.versionId, link: { remove: 0 } }, 200, 'PUT');
  expect((await call('PUT', path, { expectedVersionId: removed.versionId, link: { add: a } })).status).toBe(404);
  await visibility('visible');
  const historical = await get(exact);
  expect(historical.subjectIds).toEqual([a]);
  expect(historical).not.toHaveProperty('subjectSearch');
  expect((await call('POST', search, nextInput)).status).toBe(404);
  expect(await get(path)).toMatchObject({ subjectIds: [b], pinned: true, tags: ['Close reading'] });
  expect((await command(`${base}:search`, { q: 'endings', tag: 'close reading' }, 200)).items).toEqual([]);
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
  await fixture.pool.query(
    "UPDATE core.trash_item SET restore_until=now()-interval '1 second' WHERE kind='knowledge_memo' AND resource_id=$1",
    [created.memoId],
  );
  expect((await get(`${base}?state=trashed`)).items).not.toContainEqual(
    expect.objectContaining({ memoId: created.memoId }),
  );
  expect((await call('POST', `${path}:trash`, latest, { key })).status).toBe(404);
  expect((await call('POST', `${path}:restore`, { expectedVersionId: again.value.versionId })).status).toBe(404);
});

test('personal labels, pins and literal text are current through retries, trash and restore', async () => {
  const { call, command } = fixture;
  const input = {
    body: fromPlainText('a'.repeat(240) + '  10%_OFF\nOvernight'),
    tags: ['  Travel   plans ', '旅行'],
    pinned: true,
  };
  const original = await command(base, input, 200);
  const path = `${base}/${original.memoId}`;
  const find = (filters: unknown) => command(`${base}:search`, filters, 200);
  const filters = { q: '10%_off overnight', tag: 'ＴＲＡＶＥＬ plans', pinned: true };
  const first = await find(filters);
  expect(first.items).toHaveLength(1);
  expect(first.items[0]).toMatchObject({
    ...original,
    tags: ['Travel plans', '旅行'],
    pinned: true,
    excerpt: 'a'.repeat(160),
  });
  expect(first.items[0]).not.toHaveProperty('body');
  expect((await find({ pinned: true })).items).toContainEqual(expect.objectContaining(original));
  expect((await find({ ...filters, tag: 'travel' })).items).toEqual([]);
  expect((await find({ ...filters, pinned: false })).items).toEqual([]);
  expect((await call('POST', `${base}:search`, filters, { other: true })).status).toBe(404);
  expect((await call('POST', `${base}:search`, filters, { anonymous: true })).status).toBe(401);

  const expectedVersionId = original.versionId;
  for (const tags of [['one', ' ＯＮＥ '], ['  '], ['x'.repeat(49)], Array.from({ length: 13 }, (_, i) => String(i))])
    expect((await call('PUT', path, { expectedVersionId, tags })).status).toBe(400);
  const key = crypto.randomUUID();
  const edit = { expectedVersionId, pinned: false, tags: ['Later'] };
  const revised = await call('PUT', path, edit, { key });
  expect(revised.status).toBe(200);
  expect(revised.value.revisionId).toBe(original.revisionId);
  expect(revised.value.versionId).not.toBe(expectedVersionId);
  expect(await call('PUT', path, edit, { key })).toEqual(revised);
  expect((await call('PUT', path, { ...edit, tags: [] }, { key })).status).toBe(422);
  expect((await call('PUT', path, { expectedVersionId, body: fromPlainText('Outdated') })).status).toBe(412);
  expect((await get(`${path}/history`)).items).toHaveLength(1);
  expect((await find({ tag: filters.tag })).examined).toBe(0);
  const replacement = { tag: 'later', pinned: false };
  expect((await find(replacement)).items[0]).toMatchObject({ ...revised.value, savedAt: first.items[0].savedAt });

  const trash = await command(`${path}:trash`, { expectedVersionId: revised.value.versionId }, 200);
  expect(await find(replacement)).toEqual({ items: [], next: null, examined: 0 });
  expect((await get(`${base}?state=trashed`)).items).toContainEqual(
    expect.objectContaining({ ...trash, tags: ['Later'] }),
  );
  const restored = await command(`${path}:restore`, { expectedVersionId: trash.versionId }, 200);
  expect((await find(replacement)).items[0]).toMatchObject({ ...restored, tags: ['Later'] });
  await command(path, { expectedVersionId: restored.versionId, tags: [] }, 200, 'PUT');
  expect((await find(replacement)).examined).toBe(0);
});

test('a reviewed date places a new copy on the old timeline while its revision and trash clocks stay current', async () => {
  const { call, command } = fixture;
  const originalCapturedAt = '2000-10-27T23:59:59.123Z';
  const input = { body: fromPlainText('Last October'), originalCapturedAt, pinned: true, tags: ['Autumn'] };
  for (const invalid of [null, '2001-02-29T00:00:00.000Z', '2000-10-27', '9999-01-01T00:00:00.000Z'])
    expect((await call('POST', base, { ...input, originalCapturedAt: invalid })).status).toBe(400);
  const key = crypto.randomUUID();
  const created = await call('POST', base, input, { key });
  expect(created.status).toBe(200);
  expect(await call('POST', base, input, { key })).toEqual(created);
  const changed = { ...input, originalCapturedAt: '2000-10-28T00:00:00.000Z' };
  expect((await call('POST', base, changed, { key })).status).toBe(422);

  const path = `${base}/${created.value.memoId}`;
  const detail = await get(path);
  expect(detail).toMatchObject({ ...created.value, originalCapturedAt, savedAt: detail.createdAt });
  expect(Date.parse(detail.createdAt)).toBeGreaterThan(Date.parse(originalCapturedAt));
  expect((await get(`${path}/history`)).items[0].savedAt).toBe(detail.createdAt);
  const basis = { expectedVersionId: detail.versionId };
  expect((await call('PUT', path, { ...basis, ...changed })).status).toBe(400);

  const twin = await command(base, input, 200);
  const ids = [twin.memoId, detail.memoId].sort();
  const range = { from: originalCapturedAt, until: changed.originalCapturedAt, pinned: true };
  const find = (filters: unknown) => command(`${base}:search`, filters, 200);
  expect((await find(range)).items.map((row: { memoId: string }) => row.memoId)).toEqual([...ids].reverse());
  const tagged = { ...range, tag: 'Autumn', limit: 1, order: 'oldest' };
  const first = await find(tagged);
  expect(first).toMatchObject({ items: [{ memoId: ids[0], originalCapturedAt }], next: expect.any(String) });
  expect(await find({ ...tagged, cursor: first.next })).toMatchObject({
    items: [{ memoId: ids[1], originalCapturedAt }],
    next: null,
  });
  const trashed = await command(`${path}:trash`, basis, 200);
  const row = (await get(`${base}?state=trashed`)).items.find(
    (item: { memoId: string }) => item.memoId === detail.memoId,
  );
  expect(row).toMatchObject({ ...trashed, originalCapturedAt, createdAt: detail.createdAt });
  expect(Date.parse(row.restoreUntil) - Date.parse(row.deletedAt)).toBe(30 * 86400000);
  const restored = await command(`${path}:restore`, { expectedVersionId: trashed.versionId }, 200);
  expect((await find({ ...range, tag: 'Autumn' })).items).toContainEqual(
    expect.objectContaining({ ...restored, originalCapturedAt }),
  );
});

test('a sparse search continues past a full window, preserves time ties and binds every filter', async () => {
  const { call, command, pool } = fixture;
  const route = routeOf(owner)!;
  const search = `${base}:search`;
  const from = '2001-01-01T00:00:00.000Z';
  const until = '2001-01-03T00:00:00.000Z';
  const target = await command(base, { body: fromPlainText('Older train ticket'), originalCapturedAt: from }, 200);
  const template = await command(base, { body: fromPlainText('Other receipts') }, 200);
  // Keep the real owner and a real immutable source. Only the tied intervening population is synthetic.
  const ids = () => Array.from({ length: 128 }, () => newId(route));
  const tied = ids().sort();
  await pool.query(
    `WITH added AS (
       INSERT INTO content.knowledge_memo(route,memo_id,owner_account_id,version_id,head_revision_id,created_at,folded_text,task_total,task_open)
       SELECT m.route,s.id,m.owner_account_id,s.version,s.revision,'2001-01-02T00:00:00.123456Z',m.folded_text,m.task_total,m.task_open
       FROM content.knowledge_memo m CROSS JOIN unnest($3::uuid[],$4::uuid[],$5::uuid[]) s(id,version,revision)
       WHERE m.route=$1 AND m.memo_id=$2 RETURNING route,memo_id,head_revision_id,created_at
     )
     INSERT INTO content.knowledge_memo_revision(route,memo_id,revision_id,created_at,canonical_bytes,body_sha256,excerpt)
     SELECT a.route,a.memo_id,a.head_revision_id,a.created_at,r.canonical_bytes,r.body_sha256,r.excerpt
     FROM added a JOIN content.knowledge_memo_revision r ON r.route=a.route AND r.memo_id=$2 AND r.revision_id=$6`,
    [route, template.memoId, tied, ids(), ids(), template.revisionId],
  );
  const filters = { q: 'train', from, until, limit: 1 };
  const first = await command(search, filters, 200);
  expect(first).toEqual({ items: [], examined: 128, next: expect.any(String) });
  const cursor = first.next;
  for (const changed of [
    { order: 'oldest' },
    { from: '2000-01-01T00:00:00.000Z' },
    { pinned: false },
    { tag: 'A' },
    { q: 'bus' },
    { limit: 2 },
  ])
    expect((await call('POST', search, { ...filters, ...changed, cursor })).status).toBe(400);
  expect((await call('GET', `${base}?limit=1&cursor=${encodeURIComponent(cursor)}`)).status).toBe(400);
  const last = await command(search, { ...filters, cursor }, 200);
  expect(last).toMatchObject({ items: [target], examined: 1, next: null });
  const oldest = { from, until, order: 'oldest', limit: 2 };
  const start = await command(search, oldest, 200);
  expect(start.items.map((row: { memoId: string }) => row.memoId)).toEqual([target.memoId, tied[0]]);
  const more = await command(search, { ...oldest, cursor: start.next }, 200);
  expect(more.items.map((row: { memoId: string }) => row.memoId)).toEqual(tied.slice(1, 3));
  const filled = { ...oldest, q: 'receipts', limit: 1 };
  const full = await command(search, filled, 200);
  expect(full).toMatchObject({ examined: 2, items: [{ memoId: tied[0] }] });
  expect((await command(search, { ...filled, cursor: full.next }, 200)).items[0].memoId).toBe(tied[1]);
  const endOfDay = await command(search, { from, until: '2001-01-02T00:00:00.000Z' }, 200);
  expect(endOfDay).toMatchObject({ items: [target], next: null });
  expect((await call('POST', search, { from, until: from })).status).toBe(400);
  expect((await call('POST', search, { from: '2001-02-29T00:00:00.000Z' })).status).toBe(400);
});

test('large private text resumes at the byte boundary and rechecks a later trash before disclosing the next match', async () => {
  const { command } = fixture;
  const search = `${base}:search`;
  const input = { body: fromPlainText('x'.repeat(1_500_000) + ' End of manuscript'), tags: ['Volumes'], pinned: true };
  for (let i = 0; i < 3; i++) await command(base, input, 200);
  const filters = { tag: 'Volumes', q: 'end of manuscript' };
  const first = await command(search, filters, 200);
  expect(first.examined).toBe(2);
  expect(first.items).toHaveLength(2);
  expect(typeof first.next).toBe('string');
  const continuation = { ...filters, cursor: first.next };
  const end = await command(search, continuation, 200);
  expect(end).toMatchObject({ examined: 1, next: null });
  const last = end.items[0];
  expect(new Set([...first.items, last].map((row) => row.memoId)).size).toBe(3);
  await command(`${base}/${last.memoId}:trash`, { expectedVersionId: last.versionId }, 200);
  expect(await command(search, continuation, 200)).toEqual({ items: [], examined: 0, next: null });
});

test('a named correction can be removed without changing its target, but lost access never reports removal', async () => {
  const { call, command } = fixture;
  const source = await command(base, { body: fromPlainText('Correction') }, 200);
  const target = await command(base, { body: fromPlainText('Earlier claim') }, 200);
  const reference = { sourceMemoId: source.memoId, targetMemoId: target.memoId };
  const search = `${base}:search`;
  const read = () => command(search, { reference }, 200);
  const sourcePath = `${base}/${source.memoId}`;
  const linked = await command(
    sourcePath,
    {
      expectedVersionId: source.versionId,
      relation: { add: target.memoId, expectedTargetVersionId: target.versionId },
    },
    200,
    'PUT',
  );
  const point = await read();
  expect(point).toEqual({
    items: [],
    next: null,
    examined: 1,
    reference: {
      ...reference,
      sourceVersionId: linked.versionId,
      targetVersionId: target.versionId,
      relationId: expect.any(String),
    },
  });
  expect((await call('POST', search, { reference, limit: 1 })).status).toBe(400);
  expect((await call('POST', search, { reference }, { other: true })).status).toBe(404);
  const unlinked = await command(
    sourcePath,
    { expectedVersionId: linked.versionId, relation: { remove: point.reference.relationId } },
    200,
    'PUT',
  );
  expect((await read()).reference).toEqual({
    ...reference,
    sourceVersionId: unlinked.versionId,
    targetVersionId: target.versionId,
    relationId: null,
  });
  await command(`${base}/${target.memoId}:trash`, { expectedVersionId: target.versionId }, 200);
  expect((await call('POST', search, { reference })).status).toBe(404);
});

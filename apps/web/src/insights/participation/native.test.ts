import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import * as v from 'valibot';
import { compareDiscussions, participationInput, type Selection } from './contract';
import { readParticipation } from './native';

const id = (n: number) => '019344aa-bbbb-7ccc-8ddd-' + String(n).padStart(12, '0');
const realmId = id(100);
const boardId = id(101);
const selection: Selection = { realmId, cursor: null, locale: 'en' };
const now = new Date('2026-12-12T17:53:06Z');
const publishedAt = '2026-12-11T23:59:59.999999Z';
const settings = {
  realmId,
  address: 'readers',
  title: 'Night Train',
  head: id(103),
  state: 'active',
  ownershipState: 'owned',
  governanceReadOnly: false,
  canManage: true,
  summary: 'Private setup data',
};
function opening(n: number, at: string | undefined = publishedAt) {
  return {
    id: id(n),
    placeId: realmId,
    boardId,
    authorId: id(104),
    kind: 'discussion',
    title: 'Reading group ' + n,
    visibility: 'published',
    availability: 'available',
    createdAt: '2026-10-01T00:00:00Z',
    publishedAt: at,
    firstPost: {
      id: id(n + 200),
      threadId: id(n),
      parentId: null,
      boardId,
      visibility: 'published',
      availability: 'available',
      body: 'Opening text',
    },
  };
}
const page = { placeId: realmId, pinnedThreads: [opening(1)], threads: [opening(1), opening(2)], next: null };
const bad = (status: number, code = 'not_found') => Response.json({ code }, { status });
function kernel(body: unknown, manager = () => Response.json({ snapshot: settings })) {
  const reads: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer manager' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const { pathname } = new URL(request.url);
      reads.push(request);
      if (pathname === '/v1/realms/' + realmId + '/settings') return manager();
      if (pathname === '/v1/publication-places/' + realmId + '/threads')
        return body instanceof Response ? body : Response.json(body);
      throw new Error('Unexpected read ' + pathname);
    }) as typeof fetch,
  });
  return {
    reads,
    read: (input = selection, signal = new AbortController().signal) => readParticipation(client, input, signal, now),
  };
}

test('a manager without report access sees distinct readable openings by first publication, never drafts or replies', async () => {
  const gone = opening(5);
  const api = kernel({
    ...page,
    threads: [
      opening(1),
      opening(2, '2026-12-05T00:00:00Z'),
      { ...opening(3, '2026-11-28T00:00:00Z'), visibility: 'protected' },
      { ...opening(4), visibility: 'draft' },
      { ...gone, firstPost: { ...gone.firstPost, availability: 'withheld' } },
      { ...opening(6), availability: 'erased' },
      opening(7, '2026-12-12T00:00:00Z'),
      opening(8, '2026-10-17T00:00:00Z'),
      opening(9, '2026-10-16T23:59:59Z'),
      opening(10, '2026-12-10T00:00:00Z'),
    ],
  });
  const result = await api.read();
  if (result.kind !== 'ready') throw new Error(result.kind);
  expect(result.discussions.map((item) => item.id)).toEqual([1, 2, 3, 8, 10].map(id));
  expect(result.discussions[0]).toEqual({ id: id(1), title: 'Reading group 1', publishedAt, pinned: true });
  const week = compareDiscussions(result, '7');
  expect(week.current.count).toEqual({ value: 3, partial: false });
  expect(week.current.rows.map((row) => row.id)).toEqual([id(1), id(2), id(10)]);
  expect(week.previous.rows.map((row) => row.id)).toEqual([id(3)]);
  const month = compareDiscussions(result, '28');
  expect(month.current.count.value).toBe(4);
  expect(month.previous.rows.map((row) => row.id)).toEqual([id(8)]);
  for (const value of [id(104), id(201), 'Opening text', 'Private setup data', 'Reading group 4', 'Reading group 5'])
    expect(JSON.stringify(result)).not.toContain(value);
  expect(api.reads.map((read) => new URL(read.url).pathname)).toEqual([
    '/v1/realms/' + realmId + '/settings',
    '/v1/publication-places/' + realmId + '/threads',
    '/v1/realms/' + realmId + '/settings',
  ]);
  for (const read of api.reads) {
    expect(read.headers.get('authorization')).toBe('Bearer manager');
    expect(read.cache).toBe('no-store');
  }
  expect(Object.fromEntries(new URL(api.reads[1]!.url).searchParams)).toEqual({
    kind: 'discussion',
    includePublicReplies: '1',
    limit: '20',
    sort: 'newest',
  });
});

test('coverage flags distinguish an empty Realm, unavailable dates, sparse continuation and a last page', async () => {
  const empty = { ...page, threads: [], pinnedThreads: [] };
  const undated = { ...opening(3), createdAt: publishedAt, publishedAt: undefined };
  for (const [body, cursor, missingDates, partial] of [
    [empty, null, false, false],
    [{ ...empty, threads: [undated] }, null, true, true],
    [{ ...empty, next: 'older' }, null, false, true],
    [empty, 'older/+page=2', false, true],
  ] as const) {
    const api = kernel(body);
    const result = await api.read({ ...selection, cursor });
    if (result.kind !== 'ready') throw new Error(result.kind);
    expect(result.missingDates).toBe(missingDates);
    expect(result.next).toBe(body.next);
    for (const summary of Object.values(compareDiscussions(result, '7')))
      expect(summary.count).toEqual({ value: 0, partial });
    expect(api.reads).toHaveLength(3);
    expect(new URL(api.reads[1]!.url).searchParams.get('cursor')).toBe(cursor);
  }
});

test('a full page with five pins stays bounded regardless of the continuation', async () => {
  const api = kernel({
    ...page,
    pinnedThreads: Array.from({ length: 5 }, (_, i) => opening(i)),
    threads: Array.from({ length: 20 }, (_, i) => opening(i + 5)),
    next: 'more',
  });
  const result = await api.read();
  if (result.kind !== 'ready') throw new Error(result.kind);
  expect(compareDiscussions(result, '7').current.count).toEqual({ value: 25, partial: true });
  expect(api.reads).toHaveLength(3);
});

test('only the exact current manager can read, even when the public board itself is readable', async () => {
  for (const snapshot of [
    { ...settings, canManage: false },
    { ...settings, governanceReadOnly: true },
    { ...settings, ownershipState: 'orphaned' },
    { ...settings, state: 'removed' },
  ]) {
    const api = kernel(page, () => Response.json({ snapshot }));
    expect(await api.read()).toEqual({ kind: 'denied' });
    expect(api.reads).toHaveLength(1);
  }
  for (const status of [401, 403, 404]) {
    let checked = false;
    const api = kernel(page, () => {
      if (checked) return bad(status);
      checked = true;
      return Response.json({ snapshot: settings });
    });
    expect(await api.read()).toEqual({ kind: 'denied' });
    expect(api.reads).toHaveLength(3);
    expect(await kernel(bad(status)).read()).toEqual({ kind: 'denied' });
  }
  let version = 1;
  const changed = kernel(page, () => Response.json({ snapshot: { ...settings, head: id(version++) } }));
  expect(await changed.read()).toEqual({ kind: 'unavailable' });
  expect(await kernel(page, () => Response.json({ snapshot: { ...settings, realmId: id(8) } })).read()).toEqual({
    kind: 'unavailable',
  });
  expect(await kernel(bad(403, 'platform_closed')).read()).toEqual({ kind: 'closed' });
});

test('a malformed or mixed window never becomes a count, even for a repeated pin', async () => {
  for (const body of [
    { ...page, placeId: PAGE_GLOBAL_CONTEXT },
    { ...page, threads: [{ ...opening(1), placeId: id(8) }] },
    { ...page, threads: [{ ...opening(1), kind: 'review' }] },
    { ...page, threads: [{ ...opening(1), title: 'Conflicting pin' }] },
    { ...page, threads: [{ ...opening(2), firstPost: opening(3).firstPost }] },
    { ...page, threads: [{ ...opening(2), firstPost: { ...opening(2).firstPost, boardId: id(9) } }] },
    { ...page, threads: [{ ...opening(2), firstPost: { ...opening(2).firstPost, parentId: id(7) } }] },
    { ...page, threads: [opening(2, 'yesterday')] },
    { ...page, threads: Array.from({ length: 21 }, (_, n) => opening(n)) },
    { ...page, pinnedThreads: Array.from({ length: 6 }, (_, n) => opening(n)) },
    { ...page, next: '' },
  ]) {
    expect(await kernel(body).read()).toEqual({ kind: 'unavailable' });
  }
});

test('request, cursor and cancellation are closed to substitution and fallback', async () => {
  const api = kernel(page);
  for (const realmId of ['invalid', PAGE_GLOBAL_CONTEXT]) {
    expect(v.is(participationInput, { ...selection, realmId })).toBe(false);
    expect(await api.read({ ...selection, realmId })).toEqual({ kind: 'denied' });
  }
  expect(v.is(participationInput, { ...selection, subject: id(1) })).toBe(false);
  expect(v.is(participationInput, { ...selection, cursor: 'a\n' })).toBe(false);
  await expect(api.read(selection, AbortSignal.abort())).rejects.toThrow();
  expect(api.reads).toHaveLength(0);
  const input = { ...selection, cursor: 'expired' };
  const expired = kernel(bad(400, 'invalid_cursor'));
  expect(await expired.read(input)).toEqual({ kind: 'expired' });
  expect(expired.reads).toHaveLength(2);
  expect(await api.read(input)).toEqual({ kind: 'unavailable' });
  expect(await kernel({ ...page, pinnedThreads: [], next: input.cursor }).read(input)).toEqual({ kind: 'unavailable' });
});

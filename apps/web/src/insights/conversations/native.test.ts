import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import type { Activity, Selection } from './contract';
import { readCreatorConversations } from './native';

const id = (n: number) => '019344aa-bbbb-7ccc-8ddd-' + String(n).padStart(12, '0');
const author = id(100);
const selection: Selection = { locale: 'en', kind: 'discussion', order: 'newest', cursor: null };
const now = new Date('2026-12-12T05:32:00Z');
const createdAt = '2026-11-03T08:21:15Z';
const lastActivityAt = '2026-12-10T02:12:33.123456Z';
const activity: Activity = {
  state: 'current',
  cohort: 'public',
  count: { kind: 'exact', value: 0 },
  lastActivityAt: null,
};
function opening(n: number) {
  const fields = {
    authorId: author,
    boardId: id(200),
    visibility: 'published',
    availability: 'available',
    createdAt,
    licence: 'CC-BY-4.0',
    securityRevision: '2',
    subjectIds: [id(201)],
  };
  return {
    ...fields,
    id: id(n),
    kind: 'discussion',
    title: 'Reading notes ' + n,
    firstPost: {
      ...fields,
      id: id(n + 300),
      threadId: id(n),
      revisionId: id(n + 400),
      parentId: null,
      body: fromPlainText('Private draft notes', 'blocks'),
    },
  };
}

function kernel(body: unknown, onRequest?: () => void) {
  const reads: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer writer' },
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        reads.push(new Request(input, init));
        onRequest?.();
        return body instanceof Response ? body : Response.json(body);
      },
      { preconnect() {} },
    ),
  });
  return {
    reads,
    read: (input = selection, signal = new AbortController().signal, account = author) =>
      readCreatorConversations(client, account, input, signal, now),
  };
}

test('one authenticated author window preserves native order, public counts and only the supplied activity clock', async () => {
  const lower: Activity = { ...activity, count: { kind: 'lower-bound', value: 10_000 }, lastActivityAt };
  const first = opening(8);
  const second = opening(2);
  const api = kernel({
    threads: [
      { ...first, conversationActivity: { ...lower, source: 'private' }, viewerReaction: 'like' },
      { ...second, title: null, conversationActivity: activity },
      { ...opening(4), replyCount: 42, lastActivityAt },
      { ...opening(6), conversationActivity: { state: 'withheld', count: lower.count, lastActivityAt } },
    ],
    next: 'older/+?=',
    privateTotal: 87,
  });
  const input = { ...selection, authorId: id(99), personal: 'secret' };
  expect(await api.read(input)).toEqual({
    kind: 'ready',
    selection,
    observedAt: now.toISOString(),
    next: 'older/+?=',
    items: [
      { id: first.id, title: first.title, activity: lower },
      { id: second.id, title: null, activity },
      { id: id(4), title: opening(4).title, activity: { state: 'withheld' } },
      { id: id(6), title: opening(6).title, activity: { state: 'withheld' } },
    ],
  });
  expect(api.reads).toHaveLength(1);
  const request = api.reads[0]!;
  const url = new URL(request.url);
  expect(request.method).toBe('GET');
  expect(request.headers.get('authorization')).toBe('Bearer writer');
  expect(request.cache).toBe('no-store');
  expect(request.redirect).toBe('manual');
  expect(url.pathname).toBe('/v1/accounts/' + author + '/threads');
  expect(Object.fromEntries(url.searchParams)).toEqual({ kind: 'discussion', order: 'newest', limit: '20' });
});

test('only the disclosed thread publication dates an opening, independently of public activity', async () => {
  const publishedAt = '2026-11-12T11:45:18.654321Z';
  const dated = opening(7);
  const undated = opening(9);
  const replies: Activity = { ...activity, count: { kind: 'exact', value: 2 }, lastActivityAt };
  const api = kernel({
    threads: [
      { ...dated, publishedAt, conversationActivity: { state: 'withheld' } },
      { ...undated, firstPost: { ...undated.firstPost, publishedAt }, conversationActivity: replies },
    ],
    next: null,
  });
  const result = await api.read();
  expect(result).toEqual({
    kind: 'ready',
    selection,
    observedAt: now.toISOString(),
    items: [
      { id: dated.id, title: dated.title, publishedAt, activity: { state: 'withheld' } },
      { id: undated.id, title: undated.title, activity: replies },
    ],
    next: null,
  });
  if (result.kind === 'ready') expect(result.items[1]).not.toHaveProperty('publishedAt');
  expect(api.reads).toHaveLength(1);
});

test('a protected review retains its publication and public observation even on the twentieth row', async () => {
  const publishedAt = '2026-11-04T19:58:12Z';
  const threads = Array.from({ length: 20 }, (_, n) => {
    const row = opening(n);
    return {
      ...row,
      kind: 'review',
      visibility: 'protected',
      publishedAt,
      firstPost: { ...row.firstPost, visibility: 'protected' },
      conversationActivity: activity,
      reviewContext: { citation: { state: 'withheld' } },
    };
  });
  const api = kernel({ threads, next: null });
  const input = { locale: 'ja', kind: 'review', order: 'oldest', cursor: 'older/+?=' } satisfies Selection;
  expect(await api.read(input)).toEqual({
    kind: 'ready',
    selection: input,
    observedAt: now.toISOString(),
    items: threads.map(({ id, title }) => ({ id, title, publishedAt, activity })),
    next: null,
  });
  expect(api.reads).toHaveLength(1);
  expect(Object.fromEntries(new URL(api.reads[0]!.url).searchParams)).toEqual({
    kind: 'review',
    limit: '20',
    order: input.order,
    cursor: input.cursor,
  });
});

test('sparse pages neither refill nor expose draft, withheld, erased or taken-down openings', async () => {
  const row = opening(3);
  const gone = opening(4);
  const threads = [
    { ...opening(1), availability: 'erased' },
    { ...opening(2), visibility: 'draft', publishedAt: 'not disclosed' },
    { ...row, firstPost: { ...row.firstPost, availability: 'withheld', body: null, removed: true } },
    { ...gone, firstPost: { id: gone.firstPost.id, threadId: gone.id, parentId: null, availability: 'erased' } },
    { ...opening(5), visibility: 'taken_down' },
    { ...opening(6), firstPost: { ...opening(6).firstPost, visibility: 'draft' } },
    { ...opening(7), firstPost: { ...opening(7).firstPost, visibility: 'taken_down' } },
  ];
  for (const next of [null, 'x'.repeat(4096)]) {
    const api = kernel({ threads, next });
    expect(await api.read()).toEqual({ kind: 'ready', selection, observedAt: now.toISOString(), items: [], next });
    expect(api.reads).toHaveLength(1);
  }
});

test('a mixed, oversized or malformed page cannot disclose even a valid prefix', async () => {
  const row = opening(1);
  const post = row.firstPost;
  const other = opening(2);
  for (const invalid of [
    other,
    { ...row, id: 'not-an-id' },
    { ...row, authorId: id(99) },
    { ...row, kind: 'review' },
    { ...row, visibility: 'unknown' },
    { ...row, removed: true },
    { ...row, title: 'x'.repeat(1025) },
    ...[null, 0, '', 'yesterday', '2026-11-04', '2026-02-29T16:30:00Z'].map((publishedAt) => ({
      ...row,
      publishedAt,
    })),
    { ...row, firstPost: null },
    ...[
      { id: other.firstPost.id },
      { authorId: id(99) },
      { threadId: other.id },
      { boardId: id(202) },
      { parentId: id(303) },
      { revisionId: '' },
      { availability: 'unavailable' },
      { removed: true },
      { body: null },
      { body: undefined },
    ].map((change) => ({ ...row, firstPost: { ...post, ...change } })),
    ...[
      { ...activity, cohort: 'personal' },
      { ...activity, cohort: undefined },
      { ...activity, lastActivityAt: 'yesterday' },
      { ...activity, count: { kind: 'estimate', value: 3 } },
      ...[-1, 0.5, 10_001, '5'].map((value) => ({ ...activity, count: { kind: 'exact', value } })),
    ].map((conversationActivity) => ({ ...row, conversationActivity })),
  ]) {
    expect(await kernel({ threads: [other, invalid], next: null }).read()).toEqual({ kind: 'unavailable' });
  }
  for (const threads of [null, {}, Array.from({ length: 21 }, (_, n) => opening(n))])
    expect(await kernel({ threads, next: null }).read()).toEqual({ kind: 'unavailable' });
  expect(await kernel({ threads: [row] }).read()).toEqual({ kind: 'unavailable' });
  expect(await kernel({ threads: [row], next: null, actionSelection: { proof: 'anonymous' } }).read()).toEqual({
    kind: 'denied',
  });
});

test('bad input, repeated continuations, native refusals and cancellation never fall back to another read', async () => {
  const api = kernel({ threads: [], next: null });
  expect(await api.read(selection, new AbortController().signal, 'invalid')).toEqual({ kind: 'denied' });
  for (const cursor of ['', ' ', 'a\n', 'a\u007f', 'a\u0085', 'x'.repeat(4097)]) {
    expect(await api.read({ ...selection, cursor })).toEqual({ kind: 'expired' });
    expect(await kernel({ threads: [], next: cursor }).read()).toEqual({ kind: 'unavailable' });
  }
  await expect(api.read(selection, AbortSignal.abort())).rejects.toThrow();
  expect(api.reads).toHaveLength(0);
  const controller = new AbortController();
  const aborted = kernel({ threads: [], next: null }, () => controller.abort());
  await expect(aborted.read(selection, controller.signal)).rejects.toThrow();
  expect(aborted.reads).toHaveLength(1);
  const continuing = { ...selection, cursor: 'older' };
  expect(await kernel({ threads: [], next: 'older' }).read(continuing)).toEqual({ kind: 'unavailable' });
  const error = (status: number, code: string) => kernel(Response.json({ code }, { status }));
  for (const status of [401, 403, 404]) expect(await error(status, 'not_found').read()).toEqual({ kind: 'denied' });
  expect(await error(403, 'platform_closed').read()).toEqual({ kind: 'closed' });
  for (const code of ['invalid_cursor', 'invalid_request']) {
    expect(await error(400, code).read(continuing)).toEqual({ kind: 'expired' });
    expect(await error(400, code).read()).toEqual({ kind: 'unavailable' });
  }
  expect(await error(503, 'dependency_unavailable').read(continuing)).toEqual({ kind: 'unavailable' });
});

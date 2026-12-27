import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { realmDiscussionSearch, realmDiscussionsHref } from '../src/community/realm-community/discussion-address';
import { readRealmDiscussions } from '../src/community/realm-community/discussion-reader';
import { managedAddress, managedHref, sharedManagedHref } from '../src/community/realm-community/managed-address';
import { admittedPublicationReturn } from '../src/threads/publication-return';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const realmId = id(50);
const boardId = id(60);
const signal = new AbortController().signal;

test('a managed search keeps every selection on a Thread return and shares only the first page', () => {
  const path = '/zh-Hans/realms/' + realmId;
  const selection = {
    query: '甲'.repeat(256),
    filters: Array.from({ length: 32 }, (_, n) => id(n + 100)).join(','),
    subjectId: id(1),
    emptyFieldId: id(2),
    match: 'any',
    descendants: 'yes',
    questionsOnly: 'yes',
    answerStatus: 'no-accepted-answer',
    sort: 'oldest',
  } as const;
  const visit = { ...selection, cursor: 'x'.repeat(4096) };
  const href = managedHref(path, visit);
  expect(admittedPublicationReturn(href)).toBe(href);
  expect(sharedManagedHref(path, visit)).toBe(managedHref(path, selection));
  const params = new URL(href, 'https://rezics.invalid').searchParams;
  expect(managedAddress(params)).toEqual(visit);
  for (const term of ['', '  ', '\u0085', '😀'.repeat(129)]) {
    params.set('query', term);
    expect(managedAddress(params)).toBeUndefined();
  }
  params.set('query', '  model   42%_fix  ');
  expect(managedAddress(params)).toEqual({ ...visit, query: 'model 42%_fix' });
  params.append('query', 'other');
  expect(managedAddress(params)).toBeUndefined();
});

const thread = (n: number) => ({
  id: id(n),
  placeId: realmId,
  boardId,
  kind: 'discussion',
  title: `Discussion ${n}`,
  createdAt: '2026-11-01T00:00:00Z',
  authorId: id(8),
  firstPost: { boardId, threadId: id(n), availability: 'available', body: fromPlainText(`Opening ${n}`) },
});
const page = {
  placeId: realmId,
  threads: [thread(1), thread(2), thread(3), thread(4)],
  pinnedThreads: [thread(1)],
  next: 'older/+page=2',
};
function fixture(body: unknown, status = 200, identity = realmId, contextId: string | null = id(90)) {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer current-reader' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      const { pathname } = new URL(request.url);
      if (pathname === '/v1/accounts') return Response.json({ accounts: [] });
      if (pathname === `/v1/realms/${realmId}`)
        return Response.json({ realm: { realmId: identity, contextId, title: 'Readers', state: 'active' } });
      if (pathname === `/v1/publication-places/${realmId}/threads`) return Response.json(body, { status });
      throw new Error(`Unexpected read ${pathname}`);
    }) as typeof fetch,
  });
  return { client, requests };
}

test('the fourth discussion follows the native pins, with one author batch and no Global or board read', async () => {
  const { client, requests } = fixture(page);
  const search = realmDiscussionSearch({ placeId: PAGE_GLOBAL_CONTEXT, kind: 'review' });
  const result = await readRealmDiscussions(client, realmId, search, signal);
  expect(result).toMatchObject({
    state: 'ready',
    realmId,
    realmTitle: 'Readers',
    hasCatalogue: true,
    pinnedThreads: [{ id: id(1) }],
    threads: [{ id: id(2) }, { id: id(3) }, { id: id(4), excerpt: 'Opening 4' }],
    next: page.next,
  });
  expect(Object.keys(result).sort()).toEqual([
    'authors',
    'hasCatalogue',
    'next',
    'now',
    'pinnedThreads',
    'realmId',
    'realmTitle',
    'state',
    'threads',
  ]);
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/realms/${realmId}`,
    `/v1/publication-places/${realmId}/threads`,
    '/v1/accounts',
  ]);
  expect(requests.every((request) => request.headers.get('authorization') === 'Bearer current-reader')).toBe(true);
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
    sort: 'newest',
    limit: '20',
    kind: 'discussion',
  });
});

test('a social-only discussion page has no Characters destination and keeps its threads', async () => {
  const { client, requests } = fixture(page, 200, realmId, null);
  expect(await readRealmDiscussions(client, realmId, { sort: 'new' }, signal)).toMatchObject({
    state: 'ready',
    hasCatalogue: false,
    pinnedThreads: [{ id: id(1) }],
    next: page.next,
  });
  expect(requests).toHaveLength(3);
});

test('a sparse Hot window continues in the same order and never probes later pages', async () => {
  const { client, requests } = fixture({ ...page, pinnedThreads: [], threads: [], next: 'continue' });
  const link = realmDiscussionsHref('zh-Hant', realmId, 'hot', page.next);
  const url = new URL(link, 'https://web.test');
  expect(url.pathname).toBe(`/zh-Hant/realms/${realmId}/discussions`);
  const selection = realmDiscussionSearch(Object.fromEntries(url.searchParams));
  expect(await readRealmDiscussions(client, realmId, selection, signal)).toMatchObject({
    state: 'ready',
    pinnedThreads: [],
    threads: [],
    next: 'continue',
  });
  expect(requests).toHaveLength(2);
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toEqual({
    sort: 'hot',
    cursor: page.next,
    kind: 'discussion',
    limit: '20',
  });
  expect(realmDiscussionsHref('en', realmId, selection.sort)).toBe(`/en/realms/${realmId}/discussions?sort=hot`);
});

test('invalid and expired cursors require an explicit restart, with no first-window fallback', async () => {
  const { client, requests } = fixture({ code: 'invalid_cursor' }, 400);
  for (const cursor of ['', null, ['duplicate', 'values'], 'x'.repeat(4097)]) {
    const search = realmDiscussionSearch({ sort: 'hot', cursor });
    expect(search).toEqual({ sort: 'hot', expired: true });
    expect(await readRealmDiscussions(client, realmId, search, signal)).toEqual({ state: 'expired' });
  }
  expect(requests).toHaveLength(0);
  expect(await readRealmDiscussions(client, realmId, { sort: 'hot', cursor: 'expired' }, signal)).toEqual({
    state: 'expired',
  });
  expect(requests).toHaveLength(2);
});

test('a different place, kind or opening rejects the entire result before author enrichment', async () => {
  for (const [body, owner] of [
    [{ ...page, placeId: PAGE_GLOBAL_CONTEXT }, realmId],
    [page, id(51)],
    [{ ...page, threads: [{ ...thread(1), placeId: id(51) }] }, realmId],
    [{ ...page, pinnedThreads: [{ ...thread(1), kind: 'review' }] }, realmId],
    [{ ...page, threads: [{ ...thread(1), firstPost: thread(2).firstPost }] }, realmId],
    [{ ...page, threads: Array.from({ length: 21 }, (_, n) => thread(n)) }, realmId],
    [{ ...page, next: '' }, realmId],
  ] as const) {
    const { client, requests } = fixture(body, 200, owner);
    expect(await readRealmDiscussions(client, realmId, { sort: 'new' }, signal)).toEqual({ state: 'unavailable' });
    expect(requests).toHaveLength(2);
  }
});

test('a missing or denied Realm cannot expand to a Global list or fall back to anonymous', async () => {
  for (const status of [401, 403, 404]) {
    const { client, requests } = fixture({ code: 'not_found' }, status);
    for (const place of [PAGE_GLOBAL_CONTEXT, 'not-a-realm'])
      expect(await readRealmDiscussions(client, place, { sort: 'new' }, signal)).toEqual({ state: 'denied' });
    expect(requests).toHaveLength(0);
    expect(await readRealmDiscussions(client, realmId, { sort: 'new' }, signal)).toEqual({ state: 'denied' });
    expect(requests).toHaveLength(2);
  }
  const { client } = fixture({ code: 'platform_closed' }, 403);
  expect(await readRealmDiscussions(client, realmId, { sort: 'hot' }, signal)).toEqual({ state: 'closed' });
});

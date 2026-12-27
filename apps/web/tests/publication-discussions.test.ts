import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { publicationReturnForPlace } from '../src/threads/publication-return';
import { threadLocation, threadSearch } from '../src/threads/thread-href';
import { discussionSearch, discussionWindowHref, readGlobalDiscussions } from '../src/threads/publication-discussions';
import { readThreadPublicationContext } from '../src/threads/thread-page';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const origin = 'https://kernel.test';
const row = (n: number) => ({
  id: id(n),
  authorId: id(8),
  placeId: PAGE_GLOBAL_CONTEXT,
  kind: 'discussion',
  title: `Discussion ${n}`,
  activity: { replyStatus: 'no-replies' },
  createdAt: '2026-01-01T00:00:00.000Z',
  firstPost: { threadId: id(n), availability: 'available', body: fromPlainText(`Excerpt ${n}`) },
});

test('Global discussion browsing requests the exact place, keeps native pins and returns the opaque continuation', async () => {
  const calls: Request[] = [];
  const client = createKernelClient(origin, {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      calls.push(request);
      const { pathname } = new URL(request.url);
      if (pathname === '/v1/accounts') return Response.json({ accounts: [] });
      return Response.json({
        placeId: PAGE_GLOBAL_CONTEXT,
        pinnedThreads: calls.length === 1 ? [row(1)] : [],
        threads: calls.length === 1 ? [row(1), row(2)] : [row(3)],
        next: calls.length === 1 ? 'next window' : null,
        rankRefreshedAt: null,
      });
    }) as typeof fetch,
  });
  const search = discussionSearch({ sort: 'hot', boardId: id(6) });
  expect(await readGlobalDiscussions(client, search)).toMatchObject({
    state: 'ready',
    answersEnabled: false,
    pinnedThreads: [{ id: id(1), excerpt: 'Excerpt 1' }],
    threads: [{ id: id(2), excerpt: 'Excerpt 2' }],
    next: 'next window',
  });
  const query = new URL(calls[0]!.url);
  expect(query.pathname).toBe(`/v1/publication-places/${PAGE_GLOBAL_CONTEXT}/threads`);
  expect(Object.fromEntries(query.searchParams)).toEqual({
    kind: 'discussion',
    sort: 'hot',
    limit: '20',
  });
  expect(calls[0]!.headers.get('authorization')).toBeNull();
  expect(calls).toHaveLength(2);

  expect(await readGlobalDiscussions(client, { sort: 'hot', cursor: 'next window' })).toMatchObject({
    state: 'ready',
    pinnedThreads: [],
    threads: [{ id: id(3) }],
    next: null,
  });
  expect(new URL(calls[2]!.url).searchParams.get('cursor')).toBe('next window');
  await readGlobalDiscussions(client, {});
  expect(new URL(calls[4]!.url).searchParams.get('sort')).toBe('newest');
});

test('ordinary Thread context resolves native Realm or Global place without any Board request', async () => {
  const paths: string[] = [];
  const realm = { realmId: id(2), title: 'Reading Realm', state: 'active', visibility: 'public' };
  const client = createKernelClient(origin, {
    fetch: (async (input, init) => {
      const path = new URL(new Request(input, init).url).pathname;
      paths.push(path);
      if (path === `/v1/realms/${realm.realmId}`) return Response.json({ realm });
      throw new Error(`Unexpected native read ${path}`);
    }) as typeof fetch,
  });
  const signal = new AbortController().signal;
  const globalThread = { placeId: PAGE_GLOBAL_CONTEXT };
  const realmThread = { placeId: realm.realmId };
  expect(await readThreadPublicationContext(client, globalThread, null, signal)).toEqual({
    publicationPlace: { id: PAGE_GLOBAL_CONTEXT, kind: 'global' },
  });
  expect(paths).toEqual([]);
  expect(await readThreadPublicationContext(client, realmThread, null, signal)).toMatchObject({
    publicationPlace: { id: realm.realmId, kind: 'realm' },
    realm: { id: realm.realmId, title: realm.title },
  });
  expect(paths).toEqual([`/v1/realms/${realm.realmId}`]);
  paths.length = 0;
  expect(await readThreadPublicationContext(client, { placeId: 'invalid' }, 'Bearer reader', signal)).toEqual({});
  expect(paths).toEqual([]);
});

test('Global reply continuation preserves the explicit New order, filters and opaque listing cursor', () => {
  const selection = {
    sort: 'new',
    query: 'Édition + notes',
    questionsOnly: 'yes',
    replyStatus: 'unaccepted',
    cursor: 'older +/?#=&selection',
  };
  const search = discussionSearch({ ...selection, placeReturn: '//elsewhere.test', reader: 'other' });
  const origin = discussionWindowHref('zh-Hant', search);
  const entry = new URL(
    threadLocation('zh-Hant', row(2), undefined, undefined, undefined, origin),
    'https://site.test',
  );
  const source = threadSearch(Object.fromEntries(entry.searchParams)).placeReturn;
  expect(publicationReturnForPlace(source, PAGE_GLOBAL_CONTEXT, 'zh-Hant')).toBe(origin);
  expect(publicationReturnForPlace(source, id(6), 'zh-Hant')).toBeUndefined();
  expect(publicationReturnForPlace(source, PAGE_GLOBAL_CONTEXT, 'en')).toBeUndefined();
  const continuation = new URL(threadLocation('zh-Hant', row(2), 'more replies', undefined, undefined, source), entry);
  const returned = new URL(continuation.searchParams.get('placeReturn')!, entry);
  expect(Object.fromEntries(returned.searchParams)).toEqual(selection);
  expect(publicationReturnForPlace(origin + '&replyStatus=answered', PAGE_GLOBAL_CONTEXT, 'zh-Hant')).toBeUndefined();
  expect(publicationReturnForPlace('/en/discussions?replyStatus=unknown', PAGE_GLOBAL_CONTEXT, 'en')).toBeUndefined();
  expect(threadLocation('zh-Hant', row(2))).toBe(entry.pathname);
  expect(discussionWindowHref('en', discussionSearch({ sort: 'invented', cursor: '' }))).toBe('/en/discussions');
});

test('an enabled Global list requires consistent activity and exact answers from this window', async () => {
  const rankRefreshedAt = '2026-12-01T15:00:00Z';
  const firstPost = { ...row(2).firstPost, revisionId: id(10) };
  const answer = { postId: id(11), revisionId: id(12) };
  const selected = { threadId: id(2), status: 'answered', answer };
  const latestReply = { postId: id(13), at: '2026-12-02T14:02:01.000001Z' };
  const question = { ...row(2), question: true, firstPost, activity: { replyStatus: 'answered', latestReply } };
  const pin = { ...row(1), activity: { replyStatus: 'unknown' } };
  const questions: { threadId: string; status: string; answer?: unknown }[] = [
    { threadId: pin.id, status: 'unknown' },
    selected,
  ];
  const payload = {
    placeId: PAGE_GLOBAL_CONTEXT,
    pinnedThreads: [pin],
    threads: [question],
    questions,
    rankRefreshedAt,
    next: null,
  };
  const client = createKernelClient(origin, {
    fetch: async (input, init) =>
      new URL(new Request(input, init).url).pathname === '/v1/accounts'
        ? Response.json({ accounts: [] })
        : Response.json(payload),
  });
  expect(await readGlobalDiscussions(client, { sort: 'hot' })).toMatchObject({
    state: 'ready',
    answersEnabled: true,
    pinnedThreads: [{ id: pin.id, activity: { replyStatus: 'unknown' } }],
    threads: [{ id: id(2), revisionId: id(10), activity: question.activity }],
    questions,
    rankRefreshedAt,
  });
  expect(await readGlobalDiscussions(client, {})).toMatchObject({ state: 'ready', rankRefreshedAt: null });
  payload.pinnedThreads = [];
  payload.questions = [{ ...selected, answer: { ...answer, excerpt: 'Spoiler' } }];
  const result = await readGlobalDiscussions(client, { replyStatus: 'answered' });
  expect(result.state === 'ready' && result.questions).toEqual([selected]);
  for (const invalid of [
    { threadId: question.id, status: 'answered' },
    { ...selected, answer: { postId: id(11), revisionId: 'head' } },
    { ...selected, threadId: id(9) },
    { threadId: question.id, status: 'unaccepted' },
  ]) {
    payload.questions = [invalid];
    expect(await readGlobalDiscussions(client, {})).toEqual({ state: 'unavailable' });
  }
  payload.questions = [];
  payload.threads = [];
  payload.rankRefreshedAt = 'unknown';
  expect(await readGlobalDiscussions(client, { sort: 'hot' })).toMatchObject({
    state: 'ready',
    answersEnabled: true,
    questions: [],
    rankRefreshedAt: null,
  });
  payload.threads = [{ ...question, firstPost: { ...firstPost, availability: 'withheld' } }];
  const withdrawn = await readGlobalDiscussions(client, {});
  if (withdrawn.state !== 'ready') throw new Error('The remaining public list should be readable');
  expect(withdrawn.threads[0]!.excerpt).toBe('');
  expect(withdrawn.threads[0]!.revisionId).toBeUndefined();
  expect(withdrawn.threads[0]!.activity).toBeUndefined();
  payload.pinnedThreads = Array.from({ length: 6 }, (_, index) => row(index + 20));
  expect(await readGlobalDiscussions(client, {})).toEqual({ state: 'unavailable' });
});

test('with answers off, Global reply filters use visible activity independently of Questions only', async () => {
  const requests: Request[] = [];
  const latestReply = { postId: id(4), at: '2026-12-02T14:02:01.000001Z' };
  const activity = { replyStatus: 'unaccepted', latestReply };
  const ordinary = { ...row(1), activity: { ...activity, latestReply: { ...latestReply, excerpt: 'Hidden' } } };
  let threads: unknown[] = [ordinary];
  const client = createKernelClient(origin, {
    headers: { authorization: 'Bearer reading-account' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname === '/v1/accounts') return Response.json({ accounts: [] });
      requests.push(request);
      return Response.json({
        placeId: PAGE_GLOBAL_CONTEXT,
        pinnedThreads: [],
        threads,
        rankRefreshedAt: '2026-12-08T14:00:00.000Z',
        next: null,
      });
    }) as typeof fetch,
  });
  const search = discussionSearch({
    sort: 'active',
    query: ' Discussion ',
    replyStatus: 'unaccepted',
    cursor: 'sparse',
  });
  expect(discussionWindowHref('en', search)).not.toContain('questionsOnly=');
  const page = await readGlobalDiscussions(client, search);
  if (page.state !== 'ready') throw new Error('Expected a readable ordinary discussion');
  expect(page.answersEnabled).toBe(false);
  expect(page.rankRefreshedAt).toBeNull();
  expect(page.threads[0]!.activity).toEqual(activity);
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer reading-account');
  expect(Object.fromEntries(new URL(requests[0]!.url).searchParams)).toEqual({
    kind: 'discussion',
    sort: 'recent',
    query: 'Discussion',
    limit: '20',
    replyStatus: 'unaccepted',
    cursor: 'sparse',
  });
  const restricted = { ...search, questionsOnly: 'yes' as const };
  expect(await readGlobalDiscussions(client, restricted)).toEqual({ state: 'unavailable' });
  expect(new URL(requests[1]!.url).searchParams.get('questionsOnly')).toBe('yes');
  threads = [{ ...ordinary, question: true }];
  expect(await readGlobalDiscussions(client, restricted)).toMatchObject({ state: 'ready', answersEnabled: false });

  // A public count cannot supply this visitor's missing or contradictory evidence.
  for (const proof of [undefined, { replyStatus: 'unknown' }, { replyStatus: 'no-replies' }]) {
    threads = [{ ...ordinary, activity: proof, replyCount: 1 }];
    expect(await readGlobalDiscussions(client, search)).toEqual({ state: 'unavailable' });
  }
  threads = [];
  expect(await readGlobalDiscussions(client, { replyStatus: 'answered' })).toEqual({ state: 'unavailable' });
});

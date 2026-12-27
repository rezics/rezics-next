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

test('Global entry and reply continuation keep only the admitted sort and opaque cursor in the return', () => {
  const cursor = 'older +/?#=&selection';
  const search = discussionSearch({ sort: 'hot', cursor, placeReturn: '//elsewhere.test', reader: 'other' });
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
  expect(Object.fromEntries(returned.searchParams)).toEqual({ sort: 'hot', cursor });
  expect(threadLocation('zh-Hant', row(2))).toBe(entry.pathname);
  expect(discussionWindowHref('en', discussionSearch({ sort: 'invented', cursor: '' }))).toBe('/en/discussions');
});

test('question status belongs only to this window and ranking time only to the hot order', async () => {
  const rankRefreshedAt = '2026-12-01T15:00:00Z';
  const firstPost = { ...row(2).firstPost, revisionId: id(10) };
  const questions: { threadId: string; status: string; answer?: unknown }[] = [{ threadId: id(2), status: 'answered' }];
  const payload = {
    placeId: PAGE_GLOBAL_CONTEXT,
    pinnedThreads: [row(1)],
    threads: [{ ...row(2), question: true, firstPost }],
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
    threads: [{ id: id(2), revisionId: id(10) }],
    questions,
    rankRefreshedAt,
  });
  expect(await readGlobalDiscussions(client, {})).toMatchObject({ state: 'ready', rankRefreshedAt: null });
  const answer = { postId: id(11), revisionId: id(12) };
  payload.pinnedThreads = [];
  payload.questions = [{ ...questions[0]!, answer: { ...answer, excerpt: 'Spoiler' } }];
  const selected = await readGlobalDiscussions(client, { questionStatus: 'answered' });
  expect(selected.state === 'ready' && selected.questions).toEqual([{ ...questions[0], answer }]);
  payload.questions = [{ ...questions[0]!, answer: { postId: id(11), revisionId: 'head' } }];
  const missing = await readGlobalDiscussions(client, { questionStatus: 'answered' });
  expect(missing.state === 'ready' && missing.questions).toEqual(questions);
  payload.questions = [{ threadId: id(9), status: 'answered' }];
  expect(await readGlobalDiscussions(client, { sort: 'hot' })).toEqual({ state: 'unavailable' });
  payload.questions = [];
  payload.rankRefreshedAt = 'unknown';
  expect(await readGlobalDiscussions(client, { sort: 'hot' })).toMatchObject({
    state: 'ready',
    questions: [],
    rankRefreshedAt: null,
  });
  payload.threads[0]!.firstPost.availability = 'withheld';
  const withdrawn = await readGlobalDiscussions(client, {});
  if (withdrawn.state !== 'ready') throw new Error('The remaining public list should be readable');
  expect(withdrawn.threads[0]!.excerpt).toBe('');
  expect(withdrawn.threads[0]!.revisionId).toBeUndefined();
  payload.pinnedThreads = Array.from({ length: 6 }, (_, index) => row(index + 20));
  expect(await readGlobalDiscussions(client, {})).toEqual({ state: 'unavailable' });
});

test('answer status keeps ordinary discussions unless explicitly limited to questions and discloses only the locator', async () => {
  const requests: Request[] = [];
  const latestReply = { postId: id(4), at: '2026-12-02T14:02:01.000001Z' };
  const activity = { replyStatus: 'unaccepted', latestReply };
  let question = false;
  const client = createKernelClient(origin, {
    headers: { authorization: 'Bearer reading-account' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      if (new URL(request.url).pathname === '/v1/accounts') return Response.json({ accounts: [] });
      return Response.json({
        placeId: PAGE_GLOBAL_CONTEXT,
        pinnedThreads: [],
        threads: [
          { ...row(1), question, activity: { ...activity, latestReply: { ...latestReply, excerpt: 'Hidden' } } },
        ],
        questions: [{ threadId: id(1), status: 'unaccepted' }],
        rankRefreshedAt: '2026-12-08T14:00:00.000Z',
        next: null,
      });
    }) as typeof fetch,
  });
  const search = discussionSearch({ sort: 'active', questionStatus: 'unaccepted', cursor: 'sparse' });
  expect(discussionWindowHref('en', search)).not.toContain('questionsOnly=');
  expect(await readGlobalDiscussions(client, search)).toMatchObject({ state: 'ready' });
  expect(new URL(requests[0]!.url).searchParams.has('questionsOnly')).toBe(false);
  const restricted = { ...search, questionsOnly: 'yes' as const };
  expect(await readGlobalDiscussions(client, restricted)).toEqual({ state: 'unavailable' });
  expect(requests[0]!.headers.get('authorization')).toBe('Bearer reading-account');
  expect(Object.fromEntries(new URL(requests[1]!.url).searchParams)).toMatchObject({
    sort: 'recent',
    questionsOnly: 'yes',
    questionStatus: 'unaccepted',
    cursor: 'sparse',
  });
  question = true;
  const page = await readGlobalDiscussions(client, restricted);
  if (page.state !== 'ready') throw new Error('Missing question window');
  expect(page.rankRefreshedAt).toBeNull();
  expect(page.threads[0]!.activity).toEqual(activity);
  activity.replyStatus = 'no-replies';
  expect(await readGlobalDiscussions(client, search)).toEqual({ state: 'unavailable' });
});

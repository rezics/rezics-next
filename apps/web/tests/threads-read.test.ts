import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { loadThreadPageWithAuthors } from '../src/identity/page-loaders';
import type { ReadingPage } from '../src/threads/thread-page';
import { recordedReadingPage, threadSession } from './thread-reading-fixture';

function reader(response: ReadingPage, status = 200) {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      calls.push(new Request(input, init));
      return Response.json(status === 200 ? response : { code: 'not_found' }, { status });
    },
  });
  const { id } = response.thread;
  return {
    calls,
    read: async (cursor?: string) => {
      const page = await loadThreadPageWithAuthors(
        client,
        new Request(`https://site.test/en/threads/${id}`, { headers: { authorization: 'Bearer private' } }),
        {},
        { id, ...(cursor === undefined ? {} : { cursor }) },
        { sitekey: '', scriptUrl: '' },
        'anonymous',
      );
      if ('redirect' in page) throw new Error('Unexpected slug redirect');
      return page;
    },
  };
}

test('a continuation repeats the opening and only keeps bylines for readable posts on this page', async () => {
  const response = recordedReadingPage();
  const opening = response.thread.firstPost;
  const [first, second] = response.replies.items;
  if (opening.availability !== 'available' || first?.availability !== 'available' || second?.availability !== 'available')
    throw new Error('Expected a readable opening and two replies');
  const replyAuthor = {
    id: '01a17a3a-20f5-72aa-9f14-f4cc56678189',
    handle: 'guest',
    displayName: 'Guest reader',
    avatar: null,
  };
  const cursor = 'next:/+?=&';
  response.authors.items.push(replyAuthor);
  response.replies = { items: [{ ...first, authorId: replyAuthor.id }], next: cursor };
  const { read, calls } = reader(response);
  const initial = await read();
  expect(initial.posts.posts.map((post) => post.id)).toEqual([opening.id, first.id]);
  expect(initial.posts.next).toBe(cursor);
  expect(initial.authors?.[replyAuthor.id]).toEqual(replyAuthor);

  response.query.cursor = cursor;
  response.replies = {
    items: [
      {
        id: second.id,
        threadId: second.threadId,
        route: second.route,
        parentId: second.parentId,
        availability: 'erased',
        removed: true,
        body: null,
        sha256: null,
      },
    ],
    next: null,
  };
  const next = await read(initial.posts.next!);
  expect(next.posts.posts).toEqual([opening, ...response.replies.items]);
  expect(next.posts.next).toBeNull();
  expect(Object.keys(next.authors ?? {})).toEqual([opening.authorId]);
  expect(next.authors?.[opening.authorId]?.displayName).toBe('Mira Okabe');
  const path = `/v1/threads/${response.thread.id}/reading-page`;
  expect(calls.map((request) => new URL(request.url).pathname)).toEqual([path, path]);
  expect(calls.map((request) => new URL(request.url).searchParams.get('cursor'))).toEqual([null, cursor]);
  expect(calls.every((request) => !request.headers.has('authorization'))).toBe(true);
});

test('either unavailable identity witness suppresses stale names without hiding posts or fetching profiles', async () => {
  for (const unavailable of ['authors', 'currentness']) {
    const response = recordedReadingPage();
    if (unavailable === 'authors') response.authors = { ...response.authors, state: 'unavailable', retryable: true };
    else response.currentness.authors = 'unavailable';
    const { read, calls } = reader(response);
    const page = await read();
    expect(page.authors).toBeNull();
    expect(page.posts.posts).toEqual([response.thread.firstPost, ...response.replies.items]);
    expect(calls).toHaveLength(1);
  }
});

test('a missing or unrelated reading page stops at the route not-found boundary', async () => {
  const response = recordedReadingPage();
  await expect(reader(response, 404).read()).rejects.toMatchObject({ isNotFound: true });
  response.target.threadId = response.thread.firstPost.id;
  await expect(reader(response).read()).rejects.toMatchObject({ isNotFound: true });
});

test('a named discussion uses the same credential for the reading page and its optional Realm', async () => {
  const response = recordedReadingPage();
  const realmId = '01a17ce8-282b-7753-bffd-69f9c78ccb71';
  const { subject, cookie, env } = threadSession();
  response.thread = { ...response.thread, placeId: realmId };
  response.viewer = { kind: 'account', id: subject };
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      if (new URL(request.url).pathname === `/v1/realms/${realmId}`)
        return Response.json({ realm: { realmId, state: 'active', title: 'Reading room', visibility: 'protected' } });
      return Response.json(response);
    },
  });
  const read = () =>
    loadThreadPageWithAuthors(
      client,
      new Request(`https://site.test/en/threads/${response.thread.id}`, { headers: { cookie } }),
      env,
      { id: response.thread.id },
      { sitekey: '', scriptUrl: '' },
    );
  expect(await read()).toMatchObject({
    viewerId: subject,
    publicationPlace: { id: realmId, kind: 'realm' },
    realm: { id: realmId, title: 'Reading room' },
  });
  expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
    `/v1/threads/${response.thread.id}/reading-page`,
    `/v1/realms/${realmId}`,
  ]);
  expect(requests.every((request) => request.headers.get('authorization') === 'Bearer member')).toBe(true);

  response.viewer = { kind: 'account', id: '01a17a3a-20f5-72aa-9f14-f4cc56678189' };
  await expect(read()).rejects.toThrow('viewer changed');
  expect(requests).toHaveLength(3);
});

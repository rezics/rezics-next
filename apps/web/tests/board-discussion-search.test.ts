import { expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { loadBoardDiscussionSearch } = await import('../src/threads/board-discussion-search-read');

const board = {
  id: '019b0000-0000-7000-8000-000000000001',
  title: 'Reading room',
  purpose: 'discussion',
  visibility: 'published',
  availability: 'available',
};
const boardPath = `/v1/boards/${board.id}`;
const threadsPath = `${boardPath}/threads`;
const otherBoardId = '019b0000-0000-7000-8000-000000000002';
const query = 'night + dawn 🎑';
const cursor = 'search/+frontier==';
const opening = { availability: 'available', visibility: 'published', body: { text: 'Opening body' } };

function thread(number: number, title: string) {
  return {
    id: `019b0000-0000-7001-8000-${String(number).padStart(12, '0')}`,
    boardId: board.id,
    kind: 'discussion',
    title,
    availability: 'available',
    visibility: 'published',
    firstPost: opening,
  };
}

function fakeKernel(read: (url: URL) => Response) {
  const reads: { request: Request; init?: RequestInit }[] = [];
  const client = createKernelClient('https://kernel.example', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      reads.push({ request, ...(init ? { init } : {}) });
      return read(new URL(request.url));
    }) as typeof fetch,
  });
  return { client, reads };
}

test('Board search requests one bounded anonymous result window and discloses only current titles', async () => {
  const pinned = thread(1, 'Pinned discussion');
  const visible = thread(2, 'Earlier discussion');
  const { client, reads } = fakeKernel((url) =>
    url.pathname === boardPath
      ? Response.json({ board })
      : Response.json({
          pinnedThreads: [pinned, { ...thread(3, 'Concealed pin'), visibility: 'protected' }],
          threads: [
            visible,
            pinned,
            { ...thread(4, 'Other Board'), boardId: otherBoardId },
            { ...thread(5, 'Erased discussion'), availability: 'erased' },
            { ...thread(6, 'Withheld opening'), firstPost: { ...opening, availability: 'withheld' } },
          ],
          next: cursor,
          rankRefreshedAt: null,
        }),
  );

  const result = await loadBoardDiscussionSearch(client, { id: board.id, query }, new AbortController().signal);
  expect(result).toEqual({
    board: { id: board.id, title: board.title },
    threads: [
      { id: pinned.id, title: pinned.title },
      { id: visible.id, title: visible.title },
    ],
    next: cursor,
  });
  const urls = reads.map(({ request }) => new URL(request.url));
  expect(urls.map((url) => [url.pathname, Object.fromEntries(url.searchParams)])).toEqual([
    [boardPath, {}],
    [threadsPath, { sort: 'newest', limit: '20', query }],
  ]);
  for (const { request, init } of reads) {
    expect(request.method).toBe('GET');
    expect(init?.credentials).toBe('omit');
    expect(init?.cache).toBe('no-store');
    expect(request.headers.has('authorization')).toBe(false);
    expect(request.headers.has('cookie')).toBe(false);
  }
});

test('native invalid request restarts the same search only when a continuation was supplied', async () => {
  const { client, reads } = fakeKernel((url) =>
    url.pathname === boardPath
      ? Response.json({ board })
      : Response.json(
          { code: 'invalid_request', effect_status: 'not_applicable' },
          { status: 400, headers: { 'content-type': 'application/problem+json' } },
        ),
  );
  const signal = new AbortController().signal;

  expect(await loadBoardDiscussionSearch(client, { id: board.id, query, cursor }, signal)).toEqual({
    board: { id: board.id, title: board.title },
    state: 'restart',
  });
  await expect(loadBoardDiscussionSearch(client, { id: board.id, query }, signal)).rejects.toThrow();
  const urls = reads.map(({ request }) => new URL(request.url));
  expect(urls.map((url) => [url.pathname, Object.fromEntries(url.searchParams)])).toEqual([
    [boardPath, {}],
    [threadsPath, { sort: 'newest', limit: '20', query, cursor }],
    [boardPath, {}],
    [threadsPath, { sort: 'newest', limit: '20', query }],
  ]);
});

test('a protected or mismatched Board ends before any thread query', async () => {
  for (const refused of [
    { ...board, visibility: 'protected' },
    { ...board, id: otherBoardId },
  ]) {
    const { client, reads } = fakeKernel(() => Response.json({ board: refused }));
    await expect(
      loadBoardDiscussionSearch(client, { id: board.id, query }, new AbortController().signal),
    ).rejects.toMatchObject({ isNotFound: true });
    expect(reads.map(({ request }) => new URL(request.url).pathname)).toEqual([boardPath]);
  }
});

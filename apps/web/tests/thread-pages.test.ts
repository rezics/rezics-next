import { expect, mock, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { createKernelClient } from '@rezics/client';
import { fromPlainText } from '@rezics/document';
import { loadBoardPageWithAuthors } from '../src/identity/page-loaders';
mock.module('cloudflare:workers', () => ({ env: {} }));
const { BoardCommunity } = await import('../src/threads/board-community');
import boardRecording from '../src/kernel/recorded/board.json';
import threadRecording from '../src/kernel/recorded/board-threads.json';
import accountsRecording from '../src/kernel/recorded/accounts.json';

const root = join(import.meta.dir, '../src');
const board = await readFile(join(root, 'routes/boards/$id.tsx'), 'utf8');
const threadRoute = await readFile(join(root, 'routes/threads/$id_.$slug.tsx'), 'utf8');
const thread = await readFile(join(root, 'threads/thread-page-view.tsx'), 'utf8');
const threadCaller = await readFile(join(root, 'threads/thread-page-caller.tsx'), 'utf8');
const community = await readFile(join(root, 'threads/board-community.tsx'), 'utf8');
const feed = await readFile(join(root, 'threads/board-feed.tsx'), 'utf8');
const reading = await readFile(join(root, 'threads/thread-reading.tsx'), 'utf8');
const byline = await readFile(join(root, 'threads/byline.tsx'), 'utf8');
const topBar = await readFile(join(root, 'shell/top-bar.tsx'), 'utf8');

test('board and thread titles use the shared page heading size, not the display size', () => {
  expect(board).toContain('<BoardCommunity');
  expect(community).toMatch(/<PageHeading\b[^>]*>\{title\}<\/PageHeading>/);
  expect(thread).toContain('{title ? <PageHeading>{title}</PageHeading> : null}');
  expect(thread).toContain('renderHeader={(title, visiblePage) => (');
  expect(thread).toContain('<ThreadReadingHeader');
  expect(thread).toContain('boardReturn={boardReturn}');
  for (const source of [board, thread, community]) expect(source).not.toMatch(/text-5xl|text-6xl/);
});

test('a post shows edited only when it was revised after it was published', () => {
  expect(thread).toContain('revisedAt={post.revisedAt}');
  expect(byline).toMatch(/revisedAt && new Date\(revisedAt\)\.getTime\(\) > new Date\(createdAt\)\.getTime\(\)/);
});

test('the actual board feed uses heading-style titles and the available opening words for an untitled thread', async () => {
  const original = threadRecording.threads[0]!;
  const row = {
    ...original,
    title: null,
    firstPost: { ...original.firstPost, body: fromPlainText('The first words of this discussion.', 'blocks') },
  };
  const paths: string[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: async (input, init) => {
      const path = new URL(new Request(input, init).url).pathname;
      paths.push(path);
      if (path === `/v1/audiences/${boardRecording.board.id}/page`) {
        const author = (id: string) => {
          const account = accountsRecording.accounts.find((entry) => entry.id === id);
          return account
            ? {
                state: 'available',
                id: account.id,
                kind: account.kind,
                handle: account.handle,
                displayName: account.displayName,
                automated: false,
              }
            : { state: 'unavailable' };
        };
        return Response.json({
          board: boardRecording.board,
          pinRevision: '1',
          pinnedThreads: [],
          threads: [
            {
              thread: row,
              target: { kind: 'thread', id: row.id, boardId: row.boardId },
              authors: { thread: author(row.authorId), openingPost: author(row.firstPost.authorId) },
              media: { state: 'none', images: [] },
              interaction: {
                target: { kind: 'thread', id: row.id },
                counts: { state: 'unavailable' },
                viewer: { state: 'not-applicable' },
              },
              comments: { state: 'unavailable' },
              actions: { reply: 'sign-in', react: 'sign-in', share: 'available' },
            },
          ],
          next: null,
          rankRefreshedAt: null,
          reactionsAsOf: null,
          viewer: { participation: 'sign-in' },
          actions: { createThread: 'sign-in' },
        });
      }
      throw new Error(`Unexpected board read: ${path}`);
    },
  });
  const page = await loadBoardPageWithAuthors(client, { id: boardRecording.board.id });
  const route = createRootRoute({ component: () => createElement(BoardCommunity, { page, sort: 'new' }) });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/'] }) });
  await router.load();
  const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
  expect(html).toMatch(/<h1\b[^>]*>Stories of the little prince<\/h1>/);
  expect(html).toMatch(/<h3\b[^>]*>The first words of this discussion\.<\/h3>/);
  expect(html).toMatch(/<h3\b(?=[^>]*data-content-item-slot="title")(?=[^>]*data-slot="board-feed-card")[^>]*>/u);
  expect(html).toContain(`href="/en/threads/${row.id}/thread?boardReturn=`);
  expect(html).not.toContain('Letters from B-612');
  expect(paths).toEqual([`/v1/audiences/${boardRecording.board.id}/page`]);
});

test('scrolling a thread at 390 shows the shell header once, at the top of the viewport', () => {
  expect(topBar.match(/<header className="sticky top-0/g)).toHaveLength(1);
  expect(topBar).toContain('sticky top-0');
});

test('each route has one initial page source; an explicit thread refresh preserves the current cursor and credentials', () => {
  const boardLoader = board.slice(board.indexOf('loader: async'), board.indexOf('head:'));
  const threadLoader = threadRoute.slice(threadRoute.indexOf('loader: ({'), threadRoute.indexOf('head:'));
  const refresh = thread.slice(
    thread.indexOf('async function refreshThreadPage('),
    thread.indexOf('function SharePost'),
  );
  expect(boardLoader.match(/boardPageQuery\(/g)).toHaveLength(1);
  expect(boardLoader).toContain('ensureQueryData(');
  expect(boardLoader).toContain('boardPageQuery(params.id, deps.cursor, deps.sort, context.credentialMode)');
  expect(threadLoader.match(/threadPageQuery\(/g)).toHaveLength(1);
  expect(threadLoader).toContain('runThreadPageQuery(context.queryClient, caller, query');
  expect(threadLoader).toContain('context.queryClient.ensureQueryData(guarded)');
  expect(threadCaller).toContain('const original = (query as T & { queryFn?: unknown }).queryFn');
  expect(threadCaller).toContain('value = await (original as (context: unknown) => unknown)(context)');
  expect(threadCaller).toContain('caller.finishQuery(query.queryKey, result, before, beforeTerminalRevision)');
  expect(thread.match(/threadPersonalQuery\(/g)).toHaveLength(1);
  expect(thread).toMatch(/enabled:\s*session === 'signed-in'/);
  expect(refresh.match(/threadPageQuery\(/g)).toHaveLength(1);
  expect(refresh).toContain('queryClient.fetchQuery(');
  expect(refresh).toContain("const mode = session === 'signed-in' ? 'session' : 'anonymous'");
  expect(refresh).toContain('threadPageQuery(id, cursor, mode, undefined, post)');
  expect(refresh).toContain('staleTime: 0');
  expect(refresh).toContain('onPageRefresh={refreshThreadPage}');
  expect(reading).toMatch(
    /threadLocation\(\s*getLocale\(\),\s*\{ id: thread\.id, title: displayTitle \},\s*posts\.next,\s*undefined,\s*undefined,\s*boardReturn,?\s*\)/,
  );
  expect(reading).not.toMatch(/\b(?:useQuery|fetchQuery|readThreadPage)\(/);
});

test('the Board feed keeps its continuation route-owned and performs no per-card HTTP', () => {
  expect(board).toContain('<BoardCommunity');
  expect(community).toContain('<BoardFeed');
  expect(feed).toContain('search={boardContinuationSearch(');
  expect(feed).toContain('ordinary.next,');
  expect(feed).not.toMatch(/\b(?:fetch|useQuery|useInfiniteQuery|kernelClient)\(/);
  expect(feed).not.toMatch(/divide-y|border-y/);
});

test('Page reading journeys explicitly bind the shared selected and cancelled parent plays', async () => {
  const pages = await readFile(join(root, 'stories/community/threads/thread-reading.stories.tsx'), 'utf8');
  for (const state of ['SelectedParent', 'CancelledParent']) {
    const story = pages.split(`export const ${state}: Story = `)[1]?.split('export const ')[0];
    expect(story).toContain(`...Reading.${state}`);
    expect(story).toContain(`play: async (context) => Reading.${state}.play!(context)`);
  }
  expect(pages).toContain('args: { shell: true }');
});

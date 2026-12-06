import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { getByLabelText, getByRole } from '@testing-library/dom';
import { dirname } from 'node:path';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { ThreadReadingPage } from '../src/threads/thread-reading';
import { boardOpeningExample, boardOpeningCard, boardOpeningId } from '../src/threads/board-opening-fixtures';
import { receiveBoardOpeningPage } from '../src/threads/board-opening';
import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import { BoardPageCursorError } from '../src/threads/board-reading';
import type { BoardQuestionStatus } from '../src/threads/board-question-status';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/audiences' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  matchMedia: window.matchMedia.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const reads = await import('../src/threads/reads');
const { Route: BoardRoute } = await import('../src/routes/audiences/$id');
const { Route: ThreadRoute } = await import('../src/routes/threads/$id_.$slug');
const { Route: IdRoute } = await import('../src/routes/threads/$id');
const { boardSearch, admittedBoardReturn, boardRequestHref, boardReturnRestart } =
  await import('../src/threads/board-navigation');
const { threadSearch, threadLocation } = await import('../src/threads/thread-href');
const { sessionQuery } = await import('../src/session/query');
// Another file can import the server isomorphic branch before the browser fixture is installed.
// Keep this reader explicitly anonymous, matching the real browser-session cache seeded below.
const sessionHook = spyOn(await import('../src/session/query'), 'useSession').mockReturnValue({
  state: 'signed-out',
  csrfToken: null,
});
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const { returnTarget } = await import('../src/session/return-target');
const sessionClient = await import('../src/session/client');
const oidc = await import('openid-client');
const { authRequest } = await import('../src/session/routes');
const response = boardOpeningExample();
const card = boardOpeningCard(8);
const duplicate = structuredClone(card);
duplicate.thread = { ...duplicate.thread, title: 'Second occurrence', securityRevision: '2' };
duplicate.authors.thread = { state: 'unavailable' };
response.pinnedThreads = [];
response.threads = [card, duplicate];
const boardPage = receiveBoardOpeningPage(response);
const parentId = boardOpeningCard(99).thread.firstPost.id;
const reading: ThreadReadingPage = {
  thread: duplicate.thread,
  board: response.board,
  realm: { id: response.board.realmId!, title: 'Readers' },
  posts: {
    posts: [
      duplicate.thread.firstPost,
      { ...card.thread.firstPost, id: boardOpeningCard(9).thread.firstPost.id, parentId },
    ],
    next: 'reply/+next==',
  },
  composed: authoredReadingPage(duplicate.thread),
  authors: boardPage.authors,
  mentions: {},
  subjects: [],
  provenanceSubjects: [],
  verification: { sitekey: '', scriptUrl: '' },
  now: boardPage.now,
};
const cursor = 'original/+frontier==';
const subjectId = boardOpeningCard(10).thread.id;
const subjectReturn = `/en/subjects/${subjectId}/work/reviews?realm=${response.board.realmId}&cursor=subject%2F%2Bopaque&node=reviews#subject-community-reviews`;
const boardHref = boardRequestHref('en', boardOpeningId, { cursor, sort: 'hot', returnTo: subjectReturn });
const boardCalls: { cursor?: string; sort?: string; questionStatus?: BoardQuestionStatus }[] = [];
let failure: 'none' | 'once' | 'expired' = 'none';
let questionBoard = false;
const boardReader = spyOn(reads, 'readBoardPage').mockImplementation(async ({ data }) => {
  boardCalls.push(data);
  if (failure === 'expired') throw new BoardPageCursorError(boardOpeningId, 'hot');
  if (failure === 'once') {
    failure = 'none';
    throw new Error('temporary board read failure');
  }
  if (questionBoard) {
    const displayed = data.cursor === 'question-next' ? [] : [duplicate];
    const page = receiveBoardOpeningPage({
      ...response,
      threads: displayed,
      next: displayed.length ? 'question-next' : null,
      ...{
        questions: displayed.map((row) => ({
          threadId: row.thread.id,
          status: data.questionStatus ?? 'answered',
        })),
      },
    });
    return { page, readerOrigin: { kind: 'anonymous' } };
  }
  const page =
    data.cursor === 'sparse'
      ? receiveBoardOpeningPage({ ...response, threads: [], next: 'examined/+next==' })
      : boardPage;
  return { page, readerOrigin: { kind: 'anonymous' } };
});
const threadReader = spyOn(reads, 'readThreadPage').mockResolvedValue(reading);
const slugReader = spyOn(reads, 'readThreadSlug').mockResolvedValue({
  id: duplicate.thread.id,
  title: duplicate.thread.title,
});

async function mount(href: string) {
  setLocale('en', { reload: false });
  notifyManager.setScheduler((callback) => callback());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-out', csrfToken: null });
  const rootRoute = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: 'anonymous';
  }>()({ component: Outlet });
  BoardRoute.update({ id: '/audiences/$id', path: '/en/audiences/$id', getParentRoute: () => rootRoute } as never);
  ThreadRoute.update({
    id: '/threads/$id_/$slug',
    path: '/en/threads/$id/$slug',
    getParentRoute: () => rootRoute,
  } as never);
  IdRoute.update({ id: '/threads/$id', path: '/en/threads/$id', getParentRoute: () => rootRoute } as never);
  const router = createRouter({
    routeTree: rootRoute.addChildren([BoardRoute, ThreadRoute, IdRoute]),
    context: { queryClient: client, credentialMode: 'anonymous' },
    history: createMemoryHistory({ initialEntries: [href] }),
    defaultPendingMinMs: 0,
  });
  const host = document.createElement('main');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    await router.load();
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  const navigate = async (href: string) => {
    await act(async () => {
      await router.navigate({ href });
    });
  };
  const link = (label: string) =>
    [...host.querySelectorAll<HTMLAnchorElement>('a')].find((node) => node.textContent === label)!;
  return {
    host,
    router,
    client,
    navigate,
    link,
    async close() {
      await act(async () => root.unmount());
      client.clear();
      host.remove();
    },
  };
}
afterAll(() => {
  boardReader.mockRestore();
  threadReader.mockRestore();
  slugReader.mockRestore();
  sessionHook.mockRestore();
  mock.restore();
  setLocale('en', { reload: false });
  window.happyDOM.abort();
  for (const [key, value] of previous) {
    if (value) Object.defineProperty(globalThis, key, value);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('actual mounted Board, duplicate row, reply, sign-in and canonical routes consume the original Board request', async () => {
  const visit = await mount(boardHref);
  try {
    expect(visit.host.querySelector(`nav[aria-label="${m.board_question_filter()}"]`)).toBeNull();
    const rows = [...visit.host.querySelectorAll<HTMLElement>('[data-thread-id]')];
    expect(rows.map((row) => row.dataset.threadId)).toEqual([card.thread.id, card.thread.id]);
    expect(rows.map((row) => row.id)).toEqual([
      `board-thread-${card.thread.id}--ordinary-0`,
      `board-thread-${card.thread.id}--ordinary-1`,
    ]);
    const selected = rows[1]!.querySelector<HTMLAnchorElement>('a[href]')!;
    const destination = new URL(selected.href);
    const original = `${boardHref}#${rows[1]!.id}`;
    expect(destination.searchParams.get('boardReturn')).toBe(original);
    expect(rows[1]!.textContent).toContain('Second occurrence');
    expect(rows[1]!.textContent).not.toContain('reader-2');
    await visit.navigate(destination.pathname + destination.search + '#reply');
    expect(visit.link(m.board_reading_return())?.getAttribute('href')).toBe(original);
    expect(visit.host.querySelector('[data-slot="thread-subject-return"]')?.getAttribute('href')).toBe(subjectReturn);
    expect(
      visit.host.querySelector(`nav[aria-label="${m.board_context_label()}"] ol li:last-child a`)?.getAttribute('href'),
    ).toBe(original);
    const signIn = new URL(visit.link(m.threads_sign_in_to_reply()).href);
    const resume = signIn.searchParams.get('return_to')!;
    expect(threadSearch(Object.fromEntries(new URL(resume, 'https://site.test').searchParams)).boardReturn).toBe(
      original,
    );
    expect(resume.endsWith('#reply')).toBe(true);
    expect(returnTarget(resume, 'https://site.test')).toBe(resume);
    const config = spyOn(sessionClient, 'authClient').mockResolvedValue(
      new oidc.Configuration(
        {
          issuer: 'https://issuer.test',
          authorization_endpoint: 'https://issuer.test/authorize',
        },
        'website',
      ),
    );
    const grant = spyOn(oidc, 'authorizationCodeGrant').mockResolvedValue({
      access_token: 'board-fixture-access',
      refresh_token: 'board-fixture-refresh',
      id_token: 'board-fixture-identity',
      expires_in: 60,
      token_type: 'Bearer',
      claims: () => ({ iss: 'https://issuer.test', aud: 'website', sub: subjectId, iat: 0, exp: 60 }),
      expiresIn: () => 60,
    });
    const transactions: { returnTo: string }[] = [];
    const env = {
      AUTH_ISSUER: 'https://issuer.test',
      API_RESOURCE: 'https://kernel.test',
      WEBSITE_SCOPES: 'thread:read',
      WEBSITE_CLIENT_ID: 'website',
      WEBSITE_CLIENT_KEY: 'prepared-by-auth-owner',
      SESSIONS: {
        idFromName: (name: string) => name,
        get: () => ({
          create: async (value: { returnTo: string }) => {
            transactions.push(value);
          },
          takeLogin: async () => transactions[0],
        }),
      } as never,
    };
    try {
      const signedIn = await authRequest(new Request(signIn), env);
      expect(signedIn.status).toBe(302);
      expect(transactions[0]?.returnTo).toBe(resume);
      const state = new URL(signedIn.headers.get('location')!).searchParams.get('state')!;
      const cookie = signedIn.headers
        .getSetCookie()
        .find((value) => value.startsWith('__Host-rezics_login='))!
        .split(';')[0]!;
      const callback = await authRequest(
        new Request(`https://site.test/auth/callback?state=${state}&code=board-fixture-code`, { headers: { cookie } }),
        env,
      );
      expect(callback.headers.get('location')).toBe(resume);
    } finally {
      grant.mockRestore();
      config.mockRestore();
    }
    // The ID redirect is a real loader, followed by the canonical route and the existing reading region.
    await visit.navigate(resume);
    expect(visit.router.state.location.pathname).toContain('/threads/' + duplicate.thread.id + '/');
    const parent = visit.link(m.thread_branch_parent_destination());
    expect(parent).toBeDefined();
    expect(threadSearch(Object.fromEntries(new URL(parent.href).searchParams)).boardReturn).toBe(original);
    await visit.navigate(new URL(parent.href).pathname + new URL(parent.href).search);
    expect(visit.router.state.location.search.post).toBe(parentId);
    expect(visit.link(m.board_reading_return())?.getAttribute('href')).toBe(original);
    expect(visit.host.querySelector('form')).toBeNull();
    expect(visit.host.querySelector('[data-slot="thread-subject-return"]')?.getAttribute('href')).toBe(subjectReturn);
    const next = visit.link(m.threads_next_page());
    expect(new URL(next.href).searchParams.get('boardReturn')).toBe(original);
    await act(async () => {
      for (const query of visit.client.getQueryCache().findAll({ queryKey: ['thread-page', duplicate.thread.id] }))
        visit.client.setQueryData(query.queryKey, query.state.data);
    });
    expect(visit.link(m.board_reading_return())).toBeUndefined();
    expect(visit.host.querySelector('[data-slot="thread-subject-return"]')).toBeNull();
    expect(visit.host.textContent).toContain(m.board_reading_return_unavailable());
    const retiredRestart = new URL(visit.link(m.board_reading_restart()).href);
    expect(retiredRestart.searchParams.has('cursor')).toBe(false);
    expect(retiredRestart.searchParams.get('sort')).toBe('hot');
    expect(retiredRestart.searchParams.get('returnTo')).toBe(subjectReturn);
    await visit.navigate(original);
    expect(boardCalls.at(-1)).toMatchObject({ cursor, sort: 'hot' });
    expect(visit.host.querySelectorAll('[data-thread-id]')).toHaveLength(2);
    expect(document.activeElement?.id).toBe(rows[1]!.id);
    await visit.navigate(threadLocation('en', { id: duplicate.thread.id, title: duplicate.thread.title }));
    expect(visit.link(m.board_reading_return())).toBeUndefined();
    expect(
      visit.host.querySelector(`nav[aria-label="${m.board_context_label()}"] ol li:last-child a`)?.getAttribute('href'),
    ).not.toContain('cursor=');
  } finally {
    await visit.close();
  }
});

test('the configured Board changes and restarts question filters with the exact native window and row return', async () => {
  questionBoard = true;
  const visit = await mount(boardRequestHref('en', boardOpeningId, { sort: 'hot', returnTo: subjectReturn }));
  try {
    const filter = getByRole(visit.host, 'navigation', { name: m.board_question_filter() });
    expect([...filter.querySelectorAll('a')].map((link) => link.textContent)).toEqual([
      m.board_question_all(),
      m.board_question_no_public_replies(),
      m.board_question_unaccepted(),
      m.board_question_answered(),
    ]);
    const answered = new URL(visit.link(m.board_question_answered()).href);
    expect(answered.searchParams.get('questionStatus')).toBe('answered');
    expect(answered.searchParams.get('sort')).toBe('hot');
    expect(answered.searchParams.get('returnTo')).toBe(subjectReturn);
    await visit.navigate(answered.pathname + answered.search);
    expect(boardCalls.at(-1)).toMatchObject({ questionStatus: 'answered', sort: 'hot' });
    expect(visit.link(m.board_question_answered()).getAttribute('aria-current')).toBe('page');
    const heading = getByRole(visit.host, 'heading', { name: m.board_question_heading() });
    expect(heading).toBeDefined();
    const newest = new URL(visit.link(m.board_sort_new()).href);
    expect(newest.searchParams.get('questionStatus')).toBe('answered');
    expect(newest.searchParams.get('sort')).toBe('new');

    const selectedRow = visit.host.querySelector<HTMLAnchorElement>('[data-content-item-link="board-feed-link"]')!;
    const threadUrl = new URL(selectedRow.href);
    const original = threadUrl.searchParams.get('boardReturn')!;
    expect(new URL(original, answered.origin).searchParams.get('questionStatus')).toBe('answered');
    await visit.navigate(threadUrl.pathname + threadUrl.search);
    expect(visit.link(m.board_reading_return()).getAttribute('href')).toBe(original);
    await visit.navigate(original);
    expect(boardCalls.at(-1)).toMatchObject({ questionStatus: 'answered', sort: 'hot' });
    expect(document.activeElement?.id).toBe(new URL(original, answered.origin).hash.slice(1));

    const next = new URL(visit.link(m.threads_next_page()).href);
    expect(next.searchParams.get('questionStatus')).toBe('answered');
    expect(next.searchParams.get('cursor')).toBe('question-next');
    await visit.navigate(boardRequestHref('en', boardOpeningId, boardSearch(Object.fromEntries(next.searchParams))));
    expect(boardCalls.at(-1)).toMatchObject({ questionStatus: 'answered', cursor: 'question-next' });
    expect(visit.host.textContent).toContain(m.board_question_empty());
    const changed = new URL(visit.link(m.board_question_no_public_replies()).href);
    expect(changed.searchParams.get('questionStatus')).toBe('no-public-replies');
    expect(changed.searchParams.has('cursor')).toBe(false);
    const all = new URL(visit.link(m.board_question_all()).href);
    expect(all.searchParams.has('questionStatus')).toBe(false);
    expect(all.searchParams.has('cursor')).toBe(false);

    failure = 'expired';
    await visit.navigate(
      boardRequestHref('en', boardOpeningId, {
        sort: 'hot',
        returnTo: subjectReturn,
        cursor: 'expired',
        questionStatus: 'unaccepted',
      }),
    );
    const restart = new URL(visit.link(m.board_reading_restart()).href);
    expect(restart.searchParams.get('questionStatus')).toBe('unaccepted');
    expect(restart.searchParams.get('sort')).toBe('hot');
    expect(restart.searchParams.has('cursor')).toBe(false);

    failure = 'none';
    const selectedBoard = answered.pathname + answered.search;
    await visit.navigate(selectedBoard);
    expect(visit.host.querySelector('[data-thread-id]')).not.toBeNull();
    const duplicateStatus = `${selectedBoard}&questionStatus=answered`;
    expect(admittedBoardReturn(duplicateStatus)).toBeUndefined();
    await act(async () => {
      const fromLocation = visit.router.state.location;
      visit.router.emit({
        type: 'onBeforeNavigate',
        fromLocation,
        toLocation: { ...fromLocation, publicHref: duplicateStatus },
        pathChanged: false,
        hrefChanged: true,
      });
    });
    expect(visit.host.querySelector('[data-thread-id]')).toBeNull();
  } finally {
    failure = 'none';
    questionBoard = false;
    await visit.close();
  }
});

test('sparse examined pages, failed continuation retry and expired return keep native operands and explicit restart', async () => {
  const visit = await mount(
    boardRequestHref('en', boardOpeningId, { cursor: 'sparse', sort: 'hot', returnTo: subjectReturn }),
  );
  try {
    const next = visit.link(m.threads_next_page());
    const target = new URL(next.href);
    expect(target.searchParams.get('cursor')).toBe('examined/+next==');
    expect(target.searchParams.get('returnTo')).toBe(subjectReturn);
    failure = 'once';
    await visit.navigate(
      boardRequestHref('en', boardOpeningId, { cursor: 'examined/+next==', sort: 'hot', returnTo: subjectReturn }),
    );
    expect(visit.host.querySelectorAll('[data-thread-id]')).toHaveLength(0);
    const retry = [...visit.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (node) => node.textContent === m.board_community_retry(),
    )!;
    await act(async () => {
      retry.click();
      await new Promise((resolve) => window.setTimeout(resolve, 10));
    });
    expect(boardCalls.slice(-2).map((call) => [call.cursor, call.sort])).toEqual([
      ['examined/+next==', 'hot'],
      ['examined/+next==', 'hot'],
    ]);
    expect(visit.host.querySelectorAll('[data-thread-id]')).toHaveLength(2);
    failure = 'expired';
    await visit.navigate(
      boardRequestHref('en', boardOpeningId, { cursor: 'retired', sort: 'hot', returnTo: subjectReturn }),
    );
    expect(visit.host.textContent).toContain(m.board_reading_invalid_cursor());
    const restart = new URL(visit.link(m.board_reading_restart()).href);
    expect(restart.searchParams.has('cursor')).toBe(false);
    expect(restart.searchParams.get('sort')).toBe('hot');
    expect(restart.searchParams.get('returnTo')).toBe(subjectReturn);
  } finally {
    failure = 'none';
    await visit.close();
  }
});

test('the mounted Board searches opening posts past a sparse page and returns to the exact older result', async () => {
  const searchModule = await import('../src/threads/board-discussion-search-read');
  const query = 'older lantern + dawn';
  const nextCursor = 'search/+frontier==';
  const board = { id: boardOpeningId, title: 'Reading room' };
  const result = { id: duplicate.thread.id, title: 'Title before retitle' };
  questionBoard = true;
  const searchReader = spyOn(searchModule, 'readBoardDiscussionSearchPage').mockImplementation(async ({ data }) => {
    if (data.cursor === 'retired-search') return { board, state: 'restart' };
    if (data.cursor === nextCursor)
      return { board, threads: [result], next: null, questions: [{ threadId: result.id, status: 'answered' }] };
    return { board, threads: [], next: nextCursor, questions: [] };
  });
  try {
    const visit = await mount(
      boardRequestHref('en', boardOpeningId, { returnTo: subjectReturn, questionStatus: 'answered' }),
    );
    try {
      expect(searchReader).not.toHaveBeenCalled();
      const input = getByLabelText(visit.host, 'Search opening posts') as HTMLInputElement;
      expect(visit.host.querySelector('form input[name="questionStatus"]')?.getAttribute('value')).toBe('answered');
      const submit = getByRole(visit.host, 'button', { name: 'Search' }) as HTMLButtonElement;
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
      const resolved = new Promise<void>((resolve) => {
        const unsubscribe = visit.router.subscribe('onResolved', () => {
          unsubscribe();
          resolve();
        });
      });
      await act(async () => {
        setter.call(input, `  ${query}  `);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
      await act(async () => submit.click());
      await act(async () => resolved);
      expect(searchReader).toHaveBeenCalledTimes(1);
      expect(searchReader.mock.calls[0]?.[0].data).toMatchObject({
        id: boardOpeningId,
        query,
        questionStatus: 'answered',
      });
      expect(searchReader.mock.calls[0]?.[0].data.cursor).toBeUndefined();
      expect(visit.host.textContent).not.toContain(result.title);

      const next = getByRole(visit.host, 'link', { name: 'Next results' }) as HTMLAnchorElement;
      const continued = new URL(next.href);
      expect(continued.searchParams.get('query')).toBe(query);
      expect(continued.searchParams.get('cursor')).toBe(nextCursor);
      expect(continued.searchParams.get('returnTo')).toBe(subjectReturn);
      expect(continued.searchParams.get('questionStatus')).toBe('answered');
      await visit.navigate(continued.pathname + continued.search);
      expect(searchReader.mock.calls[1]?.[0].data).toMatchObject({
        id: boardOpeningId,
        query,
        cursor: nextCursor,
        questionStatus: 'answered',
      });
      const changed = new URL(visit.link(m.board_question_unaccepted()).href);
      expect(changed.searchParams.get('query')).toBe(query);
      expect(changed.searchParams.get('questionStatus')).toBe('unaccepted');
      expect(changed.searchParams.has('cursor')).toBe(false);
      const boardReturn = new URL(visit.link(m.board_reading_return()).href);
      expect(boardReturn.searchParams.get('questionStatus')).toBe('answered');
      expect(boardReturn.searchParams.has('query')).toBe(false);
      expect(boardReturn.searchParams.has('cursor')).toBe(false);

      const older = getByRole(visit.host, 'link', { name: result.title }) as HTMLAnchorElement;
      const thread = new URL(older.href);
      const origin = thread.searchParams.get('boardReturn')!;
      const returnUrl = new URL(origin, window.location.origin);
      expect(returnUrl.pathname).toBe(continued.pathname);
      expect(Object.fromEntries(returnUrl.searchParams)).toEqual(Object.fromEntries(continued.searchParams));
      expect(returnUrl.hash).toStartWith(`#board-thread-${result.id}`);
      await visit.navigate(thread.pathname + thread.search);
      expect(visit.router.state.location.pathname).toContain('/second-occurrence');
      const back = visit.link(m.board_reading_return());
      expect(back?.getAttribute('href')).toBe(origin);
      await visit.navigate(origin);
      expect(searchReader.mock.calls.at(-1)?.[0].data).toMatchObject({
        id: boardOpeningId,
        query,
        cursor: nextCursor,
        questionStatus: 'answered',
      });
      expect(getByRole(visit.host, 'link', { name: result.title })).toBeTruthy();
      expect(document.activeElement?.id).toBe(returnUrl.hash.slice(1));

      await visit.navigate(
        boardRequestHref('en', boardOpeningId, {
          query,
          cursor: 'retired-search',
          returnTo: subjectReturn,
          questionStatus: 'answered',
        }),
      );
      const restart = getByRole(visit.host, 'link', { name: m.search_population_restart() }) as HTMLAnchorElement;
      const restartUrl = new URL(restart.href);
      expect(restartUrl.searchParams.get('query')).toBe(query);
      expect(restartUrl.searchParams.get('returnTo')).toBe(subjectReturn);
      expect(restartUrl.searchParams.has('cursor')).toBe(false);
      expect(restartUrl.searchParams.get('questionStatus')).toBe('answered');
      await visit.navigate(restartUrl.pathname + restartUrl.search);
      expect(searchReader.mock.calls.at(-1)?.[0].data).toMatchObject({ id: boardOpeningId, query });
      expect(searchReader.mock.calls.at(-1)?.[0].data.cursor).toBeUndefined();
    } finally {
      await visit.close();
    }
  } finally {
    questionBoard = false;
    searchReader.mockRestore();
  }
});

test('the actual route validators reject external returns and keep locale, opaque frontier and admitted Subject/place', () => {
  expect(BoardRoute.options.validateSearch).toBe(boardSearch);
  expect(ThreadRoute.options.validateSearch).toBe(threadSearch);
  expect(IdRoute.options.validateSearch).toBe(threadSearch);
  for (const value of [
    'https://evil.test/en/audiences/' + boardOpeningId,
    '//evil.test/en/audiences/' + boardOpeningId,
    '/\\evil.test/en/audiences/' + boardOpeningId,
  ]) {
    expect(threadSearch({ boardReturn: value }).boardReturn).toBeUndefined();
    expect(returnTarget(value, 'https://site.test')).toBe('/');
  }
  for (const locale of ['en', 'zh-Hant', 'ja']) {
    const href = boardRequestHref(locale, boardOpeningId, {
      sort: 'new',
      cursor: 'a/+?=&版%',
      returnTo: subjectReturn.replace('/en/', `/${locale}/`),
    });
    expect(admittedBoardReturn(href)).toBe(href);
    const search = threadSearch({ boardReturn: href, command: 'reply' });
    expect(search).toEqual({ boardReturn: href });
    expect(new URL(boardReturnRestart(search.boardReturn!)!, 'https://site.test').searchParams.has('cursor')).toBe(
      false,
    );
  }
});

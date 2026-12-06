import { expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement, StrictMode } from 'react';
import type { ReadCredentialMode } from '../src/kernel/credential';
import type { CommunityBoardPage } from '../src/threads/board-feed-data';
import type { BoardPageLoadResult } from '../src/threads/board-page-caller';
import type { BoardPageRead } from '../src/threads/reads';
import boardRecording from '../src/kernel/recorded/board.json';
import threadsRecording from '../src/kernel/recorded/board-threads.json';
import accountsRecording from '../src/kernel/recorded/accounts.json';
import * as startApi from '../.storybook/react-start';

type BoardReadInput = {
  id: string;
  cursor?: string;
  sort?: 'hot' | 'new';
  credentialMode: ReadCredentialMode;
};

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

type Session = { state: 'signed-in' | 'signed-out'; subject?: string; csrfToken: string | null };
type ReadCall = { input: BoardReadInput; session: Session | undefined; result: Deferred<BoardPageRead> };
const calls: ReadCall[] = [];
let mockReaderSession: Session | undefined;

mock.module('@tanstack/react-start', () => startApi);
mock.module('@tanstack/react-start/server', () => ({
  ...startApi,
  getRequest: () => new Request('https://site.test/en/audiences'),
}));
mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://site.test' } }));

const existingReads = await import('../src/threads/reads');
mock.module('../src/threads/reads', () => ({
  ...existingReads,
  readBoardPage: ({ data }: { data: BoardReadInput }) => {
    const result = deferred<BoardPageRead>();
    calls.push({ input: data, session: mockReaderSession, result });
    return result.promise;
  },
}));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/audiences' });
window.document.documentElement.lang = 'en';
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  MouseEvent: window.MouseEvent,
  KeyboardEvent: window.KeyboardEvent,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: () => {},
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { QueryClient, QueryClientProvider, dehydrate, hydrate } = await import('@tanstack/react-query');
const { createRoot } = await import('react-dom/client');
const { hydrateRoot } = await import('react-dom/client');
const { renderToString } = await import('react-dom/server');
const { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { createKernelClient } = await import('@rezics/client');
const { fromPlainText } = await import('@rezics/document');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { sessionQuery } = await import('../src/session/query');
const { Route } = await import('../src/routes/audiences/$id');
const { loadBoardPageWithAuthors } = await import('../src/identity/page-loaders');

type RouterMode = {
  id: string;
  mode: ReadCredentialMode;
  session: Session;
  cursor?: string;
  sort?: 'hot' | 'new';
};

const boardA = boardRecording.board.id;
const boardB = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const accountId = accountsRecording.accounts[0]!.id;

async function csrfFingerprint(token: string | null): Promise<string> {
  const value = token === null ? 'null\u0000' : `token\u0000${token}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function makeQueryClient(session: Session) {
  mockReaderSession = session;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const setQueryData = client.setQueryData.bind(client);
  client.setQueryData = ((key: readonly unknown[], value: unknown, options?: unknown) => {
    const result = setQueryData(key as never, value as never, options as never);
    if (key.length === 1 && key[0] === 'session') mockReaderSession = value as Session;
    return result;
  }) as typeof client.setQueryData;
  client.setQueryData(sessionQuery.queryKey, session);
  return client;
}

function makeRouter(client: InstanceType<typeof QueryClient>, options: RouterMode) {
  const root = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: ReadCredentialMode;
  }>()({ component: Outlet });
  const boardRoute = Route.update({
    id: '/audiences/$id',
    path: '/audiences/$id',
    getParentRoute: () => root,
  } as never);
  const routeTree = root.addChildren([boardRoute]);
  const history = createMemoryHistory({
    initialEntries: [
      `/audiences/${options.id}${options.cursor === undefined && options.sort === undefined ? '' : `?${new URLSearchParams({ ...(options.cursor === undefined ? {} : { cursor: options.cursor }), ...(options.sort === undefined ? {} : { sort: options.sort }) })}`}`,
    ],
  });
  const router = createRouter({
    routeTree,
    context: { queryClient: client, credentialMode: options.mode },
    history,
  });
  return router;
}

function app(client: InstanceType<typeof QueryClient>, router: ReturnType<typeof createRouter>) {
  return createElement(
    QueryClientProvider,
    { client },
    createElement(StrictMode, null, createElement(RouterProvider, { router })),
  );
}

function noWindow<T>(operation: () => T): T {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'window');
  try {
    return operation();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
  }
}

async function noWindowAsync<T>(operation: () => Promise<T>): Promise<T> {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'window');
  try {
    return await operation();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'window', descriptor);
  }
}

async function pageFor(
  input: BoardReadInput,
  label: string,
  visibility: CommunityBoardPage['board']['visibility'] = input.credentialMode === 'session' ? 'protected' : 'public',
): Promise<CommunityBoardPage> {
  const client = createKernelClient('https://kernel.test', {
    fetch: async (inputUrl, init) => {
      const request = new Request(inputUrl, init);
      const { pathname } = new URL(request.url);
      if (pathname === `/v1/audiences/${input.id}/page`) {
        const threads = threadsRecording.threads.map((thread) => ({
          ...thread,
          boardId: input.id,
          title: `${label} Thread`,
          firstPost: {
            ...thread.firstPost,
            boardId: input.id,
            body: fromPlainText(`${label} opening text`, 'blocks'),
          },
        }));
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
        const advice = request.headers.has('authorization') ? 'allowed' : 'sign-in';
        return Response.json({
          board: {
            ...boardRecording.board,
            id: input.id,
            title: `${label} Board`,
            visibility,
          },
          pinRevision: '1',
          pinnedThreads: [],
          threads: threads.map((thread) => ({
            thread,
            target: { kind: 'thread', id: thread.id, boardId: input.id },
            authors: { thread: author(thread.authorId), openingPost: author(thread.firstPost.authorId) },
            media: { state: 'none', images: [] },
            interaction: {
              target: { kind: 'thread', id: thread.id },
              counts: { state: 'unavailable' },
              viewer: { state: 'not-applicable' },
            },
            comments: { state: 'unavailable' },
            actions: { reply: advice, react: advice, share: 'available' },
          })),
          next: null,
          rankRefreshedAt: null,
          reactionsAsOf: null,
          viewer: { participation: advice },
          actions: { createThread: advice },
        });
      }
      throw new Error(`Unexpected Board fixture request ${pathname}`);
    },
  });
  const loaded = await loadBoardPageWithAuthors(
    client,
    {
      id: input.id,
      ...(input.cursor === undefined ? {} : { cursor: input.cursor }),
      ...(input.sort ? { sort: input.sort } : {}),
    },
    input.credentialMode === 'session' ? 'Bearer original-session' : undefined,
  );
  return {
    ...loaded,
    board: {
      ...loaded.board,
      title: `${label} Board`,
      visibility,
    },
    threads: {
      ...loaded.threads,
      threads: loaded.threads.threads.map((thread) => ({
        ...thread,
        title: `${label} Thread`,
        firstPost: { ...thread.firstPost, body: fromPlainText(`${label} opening text`, 'blocks') },
      })),
    },
  };
}

async function resolveRead(
  index: number,
  label: string,
  createThread?: CommunityBoardPage['actions']['createThread'],
  visibility?: CommunityBoardPage['board']['visibility'],
) {
  const call = calls[index]!;
  const page = await pageFor(call.input, label, visibility);
  if (createThread) page.actions = { ...page.actions, createThread };
  const session = call.session;
  const readerOrigin =
    call.input.credentialMode === 'anonymous'
      ? { kind: 'anonymous' as const }
      : session?.state === 'signed-in' && session.subject
        ? {
            kind: 'session' as const,
            subject: session.subject,
            csrfFingerprint: await csrfFingerprint(session.csrfToken),
          }
        : { kind: 'anonymous' as const };
  call.result.resolve({ page, readerOrigin });
  await call.result.promise;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function start(operation: () => Promise<unknown>) {
  let pending!: Promise<unknown>;
  await act(async () => {
    pending = operation();
    await Promise.resolve();
    await Promise.resolve();
  });
  void pending.catch(() => {});
  return { pending };
}

function resolved(router: ReturnType<typeof createRouter>) {
  return new Promise<void>((resolve) => {
    let stop = () => {};
    stop = router.subscribe('onResolved', () => {
      stop();
      resolve();
    });
  });
}

function visible(host: HTMLElement, label: string) {
  expect(host.textContent).toContain(`${label} Board`);
  expect(host.textContent).toContain(`${label} Thread`);
  expect(host.textContent).toContain('Mira Okabe');
}

function absent(host: HTMLElement, ...labels: string[]) {
  for (const label of labels) {
    expect(host.textContent).not.toContain(`${label} Board`);
    expect(host.textContent).not.toContain(`${label} Thread`);
    expect(host.textContent).not.toContain(`${label} opening text`);
  }
}

test('a transferred public Board and its signed-in reload can share a counter without sharing a caller', async () => {
  await setLocale('en', { reload: false });
  const options = { id: boardA, mode: 'anonymous', session: { state: 'signed-out', csrfToken: null } } as const;
  const server = makeQueryClient(options.session);
  const serverRouter = makeRouter(server, options);
  const { pending: serverLoad } = await noWindowAsync(() => start(() => serverRouter.load()));
  expect(calls).toHaveLength(1);
  await resolveRead(0, 'Transferred public');
  await serverLoad;
  const markup = noWindow(() => renderToString(app(server, serverRouter)));

  const browser = makeQueryClient(options.session);
  const browserRouter = makeRouter(browser, options);
  hydrate(browser, structuredClone(dehydrate(server)));
  const serverMatches = serverRouter.stores.matches.get();
  const serverPage = serverMatches.at(-1)!.loaderData as BoardPageLoadResult;
  // An independent server bundle may already be two allocations ahead of this browser.
  // The browser allocates a local caller for the transfer, then one for the signed-in read.
  const transferred = structuredClone(serverPage);
  transferred.caller.id = serverPage.caller.id.replace(/\d+$/, (count) => String(Number(count) + 2));
  browserRouter.stores.setMatches(
    serverMatches.map((match, index) => ({
      ...match,
      loaderData: index === serverMatches.length - 1 ? transferred : structuredClone(match.loaderData),
    })),
  );
  browserRouter.stores.resolvedLocation.set(browserRouter.stores.location.get());
  const host = window.document.createElement('main') as unknown as HTMLElement;
  host.innerHTML = markup;
  window.document.body.append(host);
  const browserRoot = hydrateRoot(host, app(browser, browserRouter));
  try {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    visible(host, 'Transferred public');
    expect(host.querySelector('[data-slot="create-thread"]')).toBeNull();

    const replaced = resolved(browserRouter);
    await act(async () => {
      browser.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: accountId, csrfToken: 'reader' });
    });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.input.credentialMode).toBe('session');
    await resolveRead(1, 'Admitted owner', undefined, 'published');
    await replaced;
    await act(async () => {
      await Promise.resolve();
    });

    const admitted = browserRouter.stores.matches.get().at(-1)!.loaderData as BoardPageLoadResult;
    expect(admitted.caller.id.match(/\d+$/)?.[0]).toBe(transferred.caller.id.match(/\d+$/)?.[0]);
    expect(admitted.caller.credentialMode).toBe('session');
    expect(admitted.board.visibility).toBe('published');
    expect(admitted.viewer?.participation).toBe('allowed');
    expect(admitted.actions.createThread).toBe('allowed');
    const action = host.querySelector('[data-slot="create-thread"]');
    expect(action?.textContent).toBe('Start a new thread');
    expect(action?.getAttribute('href')).toBe(`/audiences/${boardA}/new`);
  } finally {
    await act(async () => browserRoot.unmount());
    host.remove();
    server.clear();
    browser.clear();
  }
});

test('an anonymous Board recovers after the session changes during a route commit', async () => {
  calls.length = 0;
  await setLocale('en', { reload: false });
  const session = { state: 'signed-out', csrfToken: null } as const;
  const client = makeQueryClient(session);
  const router = makeRouter(client, { id: boardA, mode: 'anonymous', session });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const currentPage = () => router.stores.matches.get().at(-1)?.loaderData as BoardPageLoadResult | undefined;
  try {
    const { pending: initial } = await start(() => router.load());
    await resolveRead(0, 'Initial window');
    await initial;
    await act(async () => root.render(app(client, router)));
    visible(host, 'Initial window');

    let supersededCaller: string | undefined;
    let loadingAtReplacement = false;
    const stop = router.subscribe('onLoad', () => {
      stop();
      loadingAtReplacement = router.state.isLoading;
      supersededCaller = currentPage()?.caller.id;
      // Install the signed-out observation after the next page has finished reading, before it mounts.
      client.setQueryData(sessionQuery.queryKey, { ...session, subject: null });
    });
    const { pending: navigation } = await start(() =>
      router.navigate({ to: '/audiences/$id', params: { id: boardA }, search: { sort: 'hot' } }),
    );
    expect(calls[1]?.input).toEqual({ id: boardA, sort: 'hot', credentialMode: 'anonymous' });
    await resolveRead(1, 'Hot window');
    await act(async () => {
      await navigation;
    });

    expect(loadingAtReplacement).toBe(true);
    expect(supersededCaller).toBeDefined();
    expect(currentPage()?.caller.id).not.toBe(supersededCaller);
    expect(calls).toHaveLength(2);
    visible(host, 'Hot window');
    absent(host, 'Initial window');
  } finally {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
  }
});

test('Complete Board listing page caller lifetime through actual route/query/render composition', async () => {
  calls.length = 0;
  await setLocale('en', { reload: false });

  // The server-produced anonymous page crosses one real render/hydration boundary and remains public.
  const anonymousClient = makeQueryClient({ state: 'signed-out', csrfToken: null });
  const anonymousRouter = makeRouter(anonymousClient, {
    id: boardA,
    mode: 'anonymous',
    session: { state: 'signed-out', csrfToken: null },
  });
  const { pending: anonymousLoad } = await noWindowAsync(() => start(() => anonymousRouter.load()));
  expect(calls).toHaveLength(1);
  expect(calls[0]!.input).toEqual({ id: boardA, credentialMode: 'anonymous' });
  await resolveRead(0, 'Anonymous public');
  await anonymousLoad;

  const anonymousHtml = noWindow(() => renderToString(app(anonymousClient, anonymousRouter)));
  expect(anonymousHtml).toContain('Anonymous public Board');
  expect(anonymousHtml).toContain('Anonymous public Thread');
  const anonymousHost = window.document.createElement('main') as unknown as HTMLElement;
  anonymousHost.innerHTML = anonymousHtml;
  window.document.body.append(anonymousHost);
  let anonymousRoot = hydrateRoot(anonymousHost, app(anonymousClient, anonymousRouter));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Anonymous public');
  await act(async () => anonymousRoot.render(app(anonymousClient, anonymousRouter)));
  visible(anonymousHost, 'Anonymous public');

  expect(anonymousHost.querySelector('[data-slot="create-thread"]')).toBeNull();

  // Hydration discovers the signed-in viewer while router context stays anonymous.
  const privateRefresh = resolved(anonymousRouter);
  await act(async () => {
    anonymousClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: accountId,
      csrfToken: 'original-csrf',
    });
  });
  absent(anonymousHost, 'Anonymous public');
  expect(calls).toHaveLength(2);
  expect(calls[1]!.input).toEqual({ id: boardA, credentialMode: 'session' });
  await resolveRead(1, 'Signed in initial');
  await privateRefresh;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Signed in initial');
  const startThread = anonymousHost.querySelector('[data-slot="create-thread"]');
  expect(startThread?.textContent).toBe('Start a new thread');
  expect(startThread?.getAttribute('href')).toBe('/audiences/' + boardA + '/new');
  expect(anonymousRouter.options.context.credentialMode).toBe('anonymous');

  // A same-account CSRF replacement retires the ready result and its private query entry, then a fresh visit works.
  const replacementDone = resolved(anonymousRouter);
  await act(async () => {
    anonymousClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: accountId,
      csrfToken: 'replacement-csrf',
    });
  });
  absent(anonymousHost, 'Signed in initial');
  expect(calls).toHaveLength(3);
  expect(calls[2]!.input).toEqual({ id: boardA, credentialMode: 'session' });
  const boardPages = anonymousClient.getQueryCache().findAll({ queryKey: ['board-page', boardA] });
  expect(boardPages.filter((query) => query.queryKey[4] === 'session')).toHaveLength(1);
  await resolveRead(2, 'Signed in replacement', 'denied');
  await replacementDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Signed in replacement');
  expect(anonymousHost.querySelector('[data-slot="create-thread"]')).toBeNull();

  // Query cache updates are monotonic across signed-out and away/back batches, even for the same account.
  const signOutDone = resolved(anonymousRouter);
  await act(async () => {
    anonymousClient.setQueryData(sessionQuery.queryKey, { state: 'signed-out', subject: null, csrfToken: null });
  });
  absent(anonymousHost, 'Signed in replacement');
  expect(calls).toHaveLength(3);
  await signOutDone;

  const restoredDone = resolved(anonymousRouter);
  await act(async () => {
    anonymousClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: accountId,
      csrfToken: 'replacement-csrf',
    });
  });
  expect(calls).toHaveLength(4);
  expect(calls[3]!.input.credentialMode).toBe('session');
  await resolveRead(3, 'Signed in after sign out');
  await restoredDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Signed in after sign out');

  const awayBackDone = resolved(anonymousRouter);
  const { notifyManager } = await import('@tanstack/react-query');
  await act(async () => {
    notifyManager.batch(() => {
      anonymousClient.setQueryData(sessionQuery.queryKey, {
        state: 'signed-out',
        subject: null,
        csrfToken: null,
      });
      anonymousClient.setQueryData(sessionQuery.queryKey, {
        state: 'signed-in',
        subject: accountId,
        csrfToken: 'replacement-csrf',
      });
    });
  });
  absent(anonymousHost, 'Signed in after sign out');
  expect(calls).toHaveLength(5);
  await resolveRead(4, 'Signed in after away back');
  await awayBackDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Signed in after away back');

  // Cursor, sort, Board and locale transitions retire the prior page before their deferred reads settle.
  const routeChangeDone = resolved(anonymousRouter);
  const { pending: routeChange } = await start(() =>
    anonymousRouter.navigate({
      to: '/audiences/$id',
      params: { id: boardA },
      search: { cursor: 'native-cursor-2', sort: 'hot' },
    }),
  );
  absent(anonymousHost, 'Signed in after away back');
  expect(calls).toHaveLength(6);
  expect(calls[5]!.input).toEqual({
    id: boardA,
    cursor: 'native-cursor-2',
    sort: 'hot',
    credentialMode: 'session',
  });
  await resolveRead(5, 'Cursor and hot');
  await routeChange;
  await routeChangeDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Cursor and hot');

  const boardChangeDone = resolved(anonymousRouter);
  const { pending: boardChange } = await start(() =>
    anonymousRouter.navigate({
      to: '/audiences/$id',
      params: { id: boardB },
      search: { cursor: 'native-cursor-2', sort: 'hot' },
    }),
  );
  absent(anonymousHost, 'Cursor and hot');
  expect(calls).toHaveLength(7);
  expect(calls[6]!.input.id).toBe(boardB);
  await resolveRead(6, 'Second Board');
  await boardChange;
  await boardChangeDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'Second Board');

  await setLocale('fr', { reload: false });
  const localeDone = resolved(anonymousRouter);
  const { pending: localeLoad } = await start(() => anonymousRouter.invalidate());
  absent(anonymousHost, 'Second Board');
  expect(calls).toHaveLength(8);
  await resolveRead(7, 'French Board visit');
  await localeLoad;
  await localeDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(anonymousHost, 'French Board visit');
  await setLocale('en', { reload: false });

  // A deferred private response that completes after its captured session changes cannot be cached or published.
  const queuedClient = makeQueryClient({ state: 'signed-in', subject: accountId, csrfToken: 'queued-original' });
  const queuedRouter = makeRouter(queuedClient, {
    id: boardA,
    mode: 'session',
    session: { state: 'signed-in', subject: accountId, csrfToken: 'queued-original' },
  });
  const { pending: queuedLoad } = await start(() => queuedRouter.load());
  expect(calls).toHaveLength(9);
  await act(async () => {
    queuedClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: accountId,
      csrfToken: 'queued-replacement',
    });
  });
  await resolveRead(8, 'Obsolete queued result');
  await queuedLoad.catch(() => {});
  expect(queuedClient.getQueryCache().findAll({ queryKey: ['board-page', boardA] })).toHaveLength(0);
  expect(calls).toHaveLength(9);

  // Error retry is tied to the error visit's mounted connection; a current visit can still retry successfully.
  const errorClient = makeQueryClient({ state: 'signed-in', subject: accountId, csrfToken: 'error-original' });
  const errorRouter = makeRouter(errorClient, {
    id: boardA,
    mode: 'session',
    session: { state: 'signed-in', subject: accountId, csrfToken: 'error-original' },
  });
  const errorHost = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(errorHost);
  const { pending: errorFirst } = await start(() => errorRouter.load());
  expect(calls).toHaveLength(10);
  calls[9]!.result.reject(new Error('deferred Board page error'));
  await errorFirst.catch(() => {});
  let errorRoot = createRoot(errorHost);
  await act(async () => errorRoot.render(app(errorClient, errorRouter)));
  const oldRetry = errorHost.querySelector('button');
  expect(oldRetry).not.toBeNull();
  await act(async () => {
    errorClient.setQueryData(sessionQuery.queryKey, {
      state: 'signed-in',
      subject: accountId,
      csrfToken: 'error-replacement',
    });
    oldRetry!.click();
  });
  expect(calls).toHaveLength(10);

  const freshRetryDone = resolved(errorRouter);
  const { pending: freshVisit } = await start(() => errorRouter.invalidate());
  expect(calls).toHaveLength(11);
  calls[10]!.result.reject(new Error('current retry source error'));
  await freshVisit.catch(() => {});
  await act(async () => errorRoot.render(app(errorClient, errorRouter)));
  const currentRetry = errorHost.querySelector('button');
  expect(currentRetry).not.toBeNull();
  const retryVisitDone = resolved(errorRouter);
  await act(async () => currentRetry!.click());
  expect(calls).toHaveLength(12);
  await resolveRead(11, 'Current explicit retry');
  await retryVisitDone;
  await freshRetryDone.catch(() => {});
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(errorHost, 'Current explicit retry');

  // Remounting a retired private loader result cannot revive it; a new loader read supplies the new visit.
  await act(async () => errorRoot.unmount());
  await Promise.resolve();
  errorRoot = createRoot(errorHost);
  const remountDone = resolved(errorRouter);
  await act(async () => errorRoot.render(app(errorClient, errorRouter)));
  absent(errorHost, 'Current explicit retry');
  expect(calls).toHaveLength(13);
  await resolveRead(12, 'Fresh remount');
  await remountDone;
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(errorHost, 'Fresh remount');

  // A ready signed-in route also survives a server render and its matching hydration visit.
  const signedClient = makeQueryClient({ state: 'signed-in', subject: accountId, csrfToken: null });
  const signedRouter = makeRouter(signedClient, {
    id: boardA,
    mode: 'session',
    session: { state: 'signed-in', subject: accountId, csrfToken: null },
  });
  const { pending: signedLoad } = await noWindowAsync(() => start(() => signedRouter.load()));
  expect(calls).toHaveLength(14);
  expect(calls[13]!.input).toEqual({ id: boardA, credentialMode: 'session' });
  await resolveRead(13, 'Signed in server page');
  await signedLoad;
  const signedHtml = noWindow(() => renderToString(app(signedClient, signedRouter)));
  expect(signedHtml).toContain('Signed in server page Board');
  const signedHost = window.document.createElement('main') as unknown as HTMLElement;
  signedHost.innerHTML = signedHtml;
  window.document.body.append(signedHost);
  const signedRoot = hydrateRoot(signedHost, app(signedClient, signedRouter));
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  visible(signedHost, 'Signed in server page');

  await act(async () => {
    anonymousRoot.unmount();
    errorRoot.unmount();
    signedRoot.unmount();
  });
  await Promise.resolve();
  await window.happyDOM.close();
  mock.restore();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

import { openPostPanel } from './support/post-inspection';
import { installDomGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act, StrictMode, useReducer } from 'react';
import { fromPlainText } from '@rezics/document';
import * as start from '../.storybook/react-start';
import type { ThreadReadingPage } from '../src/threads/thread-reading';
import threadRecording from '../src/kernel/recorded/thread.json';
import postsRecording from '../src/kernel/recorded/thread-posts.json';
import accountsRecording from '../src/kernel/recorded/accounts.json';
import boardRecording from '../src/kernel/recorded/board.json';
import realmRecording from '../src/kernel/recorded/board-realm-realm.json';
import { historicalReadEnvelope } from '../src/threads/historical-reader-provenance';
import type { PostHistoryReadData } from '../src/threads/post-history-read';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/threads/thread/private-page-title' });
const canonicalLink = window.document.createElement('link');
canonicalLink.rel = 'canonical';
canonicalLink.href = 'https://site.test/en/threads/example/thread';
window.document.head.append(canonicalLink);
const restoreDomGlobals = installDomGlobals({
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  history: window.history,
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
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  matchMedia: window.matchMedia.bind(window),
  createImageBitmap: async () => ({ width: 1, height: 1, close() {} }),
  scrollTo: () => {},
  IS_REACT_ACT_ENVIRONMENT: true,
});
Object.defineProperty(window, 'scrollTo', { configurable: true, writable: true, value: () => {} });
const elementScroll = window.HTMLElement.prototype as { scrollTo?: (x?: number, y?: number) => void };
if (typeof elementScroll.scrollTo !== 'function') elementScroll.scrollTo = () => {};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const flush = async () => {
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  act(() => undefined);
};

async function until(predicate: () => boolean, label: string, turns = 50) {
  for (let attempt = 0; attempt < turns; attempt++) {
    if (predicate()) return;
    await flush();
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function settleUntil(predicate: () => boolean, turns = 20) {
  for (let attempt = 0; attempt < turns; attempt++) {
    if (predicate()) return true;
    await flush();
  }
  return predicate();
}

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const viewerId = id(1);
const signedIn = (csrfToken: string | null = 'original-csrf') => ({
  state: 'signed-in' as const,
  subject: viewerId,
  csrfToken,
});
const signedOut = { state: 'signed-out' as const, subject: null, csrfToken: null };
const slug = 'private-page-title';
const mediaId = id(40);
const privateAuthor = {
  ...accountsRecording.accounts[0]!,
  id: viewerId,
  displayName: 'Private page author',
  handle: 'private_page_author',
};
const publicAuthor = { ...privateAuthor, id: id(2), displayName: 'Public page author' };

function pageFor(
  threadId: string,
  {
    privateRead = false,
    body = 'Private page body disclosure',
    title = 'Private page title',
  }: { privateRead?: boolean; body?: string; title?: string } = {},
): ThreadReadingPage {
  const recordedPost = structuredClone(postsRecording.posts[0]!);
  const baseBody = fromPlainText(body, 'blocks');
  const document = {
    ...baseBody,
    doc: {
      ...baseBody.doc,
      content: [
        ...(baseBody.doc.content ?? []),
        { type: 'image', attrs: { id: 'private-image-node', src: mediaId, alt: 'Private media disclosure' } },
      ],
    },
  } as typeof baseBody;
  const authorId = privateRead ? viewerId : publicAuthor.id;
  const firstPost = {
    ...recordedPost,
    id: id(41),
    threadId,
    authorId,
    body: document,
    mediaIds: [mediaId],
    revisionId: id(42),
    sha256: 'a'.repeat(64),
    availability: 'available' as const,
  };
  const thread = {
    ...structuredClone(threadRecording.thread),
    id: threadId,
    authorId,
    title,
    subjectIds: [id(43)],
    firstPost,
    reactions: { like: 2 },
  };
  return {
    thread: thread as ThreadReadingPage['thread'],
    board: { ...boardRecording.board, title: 'Private board placement' } as ThreadReadingPage['board'],
    realm: {
      id: realmRecording.realm.realmId,
      title: 'Private realm placement',
      summary: 'Private realm summary',
    },
    posts: { posts: [firstPost], next: null, rankRefreshedAt: null, status: 200 },
    mentions: {},
    documentMedia: {
      kind: 'ready',
      images: [
        {
          id: mediaId,
          containerId: threadId,
          digest: 'b'.repeat(64),
          width: 640,
          height: 480,
          variants: [{ format: 'webp', width: 640, height: 480 }],
          placeholder: null,
          focalPoint: null,
          credit: null,
        },
      ],
      documents: [
        {
          pageIndex: 0,
          postId: firstPost.id,
          threadId,
          revisionId: firstPost.revisionId,
          sha256: firstPost.sha256,
          mediaIds: [mediaId],
        },
      ],
    },
    ...(privateRead ? { viewerId } : {}),
    verification: { sitekey: '', scriptUrl: '' },
    authors: { [authorId]: privateRead ? privateAuthor : publicAuthor },
    subjects: [
      {
        id: id(43),
        types: ['work'],
        label: 'Private subject label',
        labels: { en: 'Private subject label' },
        cover: null,
      },
    ],
    provenanceSubjects: [
      {
        id: id(44),
        types: ['work'],
        label: 'Private provenance label',
        labels: { en: 'Private provenance label' },
        cover: null,
      },
    ],
    now: firstPost.createdAt,
  } as ThreadReadingPage;
}

type ReadData = { id: string; cursor?: string; expectedSlug?: string; credentialMode: 'anonymous' | 'session' };
const pageReads: {
  data: ReadData;
  work: ReturnType<typeof deferred<ThreadReadingPage | { redirect: { id: string; title: string | null } }>>;
}[] = [];
const slugReads: { data: ReadData; work: ReturnType<typeof deferred<{ id: string; title: string | null }>> }[] = [];
const readModule = await import('../src/threads/reads');
// Keep the native reply lock independent of the page and personal read controls.
const replyLock = await import('../src/threads/reply-lock-actions');
spyOn(replyLock, 'readReplyLock').mockResolvedValue({
  state: 'current',
  lock: { reason: null, version: null, canManage: false },
});
const personalReads: {
  data: { id: string; postIds: string[]; readReactions: boolean; readReviewVotes: boolean };
  signal?: AbortSignal;
  work: ReturnType<typeof deferred<Awaited<ReturnType<(typeof readModule)['readThreadPersonal']>>>>;
}[] = [];

const pageReader = spyOn(readModule, 'readThreadPage').mockImplementation(({ data }) => {
  const work = deferred<ThreadReadingPage | { redirect: { id: string; title: string | null } }>();
  pageReads.push({ data: { ...data } as ReadData, work });
  return work.promise as never;
});
const slugReader = spyOn(readModule, 'readThreadSlug').mockImplementation(({ data }) => {
  const work = deferred<{ id: string; title: string | null }>();
  slugReads.push({ data: { ...data } as ReadData, work });
  return work.promise as never;
});
const personalReader = spyOn(readModule, 'readThreadPersonal').mockImplementation(({ data, signal }) => {
  const work = deferred<Awaited<ReturnType<(typeof readModule)['readThreadPersonal']>>>();
  personalReads.push({
    data: {
      id: data.id,
      postIds: [...data.postIds],
      readReactions: data.readReactions,
      readReviewVotes: data.readReviewVotes,
    },
    signal,
    work,
  });
  return work.promise;
});

const { isCancelledError, QueryClient, QueryClientProvider, notifyManager } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { createRoot, hydrateRoot } = await import('react-dom/client');
const { renderToString } = await import('react-dom/server');
const paraglide = await import('../src/paraglide/runtime.js');
const originalGetLocale = paraglide.getLocale;
let testLocale = 'en';
paraglide.overwriteGetLocale(() => testLocale);
function setTestLocale(next: string, options: { reload?: boolean } = { reload: false }) {
  testLocale = next;
  paraglide.setLocale(next, options);
}
const { sessionQuery } = await import('../src/session/query');
const { Route } = await import('../src/routes/threads/$id_.$slug');
const { ThreadPage } = await import('../src/threads/thread-page-view');
const { Route: SlugRoute } = await import('../src/routes/threads/$id');
const { needsThreadReviewVotes, threadPageQuery } = await import('../src/threads/thread-queries');
const { rememberThreadSlug, rememberedThreadSlug } = await import('../src/threads/thread-href');
const { m } = await import('../src/paraglide/messages.js');
const actions = await import('../src/threads/actions');

type Mode = 'anonymous' | 'session';
type Session = ReturnType<typeof signedIn> | typeof signedOut;

async function mountRoute({
  threadId,
  cursor,
  post,
  placeReturn,
  mode = 'anonymous',
  session = signedOut,
  strict = true,
  slugName = slug,
  rememberedTitle,
  seedPage,
}: {
  threadId: string;
  cursor?: string;
  post?: string;
  placeReturn?: string;
  mode?: Mode;
  session?: Session | Promise<Session>;
  strict?: boolean;
  slugName?: string;
  rememberedTitle?: string | null;
  seedPage?: ThreadReadingPage;
}) {
  pageReads.length = 0;
  personalReads.length = 0;
  setTestLocale('en', { reload: false });
  if (rememberedTitle !== undefined) rememberThreadSlug(threadId, rememberedTitle);
  notifyManager.setScheduler((callback) => callback());
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (session instanceof Promise) void client.fetchQuery({ ...sessionQuery, queryFn: () => session });
  else client.setQueryData(sessionQuery.queryKey, session);
  const knownSlug = rememberedThreadSlug(threadId);
  const expectedSlug = knownSlug === slugName ? undefined : slugName;
  if (seedPage) client.setQueryData(threadPageQuery(threadId, cursor, mode, expectedSlug, post).queryKey, seedPage);
  const search = new URLSearchParams();
  if (cursor !== undefined) search.set('cursor', cursor);
  if (post !== undefined) search.set('post', post);
  if (placeReturn) search.set('placeReturn', placeReturn);
  const parent = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: Mode;
  }>()({ component: Outlet });
  let notifyLocale: (() => void) | undefined;
  function LocaleBoundThread() {
    const [, rerender] = useReducer((tick: number) => tick + 1, 0);
    notifyLocale = rerender;
    return <ThreadPage />;
  }
  Route.update({
    component: LocaleBoundThread,
    id: '/threads/$id_/$slug',
    path: '/threads/$id/$slug',
    getParentRoute: () => parent,
  } as never);
  const router = createRouter({
    routeTree: parent.addChildren([Route]),
    context: { queryClient: client, credentialMode: mode },
    history: createMemoryHistory({
      initialEntries: [`/threads/${threadId}/${slugName}${search.size ? `?${search}` : ''}`],
    }),
  });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  let root = createRoot(host);
  let operation: Promise<unknown> = router.load();
  void operation.catch(() => undefined);
  const tree = (provider = client) => (
    <QueryClientProvider client={provider}>
      {strict ? (
        <StrictMode>
          <RouterProvider router={router} />
        </StrictMode>
      ) : (
        <RouterProvider router={router} />
      )}
    </QueryClientProvider>
  );
  await act(async () => {
    root.render(tree());
  });
  await until(() => pageReads.length >= 1, 'the thread page read');
  const settlePage = async (
    index: number,
    result: ThreadReadingPage | { redirect: { id: string; title: string | null } },
  ) => {
    const personalBefore = personalReads.length;
    await act(async () => {
      pageReads[index]!.work.resolve(result);
      await operation.catch(() => undefined);
    });
    if (!(session instanceof Promise) && session.state === 'signed-in' && !('redirect' in result)) {
      await settleUntil(() => personalReads.length > personalBefore);
    } else {
      await flush();
    }
  };
  const settlePersonal = async (
    index: number,
    result: Awaited<ReturnType<(typeof readModule)['readThreadPersonal']>>,
  ) => {
    await act(async () => {
      personalReads[index]!.work.resolve(result);
    });
    await until(() => {
      const read = personalReads[index]!;
      if (read.signal?.aborted) return true;
      const queries = client.getQueryCache().findAll({ queryKey: ['thread-personal', read.data.id] });
      return queries.length === 0 || queries.every((query) => query.state.fetchStatus === 'idle');
    }, 'the personal read to settle');
  };
  const dispose = async () => {
    act(() => root.unmount());
    const close = (router as { dispose?: () => void }).dispose;
    close?.();
    client.clear();
    host.remove();
  };
  return {
    client,
    host,
    router,
    tree,
    settlePage,
    settlePersonal,
    setOperation(value: Promise<unknown>) {
      operation = value;
    },
    async rerender(provider = client, before?: () => void) {
      await act(async () => {
        before?.();
        notifyLocale?.();
        root.render(tree(provider));
      });
    },
    async remount() {
      await act(async () => root.unmount());
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      root = createRoot(host);
      await act(async () => root.render(tree()));
    },
    dispose,
  };
}

function personalFor(threadId: string, postId: string, currentViewer = viewerId) {
  return {
    viewerId: currentViewer,
    reactions: {
      [threadId]: { state: 'ready', value: 'like' },
      [postId]: { state: 'ready', value: 'love' },
    },
    reviewVotes: {},
  } as Awaited<ReturnType<(typeof readModule)['readThreadPersonal']>>;
}

function pageWithReply(threadId: string) {
  const page = pageFor(threadId, { privateRead: true });
  const opening = page.posts.posts[0]!;
  if (opening.availability !== 'available') throw new Error('Expected a readable opening');
  page.posts.posts.push({
    ...opening,
    id: id(45),
    revisionId: id(46),
    parentId: opening.id,
    body: fromPlainText('Private reply body disclosure', 'blocks'),
    mediaIds: [],
  });
  return page;
}

function erasedPageFor(threadId: string, body = 'Erased page body') {
  const page = pageFor(threadId, { privateRead: true, body });
  page.posts.posts = [
    {
      ...page.posts.posts[0]!,
      body: null,
      sha256: null,
      availability: 'erased' as const,
      restorableUntil: new Date(Date.now() + 86_400_000).toISOString(),
    } as ThreadReadingPage['posts']['posts'][number],
  ];
  return page;
}

function expectPrivatePageHidden(host: HTMLElement) {
  for (const text of [
    'Private page body disclosure',
    'Private reply body disclosure',
    'Private page title',
    'Private page author',
    'Private media disclosure',
    mediaId,
    id(42),
    viewerId,
    'Private board placement',
    'Private realm placement',
    'Private realm summary',
    'Private subject label',
    'Private provenance label',
  ])
    expect(host.innerHTML).not.toContain(text);
  expect(host.querySelector('[data-slot="document-image"]')).toBeNull();
}

function threadRefreshButton(host: HTMLElement) {
  return [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === m.thread_post_refresh(),
  );
}

async function enabledSendButton(host: HTMLElement) {
  await until(() => {
    const send = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_write_send(),
    );
    return !!send && !send.disabled;
  }, 'the enabled send control');
  return [...host.querySelectorAll<HTMLButtonElement>('button')].find(
    (button) => button.textContent?.trim() === m.thread_write_send() && !button.disabled,
  )!;
}

async function pauseUnavailableRefresh(
  page: Awaited<ReturnType<typeof mountRoute>>,
  threadId: string,
  seed: ThreadReadingPage,
  withBackgroundRead = false,
) {
  const queryKey = threadPageQuery(threadId, undefined, 'session').queryKey;
  await act(async () => page.client.removeQueries({ queryKey: ['thread-page', threadId] }));
  await act(async () => {
    page.client.setQueryData(queryKey, seed);
  });
  let backgroundRead: Promise<unknown> | undefined;
  if (withBackgroundRead) {
    await act(async () => {
      backgroundRead = page.client
        .fetchQuery({ ...threadPageQuery(threadId, undefined, 'session'), staleTime: 0, retry: false })
        .catch(() => undefined);
      await Promise.resolve();
    });
  }

  const entered = deferred<void>();
  const resume = deferred<void>();
  const originalCancel = page.client.cancelQueries.bind(page.client);
  const cancel = spyOn(page.client, 'cancelQueries').mockImplementation(async (...args) => {
    await originalCancel(...args);
    entered.resolve(undefined);
    await resume.promise;
  });
  await act(async () => {
    const refresh = threadRefreshButton(page.host);
    expect(refresh).toBeDefined();
    refresh!.click();
    await entered.promise;
  });
  return { queryKey, entered, resume, cancel, backgroundRead };
}

afterAll(async () => {
  paraglide.overwriteGetLocale(originalGetLocale);
  pageReader.mockRestore();
  slugReader.mockRestore();
  personalReader.mockRestore();
  notifyManager.setScheduler((callback) => setTimeout(callback, 0));
  try {
    await window.happyDOM.close();
  } finally {
    restoreDomGlobals();
    mock.restore();
  }
});

test('building a child favorites query does not publish a public thread update during render', async () => {
  const { ThreadPageCaller } = await import('../src/threads/thread-page-caller');
  const client = new QueryClient();
  const threadId = id(100);
  const caller = ThreadPageCaller.capture(
    client,
    { id: threadId, locale: paraglide.getLocale(), credentialMode: 'anonymous' },
    undefined,
    ['thread', threadId],
  );
  const listener = mock(() => {});
  const unsubscribe = caller.subscribe(listener);
  try {
    client.getQueryCache().build(client, { queryKey: ['content-favorites', 'states', threadId] });
    expect(listener).not.toHaveBeenCalled();
    client.setQueryData(sessionQuery.queryKey, signedOut);
    expect(listener).toHaveBeenCalled();
    expect(caller.isRetired()).toBe(false);
  } finally {
    unsubscribe();
    caller.retireMounted();
    client.clear();
  }
});

test('the actual route keeps the healthy anonymous page through SSR and a different hydrated QueryClient', async () => {
  const threadId = id(100);
  setTestLocale('en', { reload: false });
  const serverClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  serverClient.setQueryData(sessionQuery.queryKey, signedOut);
  const parent = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: Mode;
  }>()({ component: Outlet });
  Route.update({
    id: '/threads/$id_/$slug',
    path: '/threads/$id/$slug',
    getParentRoute: () => parent,
  } as never);
  const router = createRouter({
    routeTree: parent.addChildren([Route]),
    context: { queryClient: serverClient, credentialMode: 'anonymous' },
    history: createMemoryHistory({ initialEntries: [`/threads/${threadId}/${slug}`] }),
  });
  const operation = router.load();
  void operation.catch(() => undefined);
  await until(() => pageReads.length >= 1, 'the anonymous SSR page read');
  expect(pageReads).toHaveLength(1);
  expect(pageReads[0]!.data).toEqual({ id: threadId, expectedSlug: slug, credentialMode: 'anonymous' });
  pageReads[0]!.work.resolve(pageFor(threadId, { privateRead: false, body: 'Public anonymous page body' }));
  await operation;

  const canonical = window.document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = `https://site.test/en/threads/${threadId}/${slug}`;
  window.document.head.append(canonical);
  const host = window.document.createElement('main') as unknown as HTMLElement;
  host.innerHTML = renderToString(
    <QueryClientProvider client={serverClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  window.document.body.append(host);
  const browserClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  browserClient.setQueryData(sessionQuery.queryKey, signedOut);
  let root: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(
      host,
      <QueryClientProvider client={browserClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
      { onRecoverableError() {} },
    );
    await Promise.resolve();
  });
  expect(host.textContent).toContain('Public anonymous page body');
  expect(pageReads).toHaveLength(1);
  await act(async () => root!.unmount());
  (router as { dispose?: () => void }).dispose?.();
  serverClient.clear();
  browserClient.clear();
  canonical.remove();
  host.remove();
});

test('a private server result is redacted on both sides of hydration when browser cache authority is independent', async () => {
  const threadId = id(102);
  pageReads.length = 0;
  personalReads.length = 0;
  setTestLocale('en', { reload: false });
  const serverClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  serverClient.setQueryData(sessionQuery.queryKey, signedIn());
  const parent = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: Mode;
  }>()({ component: Outlet });
  Route.update({
    id: '/threads/$id_/$slug',
    path: '/threads/$id/$slug',
    getParentRoute: () => parent,
  } as never);
  const router = createRouter({
    routeTree: parent.addChildren([Route]),
    context: { queryClient: serverClient, credentialMode: 'session' },
    history: createMemoryHistory({ initialEntries: [`/threads/${threadId}/${slug}`] }),
  });
  const operation = router.load();
  void operation.catch(() => undefined);
  await until(() => pageReads.length >= 1, 'the private SSR page read');
  expect(pageReads).toHaveLength(1);
  await act(async () => {
    pageReads[0]!.work.resolve(pageFor(threadId, { privateRead: true }));
    await operation;
  });
  const host = window.document.createElement('main') as unknown as HTMLElement;
  host.innerHTML = renderToString(
    <QueryClientProvider client={serverClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  window.document.body.append(host);
  expectPrivatePageHidden(host);
  expect(host.textContent).toContain(m.thread_post_unavailable());

  const browserClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  browserClient.setQueryData(sessionQuery.queryKey, signedIn());
  let root: ReturnType<typeof hydrateRoot>;
  await act(async () => {
    root = hydrateRoot(
      host,
      <QueryClientProvider client={browserClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
      { onRecoverableError() {} },
    );
    await Promise.resolve();
  });
  expectPrivatePageHidden(host);
  expect(pageReads).toHaveLength(1);
  await act(async () => root!.unmount());
  (router as { dispose?: () => void }).dispose?.();
  serverClient.clear();
  browserClient.clear();
  host.remove();
});

test('an original pending private route read cannot publish after same-account credential replacement', async () => {
  const threadId = id(101);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  try {
    expect(pageReads).toHaveLength(1);
    expect(pageReads[0]!.data).toEqual({ id: threadId, expectedSlug: slug, credentialMode: 'session' });
    await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    expect(
      page.client
        .getQueryCache()
        .find({ queryKey: threadPageQuery(threadId, undefined, 'session', slug).queryKey, exact: true }),
    ).toBeUndefined();
    expectPrivatePageHidden(page.host);
    expect(page.host.textContent).toContain(m.error_heading());
    expect(page.host.textContent).not.toContain('TypeError');
  } finally {
    await page.dispose();
  }
});

test('a ready private page and pending personal result retire on readiness loss, sign-out and batched away/back', async () => {
  const replacements: Session[] = [signedIn(null), signedOut, signedIn()];
  for (let index = 0; index < replacements.length; index++) {
    const threadId = id(110 + index);
    const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
    try {
      await page.settlePage(0, pageFor(threadId, { privateRead: true }));
      expect(page.host.textContent).toContain('Private page body disclosure');
      expect(personalReads).toHaveLength(1);
      if (index === 2) {
        await act(async () => {
          page.client.setQueryData(sessionQuery.queryKey, signedOut);
          page.client.setQueryData(sessionQuery.queryKey, signedIn());
        });
      } else {
        await act(async () => page.client.setQueryData(sessionQuery.queryKey, replacements[index]!));
      }
      expectPrivatePageHidden(page.host);
      await page.settlePersonal(0, personalFor(threadId, id(41)));
      expect(
        page.client
          .getQueryCache()
          .find({ queryKey: ['thread-personal', threadId, null, false, true, id(41)], exact: true }),
      ).toBeUndefined();
      expectPrivatePageHidden(page.host);
    } finally {
      await page.dispose();
    }
  }
});

test('signed-in page and bounded personal data compose, including a null-CSRF read-only page', async () => {
  const threadId = id(120);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    expect(page.host.textContent).toContain('Private page body disclosure');
    expect(personalReads).toHaveLength(1);
    expect(personalReads[0]!.data).toEqual({ id: threadId, postIds: [], readReactions: false, readReviewVotes: true });
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    expect(page.host.querySelector('input[name="idempotency_key"]')).not.toBeNull();
    expect(page.host.querySelector('[data-slot="document-body"]')).not.toBeNull();
  } finally {
    await page.dispose();
  }

  const readOnlyId = id(121);
  const readOnly = await mountRoute({ threadId: readOnlyId, mode: 'session', session: signedIn(null) });
  try {
    await readOnly.settlePage(0, pageFor(readOnlyId, { privateRead: false, body: 'Read-only null-CSRF page' }));
    expect(readOnly.host.textContent).toContain('Read-only null-CSRF page');
    expect(readOnly.host.textContent).not.toContain(m.thread_post_unavailable());
    expect(personalReads).toHaveLength(1);
    await readOnly.settlePersonal(0, personalFor(readOnlyId, id(41), null as never));
    expect(readOnly.host.textContent).toContain('Read-only null-CSRF page');
    expect(readOnly.host.querySelector('input[name="idempotency_key"]')).toBeNull();
  } finally {
    await readOnly.dispose();
  }
});

test('a member continues with their current cursor after the public page is replaced', async () => {
  const { authoredReadingPage } = await import('../src/kernel/fake/thread-reading-page');
  const threadId = id(835);
  const session = deferred<Session>();
  const page = await mountRoute({ threadId, session: session.promise });
  const next = () => page.host.querySelector<HTMLAnchorElement>('a[href*="cursor="]');
  try {
    const publicPage = pageFor(threadId);
    publicPage.composed = authoredReadingPage(publicPage.thread);
    publicPage.posts.next = 'public-window';
    await page.settlePage(0, publicPage);
    expect(next()?.getAttribute('href')).toContain('?cursor=public-window');

    await act(async () => session.resolve(signedIn()));
    await until(() => pageReads.length === 2, 'the current account request');
    expect(next()).toBeNull();
    const memberPage = pageFor(threadId, { privateRead: true });
    memberPage.posts.next = 'private+/window=';
    memberPage.composed = authoredReadingPage(memberPage.thread);
    memberPage.composed.viewer = { kind: 'account', id: viewerId };
    await page.settlePage(1, memberPage);
    await until(() => personalReads.length === 1, 'the current account to connect');
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const link = next();
    const href = link?.getAttribute('href');
    expect(href).toBe(`/en/threads/${threadId}/${slug}?cursor=private%2B%2Fwindow%3D`);
    const navigate = spyOn(page.router, 'navigate').mockImplementation(async () => {});
    try {
      await act(async () => link!.click());
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith({ href });
    } finally {
      navigate.mockRestore();
    }
  } finally {
    await page.dispose();
  }
});

test('a public thread rereads reply advice for the signed-in browser viewer', async () => {
  const { authoredReadingPage } = await import('../src/kernel/fake/thread-reading-page');
  const threadId = id(125);
  const session = deferred<Session>();
  const page = await mountRoute({ threadId, mode: 'anonymous', session: session.promise });
  const historyResult = deferred<PostHistoryReadData>();
  const historyReader = spyOn(readModule, 'readPostHistory').mockImplementation(async ({ data }) =>
    historicalReadEnvelope(
      data.binding,
      { credentialMode: 'session', subject: viewerId, complete: true },
      await historyResult.promise,
    ),
  );
  try {
    const publicPage = pageFor(threadId, { body: 'Public page before session preparation' });
    publicPage.composed = authoredReadingPage(publicPage.thread);
    await page.settlePage(0, publicPage);
    expect(page.host.textContent).toContain('Public page before session preparation');
    expect(page.host.querySelector('input[name="idempotency_key"]')).toBeNull();
    const details = await openPostPanel(
      page.host.querySelector('[data-slot="post-reading-frame"]')!,
      m.conversation_post_details(),
    );
    const historyControl = () => details.querySelector<HTMLButtonElement>('button[aria-controls^="post-history-"]');
    expect(historyControl()).toBeNull();
    await act(async () => session.resolve(signedIn()));
    expect(page.host.textContent).toContain('Public page before session preparation');
    await until(() => pageReads.length === 2, 'the account reading page');
    expect(pageReads[1]!.data).toMatchObject({
      id: threadId,
      credentialMode: 'session',
      expectedReaderSubject: viewerId,
    });
    expect(personalReads).toHaveLength(0);

    const post = publicPage.posts.posts[0]!;
    if (post.availability !== 'available') throw new Error('Expected a published Post fixture');
    expect(details.isConnected).toBe(true);
    const control = historyControl()!;
    await act(async () => control.click());
    expect(control.getAttribute('aria-expanded')).toBe('true');
    expect(historyReader).toHaveBeenCalledTimes(1);
    expect(historyReader.mock.calls[0]?.[0]?.data).toMatchObject({ postId: post.id, credentialMode: 'session' });

    await page.settlePage(1, {
      ...publicPage,
      viewerId,
      composed: {
        ...publicPage.composed,
        viewer: { kind: 'account', id: viewerId },
        currentness: { ...publicPage.composed.currentness, actions: 'current' },
        actions: { state: 'current', retryable: false, references: [], reply: { state: 'available' } },
      },
    });
    await until(() => personalReads.length >= 1, 'the personal read after session preparation');
    expect(personalReads).toHaveLength(1);
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    expect(page.host.querySelector('input[name="idempotency_key"]')).not.toBeNull();
    expect(page.host.querySelector<HTMLButtonElement>('[data-slot="thread-reply-entry"]')?.disabled).toBe(false);
    expect(page.host.textContent).toContain('Public page before session preparation');
    expect(pageReads).toHaveLength(2);

    expect(historyControl() === control).toBe(true);
    expect(control.getAttribute('aria-expanded')).toBe('true');
    await act(async () => {
      historyResult.resolve({
        available: true,
        revisions: [{ ...post, revisionId: id(45) }, post],
        next: null,
        authors: {},
        mentions: {},
        subjects: [],
        reviewVotes: {},
        documentMedia: { kind: 'ready', images: new Map() },
        now: publicPage.now,
      });
    });
    const historyPanel = window.document.getElementById(control.getAttribute('aria-controls')!);
    expect(historyPanel?.hidden).toBe(false);
    expect(historyPanel?.querySelectorAll('[data-history-summary]')).toHaveLength(2);
    await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn()));
    expect(control.isConnected).toBe(false);
    expect(document.body.querySelectorAll('[data-history-summary]')).toHaveLength(0);
    expect(historyReader).toHaveBeenCalledTimes(1);
  } finally {
    historyResult.resolve({ available: false });
    historyReader.mockRestore();
    await page.dispose();
  }
});

test('private route data does not cross a QueryClient replacement or an unmount/remount', async () => {
  const threadId = id(126);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const replacementClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  replacementClient.setQueryData(sessionQuery.queryKey, signedIn());
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    expect(personalReads).toHaveLength(1);
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    expect(page.host.textContent).toContain('Private page body disclosure');
    await page.rerender(replacementClient);
    expectPrivatePageHidden(page.host);
    expect(
      page.client
        .getQueryCache()
        .find({ queryKey: threadPageQuery(threadId, undefined, 'session', slug).queryKey, exact: true }),
    ).toBeUndefined();
    await page.remount();
    expectPrivatePageHidden(page.host);
    expect(pageReads).toHaveLength(1);
  } finally {
    replacementClient.clear();
    await page.dispose();
  }
});

test('removing and restoring an equal private cache value does not revive its retired admission', async () => {
  const threadId = id(127);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const queryKey = threadPageQuery(threadId, undefined, 'session', slug).queryKey;
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const original = page.client.getQueryData(queryKey);
    expect(original).toBeDefined();
    await act(async () => {
      page.client.removeQueries({ queryKey, exact: true });
      page.client.setQueryData(queryKey, original);
    });
    expectPrivatePageHidden(page.host);
    expect(page.client.getQueryData(queryKey)).toBe(original);
    expect(pageReads).toHaveLength(1);
  } finally {
    await page.dispose();
  }
});

test('a removed personal result with equal values requires a new admitted bounded personal read', async () => {
  const threadId = id(128);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const queryKey = ['thread-personal', threadId, null, false, true, id(41)] as const;
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const original = page.client.getQueryData(queryKey);
    expect(original).toBeDefined();
    await act(async () => {
      page.client.removeQueries({ queryKey, exact: true });
      page.client.setQueryData(queryKey, original);
    });
    expect(personalReads).toHaveLength(2);
    expect(page.client.getQueryData(queryKey)).toBeUndefined();
    await page.settlePersonal(1, personalFor(threadId, id(41)));
    expect(page.host.querySelector('input[name="idempotency_key"]')).not.toBeNull();
  } finally {
    await page.dispose();
  }
});

test('the reply composer shows the selected post excerpt and author without a profile link', async () => {
  const threadId = id(129);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const { withShelfAdvice } = await import('../src/settings/preferences');
  const preferences = spyOn(await import('../src/settings/actions'), 'readSettingsPage').mockResolvedValue({
    signedIn: true,
    accountId: viewerId,
    securityHref: null,
    preferences: withShelfAdvice({ spoilerLevel: 0, suitability: 'blur', shelf: {}, version: 1 }),
  });
  try {
    // Resolve the real lazy module before the signed read admits the collapsed composer.
    await import('../src/threads/subject-boards/post-editor');
    await page.settlePage(0, pageWithReply(threadId));
    await page.settlePersonal(0, personalFor(threadId, id(45)));
    const composer = page.host.querySelector<HTMLElement>(`section[aria-label="${m.thread_reply_label()}"]`);
    expect(composer?.hidden).toBe(false);
    expect(composer?.getAttribute('aria-hidden')).toBe('true');
    const prepared = composer?.querySelector('[data-editor-surface]');
    expect(prepared?.isConnected).toBe(true);
    expect(preferences).not.toHaveBeenCalled();

    const reply = page.host.querySelector<HTMLButtonElement>(
      `#post-${id(45)} button[aria-label="${m.thread_reply_to_post()}"]`,
    );
    expect(reply?.disabled).toBe(false);
    await act(async () => reply!.click());
    expect(composer?.getAttribute('aria-hidden')).toBe('false');
    const editor = () => page.host.querySelector('#reply .ProseMirror[contenteditable="true"]');
    await until(() => !!editor(), 'the expanded reply editor');
    const active = editor();
    expect(prepared?.contains(active)).toBe(true);
    expect(preferences).toHaveBeenCalledTimes(1);
    const context = composer?.querySelector('[data-slot="reply-context"]');
    expect(context?.textContent).toContain('Private reply body disclosure');
    expect(context?.textContent).toContain(privateAuthor.displayName);
    expect(context?.querySelector('a')?.getAttribute('href')).toBe(`#post-${id(45)}`);
    expect(context?.querySelector('a[href*="/@"]')).toBeNull();

    const minimize = [...composer!.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === m.thread_reply_minimize(),
    );
    await act(async () => minimize!.click());
    expect(composer?.getAttribute('aria-hidden')).toBe('true');
    await act(async () => page.host.querySelector<HTMLButtonElement>('[data-slot="thread-reply-entry"]')!.click());
    expect(composer?.getAttribute('aria-hidden')).toBe('false');
    expect(editor()).toBe(active);
    expect(preferences).toHaveBeenCalledTimes(1);
  } finally {
    preferences.mockRestore();
    await page.dispose();
  }
});

test('cache retirement hides obsolete page disclosure but keeps the dirty reply and its exact uncertain command mounted', async () => {
  const threadId = id(130);
  const commands: { body: unknown; idempotencyKey: string; parentId?: string }[] = [];
  const reply = spyOn(actions, 'replyToThread').mockImplementation(async ({ data }) => {
    commands.push({ body: structuredClone(data.body), idempotencyKey: data.idempotencyKey, parentId: data.parentId });
    return { ok: false as const, reason: 'unavailable' as const } as never;
  });
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  try {
    await page.settlePage(0, pageWithReply(threadId));
    expect(personalReads).toHaveLength(1);
    await page.settlePersonal(0, personalFor(threadId, id(45)));
    const editor = page.host.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
    expect(editor).toBeDefined();
    const replyToPost = page.host.querySelector<HTMLButtonElement>(`button[aria-label="${m.thread_reply_to_post()}"]`);
    expect(replyToPost).toBeDefined();
    await userSession.click(replyToPost!);
    await userSession.click(editor!);
    await userSession.type(editor!, 'A retained reply draft', { skipClick: true });
    await userSession.tab();
    const send = await enabledSendButton(page.host);
    await userSession.click(send);
    expect(commands).toHaveLength(1);
    expect(commands[0]!.parentId).toBe(id(45));
    const retry = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_recovery_retry_original(),
    );
    expect(retry).toBeDefined();
    await userSession.click(retry!);
    expect(commands).toHaveLength(2);
    expect(commands[1]).toEqual(commands[0]);
    const exactKey = commands[0]!.idempotencyKey;
    const replyRegion = page.host.querySelector<HTMLElement>(`section[aria-label="${m.thread_reply_label()}"]`);
    expect(replyRegion).toBeDefined();
    const input = replyRegion!.querySelector<HTMLInputElement>('input[name="idempotency_key"]');
    expect(input?.value).toBe(exactKey);

    await act(async () =>
      page.client.removeQueries({
        queryKey: threadPageQuery(threadId, undefined, 'session', slug).queryKey,
        exact: true,
      }),
    );
    expectPrivatePageHidden(page.host);
    expect(page.host.querySelector(`section[aria-label="${m.thread_reply_label()}"]`)).toBe(replyRegion);
    expect(replyRegion!.hidden).toBe(true);
    expect(replyRegion!.querySelector('.ProseMirror')?.textContent).toContain('A retained reply draft');
    expect(replyRegion!.querySelector<HTMLInputElement>('input[name="idempotency_key"]')?.value).toBe(exactKey);
    expect(page.client.getQueryData(['thread-personal', threadId, null, false, true, id(41), id(45)])).toBeUndefined();

    const editorAfterRetirement = replyRegion!.querySelector('.ProseMirror');
    const refresh = threadRefreshButton(page.host);
    expect(refresh).toBeDefined();
    await act(async () => {
      refresh!.click();
      await Promise.resolve();
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(2);
    await act(async () => {
      pageReads[1]!.work.reject(new Error('refresh unavailable'));
      await pageReads[1]!.work.promise.catch(() => undefined);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expectPrivatePageHidden(page.host);
    expect(page.host.querySelector(`section[aria-label="${m.thread_reply_label()}"]`)).toBe(replyRegion);
    expect(replyRegion!.querySelector('.ProseMirror')).toBe(editorAfterRetirement);
    expect(replyRegion!.querySelector('.ProseMirror')?.textContent).toContain('A retained reply draft');
    expect(replyRegion!.querySelector<HTMLInputElement>('input[name="idempotency_key"]')?.value).toBe(exactKey);
    expect(
      [...page.host.querySelectorAll<HTMLButtonElement>('button')].some(
        (button) => button.textContent?.trim() === m.thread_recovery_retry_original(),
      ),
    ).toBe(true);

    const refreshAfterFailure = threadRefreshButton(page.host);
    expect(refreshAfterFailure).toBeDefined();
    refreshAfterFailure!.focus();
    const focusedBeforeDeparture = window.document.activeElement;
    const pathBeforeDeparture = page.router.state.location.pathname;
    let navigation: Promise<unknown> | undefined;
    await act(async () => {
      navigation = page.router.navigate({
        to: '/threads/$id_/$slug',
        params: { id: id(1300), slug: 'another-private-page' },
      } as never);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(window.document.body.textContent).toContain(m.thread_authoring_leave_pending());
    const stay = [...window.document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_authoring_stay(),
    );
    expect(stay).toBeDefined();
    await userSession.click(stay!);
    await flush();
    void navigation?.catch(() => undefined);
    expect(page.router.state.location.pathname).toBe(pathBeforeDeparture);
    expect(window.document.activeElement).toBe(focusedBeforeDeparture);
    expect(page.host.querySelector(`section[aria-label="${m.thread_reply_label()}"]`)).toBe(replyRegion);
    expect(replyRegion!.querySelector('.ProseMirror')).toBe(editorAfterRetirement);
    expect(replyRegion!.querySelector('.ProseMirror')?.textContent).toContain('A retained reply draft');
    expect(replyRegion!.querySelector<HTMLInputElement>('input[name="idempotency_key"]')?.value).toBe(exactKey);
  } finally {
    reply.mockRestore();
    await page.dispose();
  }
});

test('a fresh member cursor or exact reply mounts its first reading tree only after caller connection', async () => {
  const { ThreadPageCaller } = await import('../src/threads/thread-page-caller');
  const connect = ThreadPageCaller.prototype.connect;
  for (const [index, search] of [{ cursor: 'next-window' }, { post: id(41) }].entries()) {
    const threadId = id(760 + index);
    const page = await mountRoute({ threadId, ...search, mode: 'session', session: signedIn() });
    const initial: boolean[] = [];
    const hook = spyOn(ThreadPageCaller.prototype, 'connect').mockImplementation(function (
      this: InstanceType<typeof ThreadPageCaller>,
      owner: object,
    ) {
      if (this.admission.identity.id === threadId && this.awaitsFirstConnection())
        initial.push(!!page.host.querySelector('[data-slot="thread-reading"]'));
      return connect.call(this, owner);
    });
    try {
      expect(pageReads[0]!.data).toEqual({ id: threadId, ...search, expectedSlug: slug, credentialMode: 'session' });
      await page.settlePage(0, pageFor(threadId, { privateRead: true }));
      expect(initial).toEqual([false]);
      expect(page.host.textContent).toContain('Private page body disclosure');
      expect(pageReads).toHaveLength(1);
      expect(personalReads).toHaveLength(1);
      await page.settlePersonal(0, personalFor(threadId, id(41)));
      const reading = page.host.querySelector('[data-slot="thread-reading"]');
      expect(reading).not.toBeNull();
      await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
      expectPrivatePageHidden(page.host);
      expect(page.host.querySelector('[data-slot="thread-reading"]')).toBe(reading);
    } finally {
      hook.mockRestore();
      await page.dispose();
    }
  }
});

test('a current explicit recovery keeps its cursor and current credentials at the refreshed canonical slug', async () => {
  const threadId = id(140);
  const cursor = 'original-cursor';
  const page = await mountRoute({ threadId, cursor, mode: 'session', session: signedIn() });
  const removal = deferred<void>();
  let restoreRemove: (() => void) | undefined;
  try {
    expect(pageReads[0]!.data).toEqual({ id: threadId, cursor, expectedSlug: slug, credentialMode: 'session' });
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    expect(page.host.textContent).toContain('Private page body disclosure');
    expect(personalReads).toHaveLength(1);
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    await act(async () =>
      page.client.removeQueries({ queryKey: threadPageQuery(threadId, cursor, 'session', slug).queryKey, exact: true }),
    );
    expectPrivatePageHidden(page.host);
    const refresh = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_post_refresh(),
    );
    expect(refresh).toBeDefined();
    const originalRemove = page.client.removeQueries.bind(page.client);
    let removalStarted = false;
    const remove = spyOn(page.client, 'removeQueries').mockImplementation((filters) => {
      if (filters?.queryKey?.[0] !== 'thread-page') return originalRemove(filters);
      removalStarted = true;
      return removal.promise.then(() => originalRemove(filters));
    });
    restoreRemove = () => remove.mockRestore();
    await act(async () => refresh!.click());
    await until(() => removalStarted, 'the owned page removal');
    expect(pageReads).toHaveLength(1);
    await act(async () => {
      removal.resolve(undefined);
      await removal.promise;
    });
    await until(() => pageReads.length === 2, 'the page read after removal settles');
    expect(pageReads).toHaveLength(2);
    expect(pageReads[1]!.data).toEqual({ id: threadId, cursor, credentialMode: 'session' });
    await page.rerender();
    const renamed = pageFor(threadId, { privateRead: true, body: 'Fresh current page body', title: 'Fresh title' });
    await page.settlePage(1, renamed);
    await until(() => pageReads.length === 3, 'the read at the refreshed canonical slug');
    expect(pageReads[2]!.data).toEqual({
      id: threadId,
      cursor,
      expectedSlug: 'fresh-title',
      credentialMode: 'session',
    });
    await page.settlePage(2, renamed);
    expect(page.router.state.location.pathname).toBe(`/threads/${threadId}/fresh-title`);
    expect(page.router.state.location.search).toEqual({ cursor });
    expect(page.host.textContent).toContain('Fresh current page body');
    expect(page.host.textContent).not.toContain(m.thread_post_unavailable());
  } finally {
    removal.resolve(undefined);
    for (const read of pageReads) read.work.resolve(pageFor(threadId, { privateRead: true }));
    restoreRemove?.();
    await page.dispose();
  }
});

test('a provider replacement during cancellation prevents a queued refresh read after an away-and-back transition', async () => {
  const threadId = id(142);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const replacement = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  replacement.setQueryData(sessionQuery.queryKey, signedIn());
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const queryKey = threadPageQuery(threadId, undefined, 'session', slug).queryKey;
    await act(async () => page.client.removeQueries({ queryKey: ['thread-page', threadId] }));
    const originalPath = page.router.state.location.pathname;
    const rememberedBefore = rememberedThreadSlug(threadId);
    const refresh = threadRefreshButton(page.host);
    expect(refresh).toBeDefined();

    await page.rerender(replacement, () => refresh!.click());
    await page.rerender(page.client);
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });

    expect(pageReads).toHaveLength(1);
    expect(page.client.getQueryData(queryKey)).toBeUndefined();
    expect(replacement.getQueryData(queryKey)).toBeUndefined();
    expect(page.router.state.location.pathname).toBe(originalPath);
    expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
  } finally {
    replacement.clear();
    await page.dispose();
  }
});

test('a provider away-and-back while the refresh response is pending cannot publish or remember the old result', async () => {
  const threadId = id(143);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const replacement = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  replacement.setQueryData(sessionQuery.queryKey, signedIn());
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const queryKey = threadPageQuery(threadId, undefined, 'session').queryKey;
    await act(async () => page.client.removeQueries({ queryKey: ['thread-page', threadId] }));
    const originalPath = page.router.state.location.pathname;
    const rememberedBefore = rememberedThreadSlug(threadId);
    const refresh = threadRefreshButton(page.host);
    expect(refresh).toBeDefined();
    await act(async () => {
      refresh!.click();
      await Promise.resolve();
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(2);

    await page.rerender(replacement);
    await page.rerender(page.client);
    await act(async () => {
      pageReads[1]!.work.resolve(
        pageFor(threadId, { privateRead: true, title: 'Obsolete provider title', body: 'Obsolete provider body' }),
      );
      await pageReads[1]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });

    expect(page.client.getQueryData(queryKey)).toBeUndefined();
    expect(replacement.getQueryData(queryKey)).toBeUndefined();
    expect(page.router.state.location.pathname).toBe(originalPath);
    expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
    expect(page.host.textContent).not.toContain('Obsolete provider body');
  } finally {
    replacement.clear();
    await page.dispose();
  }
});

test('session, query, route, locale and mounted connection retirement reject pending refresh results', async () => {
  for (const [index, retirement] of ['session', 'query', 'route', 'locale', 'connection'].entries()) {
    const threadId = id(180 + index);
    const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
    try {
      await page.settlePage(0, pageFor(threadId, { privateRead: true }));
      await page.settlePersonal(0, personalFor(threadId, id(41)));
      const queryKey = threadPageQuery(threadId, undefined, 'session').queryKey;
      await act(async () => page.client.removeQueries({ queryKey: ['thread-page', threadId] }));
      const originalPath = page.router.state.location.pathname;
      const rememberedBefore = rememberedThreadSlug(threadId);
      const refresh = threadRefreshButton(page.host);
      expect(refresh).toBeDefined();
      await act(async () => {
        refresh!.click();
        await Promise.resolve();
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
      expect(pageReads).toHaveLength(2);

      if (retirement === 'session') {
        await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
      } else if (retirement === 'query') {
        await act(async () => page.client.removeQueries({ queryKey, exact: true }));
      } else if (retirement === 'route') {
        const away = page.router.navigate({ href: `/threads/${threadId}/${slug}?cursor=away` });
        page.setOperation(away);
        await until(() => pageReads.length >= 3, 'the away-route page read');
        expect(pageReads).toHaveLength(3);
        await page.settlePage(2, pageFor(threadId, { privateRead: true, body: 'Away route body' }));
        const back = page.router.navigate({ href: `/threads/${threadId}/${slug}` });
        page.setOperation(back);
        await until(() => pageReads.length >= 4, 'the returned-route page read');
        expect(pageReads).toHaveLength(4);
        await page.settlePage(3, pageFor(threadId, { privateRead: true, body: 'Returned route body' }));
      } else if (retirement === 'locale') {
        setTestLocale('zh-Hant', { reload: false });
        await page.rerender();
        setTestLocale('en', { reload: false });
        await page.rerender();
      } else {
        await page.remount();
      }

      await act(async () => {
        pageReads[1]!.work.resolve(
          pageFor(threadId, { privateRead: true, title: 'Retired refresh title', body: 'Retired refresh body' }),
        );
        await pageReads[1]!.work.promise;
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
      if (retirement === 'route') {
        // Session reads keep their expected slug out of the shared slug cache.
        const returnedKey = threadPageQuery(threadId, undefined, 'session', slug).queryKey;
        expect(page.client.getQueryData(queryKey)).toBeUndefined();
        expect(page.client.getQueryData(returnedKey)).toEqual(
          expect.objectContaining({ thread: expect.objectContaining({ title: 'Private page title' }) }),
        );
        expect(page.host.textContent).toContain('Returned route body');
      } else {
        expect(page.client.getQueryData(queryKey)).toBeUndefined();
      }
      expect(page.router.state.location.pathname).toBe(originalPath);
      expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
      expect(page.host.textContent).not.toContain('Retired refresh body');
    } finally {
      setTestLocale('en', { reload: false });
      for (const read of pageReads) read.work.resolve(pageFor(threadId, { privateRead: true }));
      for (const read of personalReads) read.work.resolve(personalFor(threadId, id(41)));
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      await page.dispose();
    }
  }
});

test('a superseding refresh owns the result and the earlier response cannot publish', async () => {
  const threadId = id(186);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    await act(async () => page.client.removeQueries({ queryKey: ['thread-page', threadId] }));
    const queryKey = threadPageQuery(threadId, undefined, 'session').queryKey;
    const refresh = threadRefreshButton(page.host);
    expect(refresh).toBeDefined();

    await act(async () => {
      refresh!.click();
      await Promise.resolve();
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(2);
    await act(async () => {
      threadRefreshButton(page.host)!.click();
      await Promise.resolve();
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    await until(() => pageReads.length >= 3, 'the superseding page read');
    expect(pageReads).toHaveLength(3);

    await act(async () => {
      pageReads[1]!.work.resolve(
        pageFor(threadId, { privateRead: true, title: 'Superseded refresh title', body: 'Superseded refresh body' }),
      );
      await pageReads[1]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(page.client.getQueryData(queryKey)).toBeUndefined();
    expect(page.host.textContent).not.toContain('Superseded refresh body');
    expect(rememberedThreadSlug(threadId)).toBeUndefined();

    await act(async () => {
      pageReads[2]!.work.resolve(pageFor(threadId, { privateRead: true, body: 'Superseding refresh body' }));
      await pageReads[2]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    if (personalReads.length > 1) await page.settlePersonal(1, personalFor(threadId, id(41)));
    expect(page.host.textContent).toContain('Superseding refresh body');
    expect(page.host.textContent).not.toContain('Superseded refresh body');
    expect(page.client.getQueryData(queryKey)).toEqual(
      expect.objectContaining({ thread: expect.objectContaining({ title: 'Private page title' }) }),
    );
  } finally {
    for (const read of pageReads) read.work.resolve(pageFor(threadId, { privateRead: true }));
    for (const read of personalReads) read.work.resolve(personalFor(threadId, id(41)));
    await page.dispose();
  }
});

test('the actual loader discards an unmarked private cache before its single bounded read', async () => {
  const threadId = id(241);
  const unstamped = pageFor(threadId, { privateRead: true, body: 'Unstamped private cache body' });
  const key = threadPageQuery(threadId, undefined, 'session', slug).queryKey;
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn(), seedPage: unstamped });
  try {
    expect(pageReads).toHaveLength(1);
    expect(pageReads[0]!.data).toEqual({ id: threadId, expectedSlug: slug, credentialMode: 'session' });
    expect(page.client.getQueryData(key)).toBeUndefined();
    expect(page.host.textContent).not.toContain('Unstamped private cache body');

    const fresh = pageFor(threadId, { privateRead: true, body: 'Fresh page after private discard' });
    await page.settlePage(0, fresh);
    expect(pageReads).toHaveLength(1);
    expect(page.host.textContent).toContain('Fresh page after private discard');
    expect(page.client.getQueryData(key)).not.toBe(unstamped);
  } finally {
    await page.dispose();
  }
});

test('the actual same-client loader discards private data when locale changes without changing the query key', async () => {
  const threadId = id(242);
  const page = await mountRoute({
    threadId,
    mode: 'session',
    session: signedIn(),
    rememberedTitle: 'Private page title',
  });
  const key = threadPageQuery(threadId, undefined, 'session').queryKey;
  let reload: Promise<unknown> | undefined;
  try {
    expect(pageReads[0]!.data).toEqual({ id: threadId, credentialMode: 'session' });
    await page.settlePage(0, pageFor(threadId, { privateRead: true, body: 'English private locale body' }));
    const originalQuery = page.client.getQueryCache().find({ queryKey: key, exact: true });
    expect(originalQuery?.state.data).toBeDefined();

    await act(async () => {
      setTestLocale('zh-Hant', { reload: false });
      reload = page.router.invalidate();
      page.setOperation(reload);
    });
    await until(() => pageReads.length >= 2, 'the locale-change page read');
    expect(pageReads).toHaveLength(2);
    expect(pageReads[1]!.data).toEqual({ id: threadId, credentialMode: 'session' });
    const currentQuery = page.client.getQueryCache().find({ queryKey: key, exact: true });
    expect(currentQuery).toBeDefined();
    expect(currentQuery).not.toBe(originalQuery);
    expect(page.client.getQueryData(key)).toBeUndefined();

    const current = pageFor(threadId, { privateRead: true, body: 'Current locale private body' });
    await page.settlePage(1, current);
    expect(pageReads).toHaveLength(2);
    expect(page.host.textContent).toContain('Current locale private body');
    expect(page.client.getQueryData(key)).not.toBe(originalQuery?.state.data);
  } finally {
    if (pageReads[1]) pageReads[1]!.work.resolve(pageFor(threadId, { privateRead: true }));
    setTestLocale('en', { reload: false });
    if (reload) await reload.catch(() => undefined);
    await page.dispose();
  }
});

test('remembered-slug ordinary refreshes stay healthy across repeated same-key cancellation and removal', async () => {
  const threadId = id(243);
  const restore = spyOn(actions, 'restorePost').mockImplementation(async () => ({ ok: true }) as never);
  const page = await mountRoute({
    threadId,
    mode: 'session',
    session: signedIn(),
    rememberedTitle: 'Private page title',
  });
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  let backgroundRead: Promise<unknown> | undefined;
  try {
    expect(pageReads[0]!.data).toEqual({ id: threadId, credentialMode: 'session' });
    await page.settlePage(0, erasedPageFor(threadId, 'Initial erased page'));
    if (personalReads.length) await page.settlePersonal(0, personalFor(threadId, id(41)));

    await until(
      () =>
        [...page.host.querySelectorAll<HTMLButtonElement>('button')].some(
          (button) => button.textContent?.trim() === m.thread_post_restore(),
        ),
      'the restore control',
    );
    const firstRestore = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_post_restore(),
    );
    expect(firstRestore).toBeDefined();
    await act(async () => {
      await userSession.click(firstRestore!);
      await Promise.resolve();
    });
    expect(restore).toHaveBeenCalledTimes(1);
    expect(pageReads).toHaveLength(2);
    expect(pageReads[1]!.data).toEqual({ id: threadId, credentialMode: 'session' });
    await act(async () => {
      pageReads[1]!.work.resolve(erasedPageFor(threadId, 'First ordinary refresh'));
      await pageReads[1]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    if (personalReads.length > 1) await page.settlePersonal(1, personalFor(threadId, id(41)));

    await act(async () => {
      backgroundRead = page.client
        .fetchQuery({ ...threadPageQuery(threadId, undefined, 'session'), staleTime: 0, retry: false })
        .catch(() => undefined);
      await Promise.resolve();
    });
    expect(pageReads).toHaveLength(3);
    const secondRestore = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_post_restore(),
    );
    expect(secondRestore).toBeDefined();
    await act(async () => {
      await userSession.click(secondRestore!);
      await Promise.resolve();
    });
    expect(restore).toHaveBeenCalledTimes(2);
    expect(pageReads).toHaveLength(4);
    expect(pageReads[3]!.data).toEqual({ id: threadId, credentialMode: 'session' });

    await act(async () => {
      pageReads[2]!.work.resolve(pageFor(threadId, { privateRead: true, body: 'Cancelled same-key fetch' }));
      await pageReads[2]!.work.promise;
      await backgroundRead;
      pageReads[3]!.work.resolve(pageFor(threadId, { privateRead: true, body: 'Second healthy ordinary refresh' }));
      await pageReads[3]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    if (personalReads.length > 2) await page.settlePersonal(2, personalFor(threadId, id(41)));
    expect(pageReads).toHaveLength(4);
    expect(page.host.textContent).toContain('Second healthy ordinary refresh');
    expect(page.host.textContent).not.toContain('Cancelled same-key fetch');
    expect(page.host.textContent).not.toContain(m.thread_post_unavailable());
    expect(rememberedThreadSlug(threadId)).toBe('private-page-title');
  } finally {
    if (pageReads[2]) pageReads[2]!.work.resolve(pageFor(threadId, { privateRead: true }));
    if (pageReads[3]) pageReads[3]!.work.resolve(pageFor(threadId, { privateRead: true }));
    await backgroundRead;
    restore.mockRestore();
    await page.dispose();
  }
});

test('a successful unavailable recovery can be followed by an ordinary refresh', async () => {
  const threadId = id(244);
  const restore = spyOn(actions, 'restorePost').mockImplementation(async () => ({ ok: true }) as never);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  let resume: ReturnType<typeof deferred<void>> | undefined;
  let restoreCancel: (() => void) | undefined;
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const paused = await pauseUnavailableRefresh(page, threadId, pageFor(threadId, { privateRead: true }));
    resume = paused.resume;
    restoreCancel = () => paused.cancel.mockRestore();
    await act(async () => {
      paused.resume.resolve(undefined);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(2);
    expect(pageReads[1]!.data).toEqual({ id: threadId, credentialMode: 'session' });

    await act(async () => {
      pageReads[1]!.work.resolve(erasedPageFor(threadId, 'Recovered erased page'));
      await pageReads[1]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    const restoreButton = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_post_restore(),
    );
    expect(restoreButton).toBeDefined();
    await act(async () => {
      await userSession.click(restoreButton!);
      await Promise.resolve();
    });
    expect(restore).toHaveBeenCalledTimes(1);
    expect(pageReads).toHaveLength(3);
    expect(pageReads[2]!.data).toEqual({ id: threadId, credentialMode: 'session' });
    await act(async () => {
      pageReads[2]!.work.resolve(pageFor(threadId, { privateRead: true, body: 'Ordinary refresh after recovery' }));
      await pageReads[2]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(page.host.textContent).toContain('Ordinary refresh after recovery');
    expect(page.host.textContent).not.toContain(m.thread_post_unavailable());
  } finally {
    resume?.resolve(undefined);
    restoreCancel?.();
    for (const read of pageReads) read.work.resolve(pageFor(threadId, { privateRead: true }));
    restore.mockRestore();
    await page.dispose();
  }
});

test('a healthy restore refresh survives its own cancellation and removal of the page cache', async () => {
  const threadId = id(145);
  const restore = spyOn(actions, 'restorePost').mockImplementation(async () => ({ ok: true }) as never);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  try {
    const fixture = pageFor(threadId, { privateRead: true });
    const erased = {
      ...fixture.posts.posts[0]!,
      body: null,
      sha256: null,
      availability: 'erased' as const,
      restorableUntil: new Date(Date.now() + 86_400_000).toISOString(),
    } as ThreadReadingPage['posts']['posts'][number];
    fixture.posts.posts = [erased];
    await page.settlePage(0, fixture);
    await page.settlePersonal(0, personalFor(threadId, id(41)));

    const backgroundQuery = threadPageQuery(threadId, undefined, 'session', slug);
    const backgroundRead = page.client
      .fetchQuery({ ...backgroundQuery, staleTime: 0, retry: false })
      .catch((error: unknown) => error);
    await act(async () => {
      await Promise.resolve();
    });
    expect(pageReads).toHaveLength(2);

    const restoreButton = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_post_restore(),
    );
    expect(restoreButton).toBeDefined();
    await act(async () => {
      await userSession.click(restoreButton!);
      await Promise.resolve();
    });
    expect(restore).toHaveBeenCalledTimes(1);
    expect(pageReads).toHaveLength(3);
    expect(pageReads[2]!.data).toEqual({ id: threadId, credentialMode: 'session' });

    await act(async () => {
      pageReads[1]!.work.resolve(pageFor(threadId, { privateRead: true, body: 'Cancelled background result' }));
      expect(isCancelledError(await backgroundRead)).toBe(true);
      await Promise.resolve();
    });
    await act(async () => {
      pageReads[2]!.work.resolve(pageFor(threadId, { privateRead: true, body: 'Healthy refreshed page' }));
      await pageReads[2]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    if (personalReads.length > 1) await page.settlePersonal(1, personalFor(threadId, id(41)));
    expect(page.host.textContent).toContain('Healthy refreshed page');
    expect(page.host.textContent).not.toContain('Cancelled background result');
    expect(page.client.getQueryData(threadPageQuery(threadId, undefined, 'session').queryKey)).toEqual(
      expect.objectContaining({ thread: expect.objectContaining({ title: 'Private page title' }) }),
    );
  } finally {
    restore.mockRestore();
    await page.dispose();
  }
});

test('external distinct and structurally shared successes retire cancellation-await recovery and retain the successor', async () => {
  for (const [index, replacementKind] of ['distinct', 'equal-shared'].entries()) {
    const threadId = id(190 + index);
    const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
    const seed = pageFor(threadId, { privateRead: true, body: 'Seeded successor page' });
    let resume: ReturnType<typeof deferred<void>> | undefined;
    let restoreCancel: (() => void) | undefined;
    let restoreRemove: (() => void) | undefined;
    let cancelledBackgroundRead: Promise<unknown> | undefined;
    const removalsAfterExternalSuccess: string[] = [];
    let externalSuccessStarted = false;
    try {
      await page.settlePage(0, pageFor(threadId, { privateRead: true }));
      await page.settlePersonal(0, personalFor(threadId, id(41)));
      const cancellation = await pauseUnavailableRefresh(page, threadId, seed, true);
      resume = cancellation.resume;
      cancelledBackgroundRead = cancellation.backgroundRead;
      restoreCancel = () => cancellation.cancel.mockRestore();
      const originalRemove = page.client.removeQueries.bind(page.client);
      const remove = spyOn(page.client, 'removeQueries').mockImplementation((filters) => {
        if (externalSuccessStarted && filters?.queryKey?.[0] === 'thread-page')
          removalsAfterExternalSuccess.push(JSON.stringify(filters.queryKey));
        return originalRemove(filters);
      });
      restoreRemove = () => remove.mockRestore();

      const rememberedBefore = rememberedThreadSlug(threadId);
      const pathBefore = page.router.state.location.pathname;
      const key = cancellation.queryKey;
      const seedValue = page.client.getQueryData(key);
      expect(seedValue).toBe(seed);
      const external =
        replacementKind === 'equal-shared'
          ? structuredClone(seed)
          : pageFor(threadId, {
              privateRead: true,
              title: 'External successor title',
              body: 'External successor body',
            });
      externalSuccessStarted = true;
      await act(async () => {
        page.client.setQueryData(key, external);
      });
      const successor = page.client.getQueryData(key);
      if (replacementKind === 'equal-shared') expect(successor).toBe(seed);
      else expect(successor).toBe(external);

      await act(async () => {
        cancellation.resume.resolve(undefined);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });

      expect(pageReads).toHaveLength(2);
      expect(page.client.getQueryData(key)).toBe(successor);
      expect(removalsAfterExternalSuccess).toEqual([]);
      expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
      expect(page.router.state.location.pathname).toBe(pathBefore);
      expectPrivatePageHidden(page.host);
    } finally {
      resume?.resolve(undefined);
      if (pageReads[1]) pageReads[1].work.resolve(pageFor(threadId, { privateRead: true }));
      await cancelledBackgroundRead?.catch(() => undefined);
      restoreCancel?.();
      restoreRemove?.();
      await page.dispose();
    }
  }
});

test('external page and session cache transitions retire a queued recovery before its next read', async () => {
  const transitions = [
    'query-remove',
    'query-recreate',
    'query-error',
    'query-setState',
    'session-success',
    'session-error',
    'session-remove',
    'session-aba',
  ] as const;
  for (const [index, transition] of transitions.entries()) {
    const threadId = id(200 + index);
    const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
    let resume: ReturnType<typeof deferred<void>> | undefined;
    let restoreCancel: (() => void) | undefined;
    try {
      await page.settlePage(0, pageFor(threadId, { privateRead: true }));
      await page.settlePersonal(0, personalFor(threadId, id(41)));
      const cancellation = await pauseUnavailableRefresh(
        page,
        threadId,
        pageFor(threadId, { privateRead: true, body: 'Cancellation transition seed' }),
      );
      resume = cancellation.resume;
      restoreCancel = () => cancellation.cancel.mockRestore();
      const pathBefore = page.router.state.location.pathname;
      const rememberedBefore = rememberedThreadSlug(threadId);

      if (transition === 'query-remove') {
        await act(async () => page.client.removeQueries({ queryKey: cancellation.queryKey, exact: true }));
      } else if (transition === 'query-recreate') {
        await act(async () => {
          page.client.removeQueries({ queryKey: cancellation.queryKey, exact: true });
          page.client.setQueryData(
            cancellation.queryKey,
            pageFor(threadId, { privateRead: true, body: 'Recreated external page' }),
          );
        });
      } else if (transition === 'query-error') {
        await act(async () => {
          await page.client
            .fetchQuery({
              queryKey: cancellation.queryKey,
              queryFn: async () => {
                throw new Error('external page query error');
              },
              retry: false,
              staleTime: 0,
            })
            .catch(() => undefined);
        });
      } else if (transition === 'query-setState') {
        const query = page.client.getQueryCache().find({ queryKey: cancellation.queryKey, exact: true });
        expect(query).toBeDefined();
        await act(async () => query!.setState({ isInvalidated: true }));
      } else if (transition === 'session-success') {
        await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
      } else if (transition === 'session-error') {
        await act(async () => {
          await page.client
            .fetchQuery({
              ...sessionQuery,
              queryFn: async () => {
                throw new Error('external session query error');
              },
              retry: false,
              staleTime: 0,
            })
            .catch(() => undefined);
        });
      } else if (transition === 'session-remove') {
        await act(async () => page.client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true }));
      } else {
        await act(async () => {
          page.client.setQueryData(sessionQuery.queryKey, signedOut);
          page.client.setQueryData(sessionQuery.queryKey, signedIn());
        });
      }

      await act(async () => {
        cancellation.resume.resolve(undefined);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
      expect(pageReads).toHaveLength(1);
      expect(page.router.state.location.pathname).toBe(pathBefore);
      expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
      expectPrivatePageHidden(page.host);
    } finally {
      resume?.resolve(undefined);
      restoreCancel?.();
      if (pageReads[1]) pageReads[1]!.work.resolve(pageFor(threadId, { privateRead: true }));
      await page.dispose();
    }
  }
});

test('response-window removal, recreation, error and setState preserve the successor and reject the late read', async () => {
  for (const [index, transition] of ['remove', 'recreate', 'error', 'setState'].entries()) {
    const threadId = id(250 + index);
    const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
    let resume: ReturnType<typeof deferred<void>> | undefined;
    let restoreCancel: (() => void) | undefined;
    try {
      await page.settlePage(0, pageFor(threadId, { privateRead: true }));
      await page.settlePersonal(0, personalFor(threadId, id(41)));
      const cancellation = await pauseUnavailableRefresh(
        page,
        threadId,
        pageFor(threadId, { privateRead: true, body: 'Response-window transition seed' }),
      );
      resume = cancellation.resume;
      restoreCancel = () => cancellation.cancel.mockRestore();
      await act(async () => {
        cancellation.resume.resolve(undefined);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
      expect(pageReads).toHaveLength(2);

      const query = page.client.getQueryCache().find({ queryKey: cancellation.queryKey, exact: true });
      expect(query).toBeDefined();
      let successorQuery = query;
      let successorData: unknown;
      if (transition === 'remove') {
        await act(async () => page.client.removeQueries({ queryKey: cancellation.queryKey, exact: true }));
        successorQuery = undefined;
      } else if (transition === 'recreate') {
        successorData = pageFor(threadId, { privateRead: true, body: 'Response-window recreated successor' });
        await act(async () => {
          page.client.removeQueries({ queryKey: cancellation.queryKey, exact: true });
          page.client.setQueryData(cancellation.queryKey, successorData);
        });
        successorQuery = page.client.getQueryCache().find({ queryKey: cancellation.queryKey, exact: true });
        successorData = page.client.getQueryData(cancellation.queryKey);
        expect(successorQuery).not.toBe(query);
      } else if (transition === 'error') {
        successorData = pageFor(threadId, { privateRead: true, body: 'Response-window error successor' });
        await act(async () => {
          await page.client.cancelQueries({ queryKey: cancellation.queryKey, exact: true });
          page.client.setQueryData(cancellation.queryKey, successorData);
          await new Promise((resolve) => window.setTimeout(resolve, 0));
        });
        await act(async () => {
          await page.client
            .fetchQuery({
              ...threadPageQuery(threadId, undefined, 'session'),
              queryFn: async () => {
                throw new Error('external response-window query error');
              },
              retry: false,
              staleTime: 0,
            })
            .catch(() => undefined);
        });
        successorQuery = page.client.getQueryCache().find({ queryKey: cancellation.queryKey, exact: true });
        successorData = page.client.getQueryData(cancellation.queryKey);
        expect(successorQuery?.state.status).toBe('error');
      } else {
        await act(async () => query!.setState({ isInvalidated: true }));
        successorData = query!.state.data;
        expect(query!.state.isInvalidated).toBe(true);
      }

      await act(async () => {
        pageReads[1]!.work.resolve(
          pageFor(threadId, { privateRead: true, body: 'Retired response after external transition' }),
        );
        await pageReads[1]!.work.promise;
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      });
      expect(pageReads).toHaveLength(2);
      expect(page.client.getQueryCache().find({ queryKey: cancellation.queryKey, exact: true })).toBe(successorQuery);
      if (transition === 'recreate') expect(page.client.getQueryData(cancellation.queryKey)).toBe(successorData);
      if (transition === 'error') {
        expect(page.client.getQueryData(cancellation.queryKey)).toBe(successorData);
        expect(successorQuery?.state.status).toBe('error');
      }
      if (transition === 'setState') expect(query!.state.isInvalidated).toBe(true);
      expect(page.host.textContent).not.toContain('Retired response after external transition');
      expectPrivatePageHidden(page.host);
    } finally {
      resume?.resolve(undefined);
      restoreCancel?.();
      if (pageReads[1]) pageReads[1]!.work.resolve(pageFor(threadId, { privateRead: true }));
      await page.dispose();
    }
  }
});

test('a nested default-shared success during the response notification retires the owned result', async () => {
  const threadId = id(254);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  let resume: ReturnType<typeof deferred<void>> | undefined;
  let restoreCancel: (() => void) | undefined;
  let removeNested: (() => void) | undefined;
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const cancellation = await pauseUnavailableRefresh(
      page,
      threadId,
      pageFor(threadId, { privateRead: true, body: 'Nested notification seed' }),
    );
    resume = cancellation.resume;
    restoreCancel = () => cancellation.cancel.mockRestore();
    const pathBefore = page.router.state.location.pathname;
    const rememberedBefore = rememberedThreadSlug(threadId);
    await act(async () => {
      cancellation.resume.resolve(undefined);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(2);

    let nested = false;
    let committedBeforeExternal: unknown;
    let sharedSuccessor: unknown;
    removeNested = page.client.getQueryCache().subscribe((event) => {
      if (
        nested ||
        event.type !== 'updated' ||
        event.action?.type !== 'success' ||
        event.action.manual === true ||
        JSON.stringify(event.query.queryKey) !== JSON.stringify(cancellation.queryKey)
      )
        return;
      nested = true;
      committedBeforeExternal = page.client.getQueryData(cancellation.queryKey);
      event.query.setData(structuredClone(committedBeforeExternal), { manual: false });
      sharedSuccessor = page.client.getQueryData(cancellation.queryKey);
    });

    await act(async () => {
      pageReads[1]!.work.resolve(
        pageFor(threadId, { privateRead: true, body: 'Owned response before nested replacement' }),
      );
      await pageReads[1]!.work.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(nested).toBe(true);
    expect(committedBeforeExternal).toBeDefined();
    expect(sharedSuccessor).toBe(committedBeforeExternal);
    expect(page.client.getQueryData(cancellation.queryKey)).toBe(sharedSuccessor);
    expect(page.host.textContent).not.toContain('Owned response before nested replacement');
    expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
    expect(page.router.state.location.pathname).toBe(pathBefore);
    expectPrivatePageHidden(page.host);
  } finally {
    resume?.resolve(undefined);
    if (pageReads[1]) pageReads[1]!.work.resolve(pageFor(threadId, { privateRead: true }));
    removeNested?.();
    restoreCancel?.();
    await page.dispose();
  }
});

test('an external page success during the refresh response await prevents stale cache and page publication', async () => {
  const threadId = id(220);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  let resume: ReturnType<typeof deferred<void>> | undefined;
  let restoreCancel: (() => void) | undefined;
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const cancellation = await pauseUnavailableRefresh(
      page,
      threadId,
      pageFor(threadId, { privateRead: true, body: 'Response successor seed' }),
    );
    resume = cancellation.resume;
    restoreCancel = () => cancellation.cancel.mockRestore();
    const pathBefore = page.router.state.location.pathname;
    const rememberedBefore = rememberedThreadSlug(threadId);

    await act(async () => {
      cancellation.resume.resolve(undefined);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(2);

    const external = pageFor(threadId, {
      privateRead: true,
      title: 'Response successor title',
      body: 'Response successor body',
    });
    await act(async () => {
      page.client.setQueryData(cancellation.queryKey, external);
    });
    expect(page.client.getQueryData(cancellation.queryKey)).toBe(external);
    await act(async () => {
      pageReads[1]!.work.resolve(
        pageFor(threadId, { privateRead: true, title: 'Stale response title', body: 'Stale response body' }),
      );
      await pageReads[1]!.work.promise.catch(() => undefined);
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });

    expect(pageReads).toHaveLength(2);
    expect(page.client.getQueryData(cancellation.queryKey)).toBe(external);
    expect(page.host.textContent).not.toContain('Stale response body');
    expect(rememberedThreadSlug(threadId)).toBe(rememberedBefore);
    expect(page.router.state.location.pathname).toBe(pathBefore);
  } finally {
    resume?.resolve(undefined);
    restoreCancel?.();
    await page.dispose();
  }
});

test('a new window starts with its own personal target even when its width is unchanged', async () => {
  const threadId = id(838);
  const withReply = (reply: string) => {
    const value = pageFor(threadId, { privateRead: true });
    const row = {
      ...value.posts.posts[0]!,
      id: reply,
      revisionId: reply === id(839) ? id(841) : id(842),
      parentId: value.thread.firstPost.id,
      mediaIds: [],
      body: fromPlainText('Reply in current window', 'blocks'),
    } as ThreadReadingPage['posts']['posts'][number];
    value.posts.posts = [...value.posts.posts, row];
    return value;
  };
  const page = await mountRoute({ threadId, cursor: 'first-cursor', mode: 'session', session: signedIn() });
  const targets: unknown[][] = [];
  const stop = page.client.getQueryCache().subscribe((event) => {
    if (event.type !== 'added') return;
    const key = event.query.queryKey;
    if (key[0] === 'thread-personal' && key[1] === threadId && key[2] === 'next-cursor') targets.push(key.slice(5));
  });
  try {
    await page.settlePage(0, withReply(id(839)));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const next = page.router.navigate({ href: `/threads/${threadId}/${slug}?cursor=next-cursor` });
    page.setOperation(next);
    await until(() => pageReads.length === 2, 'the second window');
    expectPrivatePageHidden(page.host);
    await page.settlePage(1, withReply(id(840)));
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) expect(target).toEqual([id(41), id(840)]);
    expect(personalReads).toHaveLength(2);
    expect(personalReads[1]!.signal?.aborted).toBe(false);
    await page.settlePersonal(1, personalFor(threadId, id(41)));
    await page.rerender();
    expect(personalReads).toHaveLength(2);
    expect(page.host.querySelector('#post-' + id(839))).toBeNull();
    expect(page.host.querySelector('#post-' + id(840))).not.toBeNull();
  } finally {
    stop();
    await page.dispose();
  }
});

test('cursor and locale changes retire the original mounted route before its old page can be reused', async () => {
  const threadId = id(150);
  const page = await mountRoute({ threadId, cursor: 'first-cursor', mode: 'session', session: signedIn() });
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    expect(page.host.textContent).toContain('Private page body disclosure');
    expect(personalReads).toHaveLength(1);
    const oldPersonalSignal = personalReads[0]!.signal;
    const oldPersonalKey = ['thread-personal', threadId, 'first-cursor', false, true, id(41)] as const;
    const nextCursorNavigation = page.router.navigate({ href: `/threads/${threadId}/${slug}?cursor=next-cursor` });
    page.setOperation(nextCursorNavigation);
    await until(() => pageReads.length >= 2, 'the next-cursor page read');
    expect(pageReads).toHaveLength(2);
    expect(pageReads[1]!.data).toEqual({
      id: threadId,
      cursor: 'next-cursor',
      expectedSlug: slug,
      credentialMode: 'session',
    });
    expectPrivatePageHidden(page.host);
    await page.settlePage(1, pageFor(threadId, { privateRead: true, body: 'Second page body' }));
    expect(personalReads).toHaveLength(2);
    expect(oldPersonalSignal?.aborted).toBe(true);
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    expect(page.client.getQueryData(oldPersonalKey)).toBeUndefined();
    await page.settlePersonal(1, personalFor(threadId, id(41)));
    expect(page.host.textContent).toContain('Second page body');
    expect(page.host.textContent).not.toContain('Private page body disclosure');

    const nextThreadId = id(151);
    const nextSlug = 'next-thread-title';
    const nextThreadNavigation = page.router.navigate({ href: `/threads/${nextThreadId}/${nextSlug}` });
    page.setOperation(nextThreadNavigation);
    await until(() => pageReads.length >= 3, 'the next-thread page read');
    expect(pageReads).toHaveLength(3);
    expect(pageReads[2]!.data).toEqual({
      id: nextThreadId,
      expectedSlug: nextSlug,
      credentialMode: 'session',
    });
    expectPrivatePageHidden(page.host);
    await page.settlePage(
      2,
      pageFor(nextThreadId, {
        privateRead: true,
        title: 'Next thread title',
        body: 'Page after id and slug transition',
      }),
    );
    expect(personalReads).toHaveLength(3);
    await page.settlePersonal(2, personalFor(nextThreadId, id(41)));
    expect(page.host.textContent).toContain('Page after id and slug transition');

    setTestLocale('zh-Hant', { reload: false });
    await page.rerender();
    expectPrivatePageHidden(page.host);
    setTestLocale('en', { reload: false });
  } finally {
    setTestLocale('en', { reload: false });
    await page.dispose();
  }
});

test('a reply completing under a retired caller cannot invalidate or navigate the replacement view', async () => {
  const threadId = id(155);
  const response = deferred<unknown>();
  const reply = spyOn(actions, 'replyToThread').mockImplementation(() => response.promise as never);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const invalidation = spyOn(page.client, 'invalidateQueries');
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  try {
    await page.settlePage(0, pageFor(threadId, { privateRead: true }));
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    await userSession.click(page.host.querySelector<HTMLButtonElement>('[data-slot="thread-reply-entry"]')!);
    const editor = page.host.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]');
    expect(editor).toBeDefined();
    await userSession.click(editor!);
    await userSession.type(editor!, 'A reply pending across replacement', { skipClick: true });
    await userSession.tab();
    const send = await enabledSendButton(page.host);
    await userSession.click(send);
    expect(reply).toHaveBeenCalledTimes(1);
    const submittedKey = page.host.querySelector<HTMLInputElement>('input[name="idempotency_key"]')?.value;
    expect(submittedKey).toBeTruthy();
    const routeBeforeReplacement = page.router.state.location.pathname;

    await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
    expectPrivatePageHidden(page.host);
    const exactKey = page.host.querySelector<HTMLInputElement>('input[name="idempotency_key"]')?.value;
    expect(exactKey).toBe(submittedKey);
    expect(page.host.querySelector('#reply[hidden][inert]')).not.toBeNull();

    await act(async () => {
      response.resolve({ ok: true, post: pageFor(threadId).posts.posts[0] } as never);
      await response.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(invalidation).not.toHaveBeenCalled();
    expect(pageReads).toHaveLength(1);
    expect(page.router.state.location.pathname).toBe(routeBeforeReplacement);
    expect(page.host.querySelector<HTMLInputElement>('input[name="idempotency_key"]')?.value).toBe(exactKey);
    await act(async () => {
      page.client.setQueryData(sessionQuery.queryKey, signedOut);
      page.client.setQueryData(sessionQuery.queryKey, signedIn());
    });
    expect(page.host.querySelector('input[name="idempotency_key"]')).toBeNull();
  } finally {
    invalidation.mockRestore();
    reply.mockRestore();
    await page.dispose();
  }
});

test.each([
  ['the current session', false],
  ['a replaced session', true],
] as const)('a second accepted reply settles against %s after a page refresh', async (_label, replaceSession) => {
  const threadId = id(999);
  const seed = pageWithReply(threadId);
  const opening = seed.posts.posts[0]!;
  const parent = seed.posts.posts[1]!;
  const first = {
    ...opening,
    id: id(1001),
    revisionId: id(1002),
    parentId: parent.id,
    body: fromPlainText('First mounted reply', 'blocks'),
    mediaIds: [],
  };
  const second = {
    ...opening,
    id: id(1003),
    revisionId: id(1004),
    parentId: null,
    body: fromPlainText('Second mounted reply', 'blocks'),
    mediaIds: [],
  };
  const secondReceipt = deferred<{ ok: true; post: typeof second }>();
  const commands: { idempotencyKey: string; parentId?: string }[] = [];
  const reply = spyOn(actions, 'replyToThread').mockImplementation(async ({ data }) => {
    commands.push({ idempotencyKey: data.idempotencyKey, parentId: data.parentId });
    return (commands.length === 1 ? { ok: true, post: first } : await secondReceipt.promise) as never;
  });
  const placeReturn = `/en/realms/${realmRecording.realm.realmId}/discussions?sort=hot&cursor=list`;
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn(), placeReturn });
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  const row = (postId: string) => page.host.querySelector(`#post-${postId}`);
  const readingBody = (postId: string) => row(postId)?.querySelector('.post-reading-body')?.textContent;
  const composer = () => page.host.querySelector<HTMLElement>(`section[aria-label="${m.thread_reply_label()}"]`);
  const replyToParent = () =>
    row(parent.id)?.querySelector<HTMLButtonElement>(`button[aria-label="${m.thread_reply_to_post()}"]`);

  async function submitReply(text: string, selectParent = true) {
    if (selectParent) {
      await until(() => replyToParent()?.disabled === false && composer()?.hidden === false, 'reply controls');
      await act(() => userSession.click(replyToParent()!));
    } else {
      expect(replyToParent()?.disabled).toBe(true);
      expect(composer()?.getAttribute('aria-busy')).toBe('true');
    }
    await until(() => !!composer()?.querySelector('.ProseMirror[contenteditable="true"]'), 'the reply editor');
    const editor = composer()!.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]')!;
    await act(async () => {
      await userSession.click(editor);
      await userSession.type(editor, text, { skipClick: true });
      await userSession.tab();
    });
    const send = await enabledSendButton(page.host);
    await act(() => userSession.click(send));
  }

  try {
    await page.settlePage(0, seed);
    await page.settlePersonal(0, personalFor(threadId, parent.id));
    await submitReply('First mounted reply');
    await until(() => pageReads.length === 2 && personalReads.length === 2, 'the first reply refresh');
    expect(readingBody(first.id)).toContain('First mounted reply');
    const view = page.host.querySelector('[data-slot="thread-reply-receipt"] a');
    expect(view?.getAttribute('href')).toBe(
      `/en/threads/${threadId}/${slug}?post=${first.id}&placeReturn=${encodeURIComponent(placeReturn)}#post-${first.id}`,
    );

    // Hold the first page read until the second reply is already in flight.
    await page.settlePersonal(1, personalFor(threadId, first.id));
    // Parent selection is locked while the prior refresh owns the reply target. The editor still accepts a top-level reply.
    await submitReply('Second mounted reply', false);
    expect(commands.map((command) => command.parentId)).toEqual([parent.id, undefined]);
    expect(commands[0]!.idempotencyKey).not.toBe(commands[1]!.idempotencyKey);

    await page.settlePage(1, { ...seed, posts: { ...seed.posts, posts: [opening, parent, first] } });
    await until(() => personalReads.length === 3, 'the personalized replacement read');
    await page.settlePersonal(2, personalFor(threadId, first.id));
    expect(composer()?.hidden).toBe(false);
    expect(row(second.id)).toBeNull();
    if (replaceSession) {
      await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
      expectPrivatePageHidden(page.host);
    }
    await act(async () => {
      secondReceipt.resolve({
        ok: true,
        post: { ...second, body: fromPlainText('Body from the retired write receipt', 'blocks') },
      });
    });
    if (replaceSession) {
      await flush();
      expect(pageReads).toHaveLength(2);
      expect(row(second.id)).toBeNull();
      return;
    }
    await until(() => pageReads.length === 3, 'the second reply refresh');
    expect(pageReads[2]!.data).toMatchObject({ id: threadId, credentialMode: 'session' });
    expect(row(second.id)).toBeNull();
    expect(page.host.textContent).not.toContain('Body from the retired write receipt');
    await page.settlePage(2, { ...seed, posts: { ...seed.posts, posts: [opening, parent, first, second] } });
    expect(readingBody(first.id)).toContain('First mounted reply');
    expect(readingBody(second.id)).toContain('Second mounted reply');
  } finally {
    reply.mockRestore();
    await page.dispose();
  }
});

test('a restore callback cannot start its old page refresh after the reader retires', async () => {
  const threadId = id(156);
  const response = deferred<unknown>();
  const restore = spyOn(actions, 'restorePost').mockImplementation(() => response.promise as never);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn() });
  const invalidation = spyOn(page.client, 'invalidateQueries');
  const { default: user } = await import('@testing-library/user-event');
  const userSession = user.setup({ document: window.document });
  try {
    const fixture = pageFor(threadId, { privateRead: true });
    const erased = {
      ...fixture.posts.posts[0]!,
      body: null,
      sha256: null,
      availability: 'erased' as const,
      restorableUntil: new Date(Date.now() + 86_400_000).toISOString(),
    } as ThreadReadingPage['posts']['posts'][number];
    fixture.posts.posts = [erased];
    await page.settlePage(0, fixture);
    await page.settlePersonal(0, personalFor(threadId, id(41)));
    const restoreButton = [...page.host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.thread_post_restore(),
    );
    expect(restoreButton).toBeDefined();
    await act(async () => userSession.click(restoreButton!));
    expect(restore).toHaveBeenCalledTimes(1);

    await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
    expectPrivatePageHidden(page.host);
    await act(async () => {
      response.resolve({ ok: true } as never);
      await response.promise;
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(pageReads).toHaveLength(1);
    expect(invalidation).not.toHaveBeenCalled();
    expectPrivatePageHidden(page.host);
  } finally {
    invalidation.mockRestore();
    restore.mockRestore();
    await page.dispose();
  }
});

test('a stale slug read cannot remember a title or perform its 301 after the session changes', async () => {
  slugReads.length = 0;
  const threadId = id(160);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, signedIn());
  const parent = createRootRouteWithContext<{
    queryClient: InstanceType<typeof QueryClient>;
    credentialMode: Mode;
  }>()({ component: Outlet });
  SlugRoute.update({ id: '/threads/$id', path: '/threads/$id', getParentRoute: () => parent } as never);
  const router = createRouter({
    routeTree: parent.addChildren([SlugRoute]),
    context: { queryClient: client, credentialMode: 'session' },
    history: createMemoryHistory({ initialEntries: [`/threads/${threadId}`] }),
  });
  const operation = router.load();
  void operation.catch(() => undefined);
  await until(() => slugReads.length >= 1, 'the remembered-slug read');
  expect(slugReads).toHaveLength(1);
  await act(async () => client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
  slugReads[0]!.work.resolve({ id: threadId, title: 'Changed while queued' });
  await operation.catch(() => undefined);
  expect(router.state.location.pathname).toBe(`/threads/${threadId}`);
  expect(rememberedThreadSlug(threadId)).toBeUndefined();
  (router as { dispose?: () => void }).dispose?.();
  client.clear();
});

test('an old expected-slug redirect is not remembered or navigated after the route admission retires', async () => {
  const threadId = id(170);
  const page = await mountRoute({ threadId, mode: 'session', session: signedIn(), slugName: 'old-private-title' });
  try {
    expect(pageReads[0]!.data.expectedSlug).toBe('old-private-title');
    await act(async () => page.client.setQueryData(sessionQuery.queryKey, signedIn('replacement-csrf')));
    await page.settlePage(0, { redirect: { id: threadId, title: 'New private title' } });
    expect(page.router.state.location.pathname).toBe(`/threads/${threadId}/old-private-title`);
    expect(rememberedThreadSlug(threadId)).toBeUndefined();
  } finally {
    await page.dispose();
  }
});

test('only the current composed discussion can omit the private review lookup', async () => {
  const { authoredReadingPage } = await import('../src/kernel/fake/thread-reading-page');
  const page = pageFor(id(809), { privateRead: true });
  expect(needsThreadReviewVotes(undefined)).toBe(true);
  expect(needsThreadReviewVotes(page)).toBe(true);
  const composed = authoredReadingPage(page.thread);
  expect(needsThreadReviewVotes({ thread: { ...page.thread, kind: 'discussion' }, composed })).toBe(false);
  expect(needsThreadReviewVotes({ thread: { ...page.thread, kind: 'review' }, composed })).toBe(true);
});

test('mounted composed advice keeps denied actions inert, seeds watch and slow mode, and retires with its viewer', async () => {
  const { authoredReadingPage } = await import('../src/kernel/fake/thread-reading-page');
  for (const [index, actionState] of (['unavailable', 'denied', 'available'] as const).entries()) {
    const allowed = actionState === 'available';
    const threadId = id(810 + index);
    const cursor = `composed-cursor-${index}`;
    const route = await mountRoute({ threadId, cursor, mode: 'session', session: signedIn(), strict: false });
    try {
      const page = pageFor(threadId, { privateRead: true });
      const composed = authoredReadingPage({ ...page.thread, placeId: page.thread.boardId, viewerReaction: 'like' });
      composed.viewer = { kind: 'account', id: viewerId };
      composed.actions = {
        state: actionState === 'unavailable' ? 'unavailable' : 'current',
        retryable: actionState === 'unavailable',
        reply: { state: actionState },
        references: [
          {
            type: 'content.thread',
            id: threadId,
            state: 'current',
            operations: [
              { action: 'reaction:set', operationId: 'thread.set_reaction', state: allowed ? 'available' : 'denied' },
              { action: 'reaction:set', operationId: 'thread.clear_reaction', state: allowed ? 'available' : 'denied' },
              { action: 'thread:watch', operationId: 'thread.unwatch', state: 'available' },
            ],
          },
        ],
      };
      composed.watch = { state: 'current', watching: true };
      composed.slowMode = {
        state: 'current',
        intervalSeconds: 60,
        retryAt: null,
        nextEligibleAt: null,
        canChange: false,
        exempt: false,
        admissionState: 'pending',
        retryAfterSeconds: 0,
      };
      composed.currentness = {
        ...composed.currentness,
        actions: actionState === 'unavailable' ? 'unavailable' : 'current',
        watch: 'current',
        slowMode: 'current',
      };
      page.thread = composed.thread;
      page.composed = composed;
      page.authors = {
        [viewerId]: { id: viewerId, displayName: 'Composed private author', handle: null, avatar: null },
      };
      await route.settlePage(0, page);
      expect(route.client.getQueryCache().findAll({ queryKey: ['thread-personal', threadId] })[0]?.queryKey).toEqual([
        'thread-personal',
        threadId,
        cursor,
        false,
        false,
        id(41),
      ]);
      expect(personalReads[0]!.data).toEqual({
        id: threadId,
        postIds: [],
        readReactions: false,
        readReviewVotes: false,
      });
      await route.settlePersonal(0, personalFor(threadId, id(41)));
      expect(route.host.textContent).toContain('Composed private author');
      expect(route.host.textContent).not.toContain(m.thread_watch_watching());
      const reply = route.host.querySelector<HTMLButtonElement>('[data-slot="thread-reply-entry"]');
      if (allowed) {
        expect(reply?.disabled).toBe(false);
        await act(async () => reply!.click());
        await until(
          () => route.host.textContent?.includes(m.slow_mode_preparing()) ?? false,
          'composed slow-mode preparing',
        );
      } else expect(reply).toBeNull();
      const reactionGroup = [...route.host.querySelectorAll<HTMLElement>('[role="group"]')].find(
        (group) => group.getAttribute('aria-label') === m.reaction_reactions(),
      );
      expect(reactionGroup).toBeDefined();
      const votes = [...reactionGroup!.querySelectorAll<HTMLButtonElement>('button')];
      expect(votes.length).toBeGreaterThan(0);
      expect(votes.some((button) => !button.disabled)).toBe(allowed);
      const tools = await openPostPanel(
        route.host.querySelector('[data-slot="post-reading-frame"]')!,
        m.conversation_reader_tools(),
      );
      expect(tools.textContent).toContain(m.thread_watch_watching());
      await act(async () => route.client.setQueryData(sessionQuery.queryKey, signedIn('replaced-composed-csrf')));
      expect(route.host.textContent).not.toContain('Composed private author');
      expect(document.body.textContent).not.toContain(m.thread_watch_watching());
    } finally {
      await route.dispose();
    }
  }
});

test('a personal read cannot replace the composed page account or its denied advice', async () => {
  const { authoredReadingPage } = await import('../src/kernel/fake/thread-reading-page');
  const threadId = id(820);
  const route = await mountRoute({ threadId, mode: 'session', session: signedIn(), strict: false });
  try {
    const page = pageFor(threadId, { privateRead: true });
    const composed = authoredReadingPage({ ...page.thread, viewerReaction: 'like' });
    composed.viewer = { kind: 'account', id: id(821) };
    composed.actions = {
      ...composed.actions,
      state: 'current',
      retryable: false,
      reply: { state: 'available' },
    };
    composed.currentness = { ...composed.currentness, actions: 'current' };
    page.thread = composed.thread;
    page.composed = composed;
    await route.settlePage(0, page);
    expect(personalReads).toHaveLength(0);
    expect(route.host.querySelector('[data-slot="thread-reply-entry"]')).toBeNull();
  } finally {
    await route.dispose();
  }
});

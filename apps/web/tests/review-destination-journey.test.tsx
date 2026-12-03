import { afterAll, expect, expectTypeOf, mock, test } from 'bun:test';
import type { KernelClient } from '@rezics/client';
import { dirname } from 'node:path';
import { act, createElement as h, StrictMode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import memberships from '../src/kernel/recorded/my-realms.json';
import boardRecording from '../src/kernel/recorded/realm-boards.json';
import subjectRecording from '../src/kernel/recorded/subject.json';
import type { ReviewDestinationPage } from '../src/threads/review-board-choices';
import type { SubjectCommunity } from '../src/features/pages/subject-community';

type ReviewDestinationsRoute = ReturnType<KernelClient['realms']>['review-destinations'];
type InstalledReviewDestinationPage = NonNullable<Awaited<ReturnType<ReviewDestinationsRoute['get']>>['data']>;
expectTypeOf<ReviewDestinationPage>().toEqualTypeOf<InstalledReviewDestinationPage>();

const reader = 'story-viewer';
const otherReader = 'other-story-viewer';
const csrf = 'story-csrf-token';
const subjectId = subjectRecording.subject.id;
const subjectTitle = '旅人の物語 & المراجعات';
const firstRealm = { ...memberships.items[0]!, name: `مكتبة ${'RealmNameWithoutSpaces'.repeat(25)}` };
const laterRealmId = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
const laterRealm = {
  ...firstRealm,
  realmId: laterRealmId,
  name: `القرّاء ${'LateRealm'.repeat(24)}`,
  current: {
    ...firstRealm.current,
    destination: { ...firstRealm.current.destination, realmId: laterRealmId },
    actions: {
      ...firstRealm.current.actions,
      enter: { ...firstRealm.current.actions.enter, path: `/v1/realms/${laterRealmId}` },
    },
  },
};
const recordedBoard = boardRecording.items.find((board) => board.purpose === 'reviews')!;
const longTitle = `مراجعات الرحلة ${'عنوان'.repeat(60)}`;
const spaceId = '0192f3a0-6c1e-7b2a-9d4e-000000000098';
const returnTo = `/en/subjects/${subjectId}/work/reviews?realm=${firstRealm.realmId}#subject-community-reviews`;
const headRevisionId = '0192f3a0-6c1e-7b2a-9d4e-000000000097';
const source = { partition: 2, epoch: 1, position: '18' };
const candidate = {
  id: recordedBoard.id,
  title: longTitle,
  purpose: 'reviews' as const,
  actions: { createReview: 'allowed' as const },
  native: {
    kind: 'review' as const,
    boardId: recordedBoard.id,
    subjectIds: [subjectId] as [string],
    subjectSource: source,
    realmHeadRevisionId: headRevisionId,
    boardSecurityRevision: '1',
  },
};

type Gate<T> = { promise: Promise<T>; resolve(value: T): void };
function gate<T>(): Gate<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const calls: {
  path: string;
  query: string;
  authorization: string | null;
  method: string;
  signal: AbortSignal;
  cache: RequestCache;
  credentials: RequestCredentials;
}[] = [];
const headers: string[] = [];
const serverFunctionSignals: (AbortSignal | undefined)[] = [];
let realmRead: (cursor: string | null) => Promise<Response> = async (cursor) =>
  cursor
    ? Response.json({ items: [laterRealm], next: null })
    : Response.json({ items: [firstRealm], next: 'later-page' });
let destinationRead: (realmId: string, _boardId: string | null, cursor: string | null) => Promise<Response> = async (
  realmId,
) =>
  Response.json({
    state: 'choices',
    viewer: { state: 'current' },
    context: {
      subject: { id: subjectId, label: { value: subjectTitle, language: 'en' }, source },
      realm: { id: realmId, title: laterRealm.name, spaceId, headRevisionId },
    },
    items: [candidate],
    next: null,
  });
let serverReader = reader;
let request = new Request('https://review.test/en/subjects/review');

const fetcher: typeof fetch = async (input, init) => {
  const req = new Request(input, init);
  const url = new URL(req.url);
  calls.push({
    path: url.pathname,
    query: url.search,
    authorization: req.headers.get('authorization'),
    method: req.method,
    signal: req.signal,
    cache: init?.cache ?? 'default',
    credentials: init?.credentials ?? 'same-origin',
  });
  if (url.pathname === '/v1/me/realms') return realmRead(url.searchParams.get('cursor'));
  const match = /^\/v1\/realms\/([^/]+)\/review-destinations$/.exec(url.pathname);
  if (match)
    return destinationRead(
      decodeURIComponent(match[1]!),
      url.searchParams.get('boardId'),
      url.searchParams.get('cursor'),
    );
  throw new Error(`Unexpected review request ${url.pathname}`);
};

const start = await import('@tanstack/react-start');
mock.module('@tanstack/react-start', () => ({
  ...start,
  createServerFn() {
    let validate: ((input: unknown) => unknown) | undefined;
    return {
      validator(next: (input: unknown) => unknown) {
        validate = next;
        return this;
      },
      handler(handler: (input: { data: unknown }) => Promise<unknown>) {
        return async (input: { data?: unknown; signal?: AbortSignal } = {}) => {
          serverFunctionSignals.push(input.signal);
          const data = validate ? validate(input.data) : input.data;
          request = new Request('https://review.test/en/_server/review', {
            headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
            signal: input.signal,
          });
          return handler({ data });
        };
      },
    };
  },
}));
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => request,
  setResponseHeader: (name: string, value: string) => headers.push(`${name.toLowerCase()}: ${value}`),
}));
mock.module('cloudflare:workers', () => ({
  env: {
    AUTH_ISSUER: 'https://auth.review.test',
    API_RESOURCE: 'https://kernel.review.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'review',
    WEBSITE_CLIENT_KEY: '{}',
    SITE_ORIGINS: 'https://review.test',
    SESSIONS: {
      idFromName: (name: string) => name,
      get: () => ({
        credential: async () => ({
          status: 'active',
          accessToken: 'review-token',
          subject: serverReader,
          csrfToken: csrf,
        }),
      }),
    },
  },
}));
const kernelModule = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({
  ...kernelModule,
  kernelClient: (_locale?: string, _authorization?: string, decorate = (fetch: typeof fetch) => fetch) =>
    createKernelClient('https://kernel.review.test', { fetch: decorate(fetcher) }),
  requestLocale: () => 'en',
}));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://review.test/en/subjects/review' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  Node: window.Node,
  Element: window.Element,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { createRoot } = await import('react-dom/client');
const { sessionQuery } = await import('../src/session/query');
const { WriteReviewAction } = await import('../src/subject/write-review');
const { reviewThreadHref } = await import('../src/threads/review-policy');
const { BookRatingsAuthoring } = await import('../src/features/pages/book-ratings-authoring');
const { RatingControlContext } = await import('../src/features/pages/subject-ratings-view');
const { SubjectCommunityContext } = await import('../src/features/pages/subject-community-view');
const { GLOBAL } = await import('../src/features/pages/subject-ratings');
const { threadCreationPreset } = await import('../src/threads/thread-creation-lifetime');
const { boardPreparedSearch, boardRequestHref } = await import('../src/threads/board-navigation');
const { threadLocation, threadSearch } = await import('../src/threads/thread-href');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const navigations: string[] = [];
Object.defineProperty(window.location, 'assign', {
  configurable: true,
  value: (href: string) => navigations.push(href),
});
const signedIn = (subject = reader) => ({ state: 'signed-in', subject, csrfToken: csrf });
const settle = () => act(async () => new Promise<void>((done) => window.setTimeout(done, 0)));

async function until(ready: () => boolean) {
  for (let index = 0; index < 120; index++) {
    if (ready()) return;
    await settle();
  }
  throw new Error('Review destination journey did not settle');
}

async function surface(
  session: 'signed-in' | 'signed-out' | 'unavailable' = 'signed-in',
  book?: { href: string; node: string },
) {
  const query = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  query.setQueryData(sessionQuery.queryKey, signedIn());
  const host = window.document.createElement('main');
  host.dir = 'rtl';
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let target = { subjectId, subjectTitle, locale: 'en', returnTo, session };
  async function render(next: Partial<typeof target> = {}) {
    target = { ...target, ...next };
    const review: NonNullable<SubjectCommunity['regions']['review']> = {
      state: 'ready',
      threads: [],
      next: null,
      reactionsAsOf: null,
      context: {
        subjectId: target.subjectId,
        subjectLabel: target.subjectTitle,
        place: { kind: 'global', id: GLOBAL },
      },
      request: { kind: 'subjectThreads', id: target.subjectId, place: GLOBAL, threadKind: 'review', limit: 10 },
      entry: { state: 'not_selected' },
    };
    const action = book
      ? h(
          SubjectCommunityContext.Provider,
          {
            value: {
              now: '2026-12-03T00:00:00Z',
              reader,
              authors: {},
              regions: { review },
              nodes: { [book.node]: review },
            },
          },
          h(
            RatingControlContext.Provider,
            { value: { ...target, returnTo: book.href, session: 'signed-in', own: undefined } },
            h(BookRatingsAuthoring, { ...target, returnTo: book.href, reviewNode: book.node }),
          ),
        )
      : h(WriteReviewAction, target);
    await act(async () => root.render(h(QueryClientProvider, { client: query }, h(StrictMode, null, action))));
  }
  async function click(text: string) {
    await until(() => [...host.querySelectorAll('button')].some((entry) => entry.textContent?.includes(text)));
    const button = [...host.querySelectorAll('button')].find((entry) => entry.textContent?.includes(text));
    if (!button) throw new Error(`Missing review button: ${text}`);
    await act(async () => button.click());
  }
  async function unmount() {
    await act(async () => root.unmount());
    host.remove();
    query.clear();
  }
  await render();
  return { host, query, render, click, unmount };
}

function reset() {
  calls.length = 0;
  headers.length = 0;
  serverFunctionSignals.length = 0;
  navigations.length = 0;
  serverReader = reader;
  realmRead = async (cursor) =>
    cursor
      ? Response.json({ items: [laterRealm], next: null })
      : Response.json({ items: [firstRealm], next: 'later-page' });
  destinationRead = async (realmId) =>
    Response.json({
      state: 'choices',
      viewer: { state: 'current' },
      context: {
        subject: { id: subjectId, label: { value: subjectTitle, language: 'en' }, source },
        realm: { id: realmId, title: laterRealm.name, spaceId, headRevisionId },
      },
      items: [candidate],
      next: null,
    });
}

afterAll(async () => {
  await window.happyDOM.close();
  mock.restore();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('sign-in and unavailable states do not read private Realm or Board data', async () => {
  reset();
  await setLocale('en', { reload: false });
  const signedOut = await surface('signed-out');
  const unavailable = await surface('unavailable');
  try {
    expect(signedOut.host.querySelector('a')?.textContent).toBe(m.thread_review_sign_in());
    expect(signedOut.host.querySelector('a')?.getAttribute('href')).toBe(
      `/auth/sign-in?return_to=${encodeURIComponent(returnTo)}`,
    );
    expect(unavailable.host.childElementCount).toBe(0);
    expect(calls).toHaveLength(0);
  } finally {
    await signedOut.unmount();
    await unavailable.unmount();
  }
});

test('the later Realm page and exact Board require deliberate selection before the existing composer opens', async () => {
  reset();
  await setLocale('en', { reload: false });
  const view = await surface();
  try {
    await view.click(m.thread_review_write());
    await until(() => calls.filter(({ path }) => path === '/v1/me/realms').length === 1);
    expect(calls.filter(({ path }) => path.endsWith('/review-destinations'))).toHaveLength(0);
    await until(() =>
      [...view.host.querySelectorAll('button')].some((button) => button.textContent?.includes(m.realms_more())),
    );
    await view.click(m.realms_more());
    await until(() => calls.filter(({ path }) => path === '/v1/me/realms').length === 2);
    expect(calls[1]?.query).toContain('cursor=later-page');

    await until(() =>
      [...view.host.querySelectorAll('button')].some((button) => button.textContent?.includes(laterRealm.name)),
    );
    await view.click(laterRealm.name);
    await until(() => calls.filter(({ path }) => path.endsWith('/review-destinations')).length === 1);
    const page = calls.find(({ path }) => path.endsWith('/review-destinations'))!;
    expect(page.path).toBe(`/v1/realms/${laterRealm.realmId}/review-destinations`);
    expect(page.query).toContain(`subjectId=${subjectId}`);
    expect(navigations).toHaveLength(0);
    await until(() =>
      [...view.host.querySelectorAll('button')].some((button) =>
        button.textContent?.includes(m.thread_review_select_board()),
      ),
    );
    expect(view.host.textContent).toContain(longTitle);
    expect(view.host.textContent).toContain(laterRealm.name);
    expect(view.host.querySelector('a')).toBeNull();

    await view.click(m.thread_review_select_board());
    await until(() => navigations.length === 1);
    expect(calls.filter(({ path }) => path.endsWith('/review-destinations'))).toHaveLength(2);
    expect(calls[3]?.query).toContain(`subjectId=${subjectId}`);
    expect(calls[3]?.query).toContain(`boardId=${recordedBoard.id}`);
    expect(navigations).toEqual([reviewThreadHref('en', recordedBoard.id, subjectId, subjectTitle, returnTo)]);
    expect(
      calls.every(({ authorization, method }) => authorization === 'Bearer review-token' && method === 'GET'),
    ).toBe(true);
    expect(headers.every((header) => header === 'cache-control: private, no-store')).toBe(true);
    expect(
      calls
        .filter(({ path }) => path.endsWith('/review-destinations'))
        .every(({ cache, credentials }) => cache === 'no-store' && credentials === 'omit'),
    ).toBe(true);
  } finally {
    await view.unmount();
  }
});

test('Book authoring preserves the mounted review region through an eligible composer and public Thread', async () => {
  reset();
  realmRead = async () => Response.json({ items: [laterRealm], next: null });
  const href = `/en/subjects/${subjectId}/work`;
  const node = 'readers-reviews';
  const expectedReturn = `${href}#subject-community-${node}`;
  const view = await surface('signed-in', { href, node });
  try {
    await view.click(m.thread_review_write());
    await view.click(laterRealm.name);
    await view.click(m.thread_review_select_board());
    await until(() => navigations.length === 1);

    const composer = new URL(navigations[0]!, 'https://review.test');
    const preset = threadCreationPreset(Object.fromEntries(composer.searchParams), 'en');
    expect(composer.pathname).toBe(`/en/boards/${recordedBoard.id}/new`);
    expect(preset.subject).toBe(subjectId);
    expect(preset.returnTo).toBe(expectedReturn);

    const published = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000095', title: 'The return journey' };
    const boardReturn = boardRequestHref('en', recordedBoard.id, { returnTo: preset.returnTo! });
    const location = new URL(
      threadLocation('en', published, undefined, undefined, undefined, boardReturn),
      'https://review.test',
    );
    const origin = threadSearch(Object.fromEntries(location.searchParams)).boardReturn;
    expect(location.pathname).toBe(`/en/threads/${published.id}/the-return-journey`);
    expect(boardPreparedSearch(origin ? { href: origin } : undefined, 'en').returnTo).toBe(expectedReturn);
  } finally {
    await view.unmount();
  }
});

test('a Realm replacement retires a late destination page and its selection', async () => {
  reset();
  await setLocale('en', { reload: false });
  const pending = gate<Response>();
  destinationRead = () => pending.promise;
  const view = await surface();
  try {
    await view.click(m.thread_review_write());
    await until(() => calls.filter(({ path }) => path === '/v1/me/realms').length === 1);
    await view.click(m.realms_more());
    await view.click(laterRealm.name);
    await until(() => calls.filter(({ path }) => path.endsWith('/review-destinations')).length === 1);
    const original = view.host.querySelector('button[aria-pressed="true"]');
    expect(original?.textContent).toContain(laterRealm.name);
    await act(async () => view.query.setQueryData(sessionQuery.queryKey, signedIn(otherReader)));
    await settle();
    await act(async () => view.query.setQueryData(sessionQuery.queryKey, signedIn()));
    await view.render({
      subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000096',
      locale: 'zh-Hant',
      subjectTitle: '替換後的作品',
    });
    expect(serverFunctionSignals.at(-1)?.aborted).toBe(true);
    expect(calls.at(-1)?.signal.aborted).toBe(true);
    pending.resolve(
      Response.json({
        state: 'choices',
        viewer: { state: 'current' },
        context: {
          subject: { id: subjectId, label: { value: subjectTitle, language: 'en' }, source },
          realm: { id: laterRealm.realmId, title: laterRealm.name, spaceId, headRevisionId },
        },
        items: [candidate],
        next: null,
      }),
    );
    await settle();
    expect(navigations).toHaveLength(0);
    expect(view.host.querySelector('button[aria-pressed="true"]')).toBeNull();
    expect(view.host.querySelector('ul[aria-label]')).toBeNull();
  } finally {
    await view.unmount();
  }
});

test('a sparse destination page continues only on More and retries the exact failed cursor', async () => {
  reset();
  await setLocale('en', { reload: false });
  let attempts = 0;
  destinationRead = async (realmId, _boardId, cursor) => {
    if (cursor && ++attempts === 1) return Response.json({ error: 'unavailable' }, { status: 503 });
    return Response.json({
      state: cursor ? 'exhausted' : 'sparse',
      viewer: { state: 'current' },
      context: {
        subject: { id: subjectId, label: null, source },
        realm: { id: realmId, title: laterRealm.name, spaceId, headRevisionId },
      },
      items: [],
      next: cursor ? null : 'exact-frontier',
    });
  };
  const view = await surface();
  const destinations = () => calls.filter(({ path }) => path.endsWith('/review-destinations'));
  try {
    await view.click(m.thread_review_write());
    await until(() => calls.length === 1);
    await view.click(m.realms_more());
    await view.click(laterRealm.name);
    await until(() => view.host.textContent?.includes(m.thread_review_more()) === true);
    expect(destinations()).toHaveLength(1);
    expect(navigations).toHaveLength(0);
    await view.click(m.thread_review_more());
    await until(() => view.host.textContent?.includes(m.subject_view_retry()) === true);
    expect(destinations()).toHaveLength(2);
    await view.click(m.subject_view_retry());
    await until(() => destinations().length === 3);
    await settle();
    expect(destinations()[1]?.query).toBe(destinations()[2]?.query);
    expect(destinations()[2]?.query).toContain('cursor=exact-frontier');
    expect(navigations).toHaveLength(0);
  } finally {
    await view.unmount();
  }
});

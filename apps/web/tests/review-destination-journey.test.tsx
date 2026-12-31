import { pageButton } from './support/visited-page';
import { installReactGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, test } from 'bun:test';
import { act, createElement as h, StrictMode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import memberships from '../src/kernel/recorded/my-realms.json';
import subjectRecording from '../src/kernel/recorded/subject.json';
import type { SubjectCommunity } from '../src/features/pages/subject-community';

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
const returnTo = `/en/subjects/${subjectId}/work/reviews?realm=${firstRealm.realmId}#subject-community-reviews`;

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

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://review.test/en/subjects/review' });
const restoreDomGlobals = installReactGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
});
const { createRoot } = await import('react-dom/client');
const { sessionQuery } = await import('../src/session/query');
const { ReviewPlaceChooser } = await import('../src/threads/write-review');
const { subjectPublicationHref } = await import('../src/features/pages/subject-community-navigation');
const { ReadingDomainContext } = await import('../src/features/pages/reading-overview');
const { RatingControlContext } = await import('../src/features/pages/rating-control-context');
const { ReviewSection } = await import('../src/features/pages/review-section');
const { SubjectCommunityContext } = await import('../src/features/pages/subject-community-view');
const { GLOBAL } = await import('../src/features/pages/subject-ratings');
const { threadLocation, threadSearch } = await import('../src/threads/thread-href');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const navigations: string[] = [];
const signedIn = (subject = reader) => ({ state: 'signed-in', subject, csrfToken: csrf });
const settle = () => act(async () => new Promise<void>((done) => window.setTimeout(done, 0)));

async function until(ready: () => boolean) {
  for (let index = 0; index < 120; index++) {
    if (ready()) return;
    await settle();
  }
  throw new Error('Review destination journey did not settle');
}

async function surface(book?: { href: string; node: string; session: 'signed-in' | 'signed-out' | 'unavailable' }) {
  const query = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  query.setQueryData(
    sessionQuery.queryKey,
    book && book.session !== 'signed-in' ? { state: book.session, subject: null, csrfToken: null } : signedIn(),
  );
  const host = window.document.createElement('main');
  host.dir = 'rtl';
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let target = { subjectId, subjectTitle, locale: 'en', returnTo };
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
      entry: { state: 'current', policy: { title: 'Global reviews', revision: '1' }, action: 'allowed' },
    };
    const action = book
      ? h(
          SubjectCommunityContext.Provider,
          {
            value: {
              now: '2026-12-03T00:00:00Z',
              reader: book.session === 'signed-in' ? reader : null,
              authors: {},
              regions: { review },
              nodes: { [book.node]: review },
            },
          },
          h(
            RatingControlContext.Provider,
            { value: { ...target, returnTo: book.href, session: book.session, own: undefined } },
            h(
              ReadingDomainContext.Provider,
              { value: 'book' },
              h(ReviewSection, {
                id: book.node,
                subject: { id: target.subjectId, label: target.subjectTitle },
                locale: target.locale,
                placement: 'overview',
                region: review,
                href: book.href + '/reviews',
                currentHref: book.href,
                authors: {},
                now: '2026-12-03T00:00:00Z',
              }),
            ),
          ),
        )
      : h(ReviewPlaceChooser, { ...target, placeId: GLOBAL, navigate: (href) => navigations.push(href) });
    await act(async () => root.render(h(QueryClientProvider, { client: query }, h(StrictMode, null, action))));
  }
  async function click(text: string) {
    await until(() =>
      [...host.ownerDocument.body.querySelectorAll('button')].some((entry) => entry.textContent?.includes(text)),
    );
    const button = [...host.ownerDocument.body.querySelectorAll('button')].find((entry) =>
      entry.textContent?.includes(text),
    );
    if (!button) throw new Error(`Missing review button: ${text}`);
    await act(async () => button.click());
  }
  async function unmount() {
    await act(async () => root.unmount());
    host.remove();
    query.clear();
  }
  await render();
  async function move(direction: 'first' | 'next') {
    const action = () => pageButton(document.body, direction);
    await until(() => !!action());
    await act(async () => action()!.click());
  }
  return { host, query, render, click, move, unmount };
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
}

afterAll(async () => {
  try {
    await window.happyDOM.close();
  } finally {
    mock.restore();
    restoreDomGlobals();
  }
});

test('sign-in and unavailable states do not read private Realm or Board data', async () => {
  reset();
  await setLocale('en', { reload: false });
  const href = `/en/subjects/${subjectId}/work`;
  const node = 'readers-reviews';
  const signedOut = await surface({ href, node, session: 'signed-out' });
  const unavailable = await surface({ href, node, session: 'unavailable' });
  try {
    const composer = subjectPublicationHref({
      locale: 'en',
      subjectId,
      placeId: GLOBAL,
      kind: 'review',
      returnTo: href + '#subject-community-' + node,
    });
    expect(signedOut.host.querySelector('#write-review')?.getAttribute('href')).toBe(
      `/auth/sign-in?return_to=${encodeURIComponent(composer)}`,
    );
    expect(unavailable.host.querySelector('#write-review')).toBeNull();
    expect(calls).toHaveLength(0);
  } finally {
    await signedOut.unmount();
    await unavailable.unmount();
  }
});

test('an empty Realm page still reaches the next membership page and the scoped composer', async () => {
  reset();
  const ready = realmRead;
  realmRead = (cursor) => (cursor ? ready(cursor) : Promise.resolve(Response.json({ items: [], next: 'later-page' })));
  await setLocale('en', { reload: false });
  const view = await surface();
  try {
    await view.click(m.thread_review_change_place());
    await view.move('next');
    await view.click(laterRealm.name);
    expect(calls.map(({ path }) => path)).toEqual(['/v1/me/realms', '/v1/me/realms']);
    expect(calls[1]?.query).toContain('cursor=later-page');
    expect(navigations).toEqual([
      subjectPublicationHref({ locale: 'en', subjectId, placeId: laterRealm.realmId, kind: 'review', returnTo }),
    ]);
    expect(
      calls.every(({ authorization, method }) => authorization === 'Bearer review-token' && method === 'GET'),
    ).toBe(true);
    expect(headers.every((header) => header === 'cache-control: private, no-store')).toBe(true);
  } finally {
    await view.unmount();
  }
});

test('Book authoring preserves the mounted review region through Global publication and public Thread', async () => {
  reset();
  const href = `/en/subjects/${subjectId}/work`;
  const node = 'readers-reviews';
  const expectedReturn = `${href}#subject-community-${node}`;
  const view = await surface({ href, node, session: 'signed-in' });
  try {
    const link = view.host.querySelector('a[data-slot="book-write-review"]')!;
    expect(link.textContent).toBe(m.subject_book_review_write());
    expect(view.host.querySelector('#review-realm-heading')).toBeNull();
    expect(calls).toHaveLength(0);
    const composer = new URL(link.getAttribute('href')!, 'https://review.test');
    expect(composer.pathname).toBe(`/en/subjects/${subjectId}/publish/${GLOBAL}/review`);
    expect(composer.searchParams.get('returnTo')).toBe(expectedReturn);
    expect(composer.searchParams.has('board')).toBe(false);

    const published = { id: '0192f3a0-6c1e-7b2a-9d4e-000000000095', title: 'The return journey' };
    const location = new URL(
      threadLocation('en', published, undefined, undefined, undefined, undefined, undefined, expectedReturn),
      'https://review.test',
    );
    expect(location.pathname).toBe(`/en/threads/${published.id}/the-return-journey`);
    expect(threadSearch(Object.fromEntries(location.searchParams)).subjectReturn).toBe(expectedReturn);
  } finally {
    await view.unmount();
  }
});

test('an empty membership page keeps its continuation and a way back without switching destination', async () => {
  reset();
  await setLocale('en', { reload: false });
  const ready = realmRead;
  realmRead = (cursor) => (cursor ? ready(cursor) : Promise.resolve(Response.json({ items: [], next: 'later-page' })));
  const view = await surface();
  try {
    await view.click(m.thread_review_change_place());
    await view.move('next');
    await until(() => view.host.ownerDocument.body.textContent?.includes(laterRealm.name) === true);
    await view.move('first');
    await until(() => !!pageButton(document.body, 'next'));
    expect(calls).toHaveLength(3);
    expect(calls[2]!.query).not.toContain('cursor=');
    expect(calls[2]!.query).toBe(calls[0]!.query);
    expect(calls[1]?.query).toContain('cursor=later-page');
    expect(navigations).toHaveLength(0);
  } finally {
    await view.unmount();
  }
});

test('an account replacement retires a pending membership page and its later Realm choices', async () => {
  reset();
  await setLocale('en', { reload: false });
  const pending = gate<Response>();
  const ready = realmRead;
  realmRead = (cursor) => (cursor ? pending.promise : ready(cursor));
  const view = await surface();
  try {
    await view.click(m.thread_review_change_place());
    await view.move('next');
    await until(() => calls.length === 2);
    await act(async () => view.query.setQueryData(sessionQuery.queryKey, signedIn(otherReader)));
    await view.render({
      subjectId: '0192f3a0-6c1e-7b2a-9d4e-000000000096',
      locale: 'zh-Hant',
      subjectTitle: '替換後的作品',
    });
    expect(serverFunctionSignals.at(-1)?.aborted).toBe(true);
    pending.resolve(Response.json({ items: [laterRealm], next: null }));
    await settle();
    expect(navigations).toHaveLength(0);
    expect(view.host.ownerDocument.body.textContent).not.toContain(laterRealm.name);
  } finally {
    await view.unmount();
  }
});

test('an unavailable Realm page retries only the exact failed membership cursor', async () => {
  reset();
  await setLocale('en', { reload: false });
  let attempts = 0;
  const ready = realmRead;
  realmRead = (cursor) =>
    cursor && ++attempts === 1 ? Promise.resolve(Response.json({}, { status: 503 })) : ready(cursor);
  const view = await surface();
  try {
    await view.click(m.thread_review_change_place());
    await view.move('next');
    await view.click(m.subject_view_retry());
    await until(() => view.host.ownerDocument.body.textContent?.includes(laterRealm.name) === true);
    expect(calls).toHaveLength(3);
    expect(calls[1]?.query).toBe(calls[2]?.query);
    expect(calls[2]?.query).toContain('cursor=later-page');
    await view.move('first');
    await until(() => view.host.ownerDocument.body.textContent?.includes(firstRealm.name) === true);
    expect(calls[3]?.query).toBe(calls[0]?.query);
    expect(navigations).toHaveLength(0);
  } finally {
    await view.unmount();
  }
});

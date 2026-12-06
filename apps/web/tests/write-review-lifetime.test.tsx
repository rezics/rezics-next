import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement, StrictMode } from 'react';
import { QueryClient, QueryClientProvider, QueryObserver, notifyManager } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import memberships from '../src/kernel/recorded/my-realms.json';

const readerA = '0192f3a0-6c1e-7b2a-9d4e-000000000101';
const readerB = '0192f3a0-6c1e-7b2a-9d4e-000000000102';
const subjectA = '0192f3a0-6c1e-7b2a-9d4e-000000000201';
const subjectB = '0192f3a0-6c1e-7b2a-9d4e-000000000202';
const realmA = '0192f3a0-6c1e-7b2a-9d4e-000000000301';
const returnToA = `/en/subjects/${subjectA}/work/reviews?realm=${realmA}#subject-community-reviews`;
const returnToB = `/zh-Hant/subjects/${subjectB}/work/reviews?realm=${realmA}#subject-community-reviews`;
const origin = 'https://api.review.test';

type Deferred<T> = { promise: Promise<T>; resolve(value: T): void; reject(reason: Error): void };
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const nativeCalls: {
  method: string;
  path: string;
  query: string;
  authorization: string | null;
  csrfHeader: string | null;
}[] = [];
const serverCalls: { data: unknown; request: Request }[] = [];
const credentialReads: { subject: string; csrfToken: string | null }[] = [];
const responseHeaders: { name: string; value: string }[] = [];
const membershipPlans: ((request: Request) => Promise<Response>)[] = [];
let realmItems: { realmId: string; name: string; description?: string | null }[] = [];
let serverReader = readerA;
let serverCsrf: string | null = null;
let currentRequest = new Request('https://site.review.test/en/subjects/book/reviews');
let requestHeaders: HeadersInit = {};
const sessionEnv = {
  AUTH_ISSUER: 'https://auth.review.test',
  API_RESOURCE: origin,
  WEBSITE_SCOPES: 'openid',
  WEBSITE_CLIENT_ID: 'review-web',
  WEBSITE_CLIENT_KEY: '{}',
  SITE_ORIGINS: 'https://site.review.test',
  SESSIONS: {
    idFromName: (name: string) => name,
    get: () => ({
      credential: async () => {
        credentialReads.push({ subject: serverReader, csrfToken: serverCsrf });
        return {
          status: 'active' as const,
          accessToken: `access-${serverReader}`,
          subject: serverReader,
          csrfToken: serverCsrf,
        };
      },
    }),
  },
};

const nativeClient = createKernelClient(origin, {
  fetch: async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    nativeCalls.push({
      method: request.method,
      path: url.pathname,
      query: url.search,
      authorization: request.headers.get('authorization'),
      csrfHeader: request.headers.get('x-csrf-token'),
    });
    if (url.pathname === '/v1/me/realms') {
      const plan = membershipPlans.shift();
      return plan ? plan(request) : Response.json({ items: realmItems, next: null });
    }
    throw new Error(`Unexpected native request: ${request.method} ${url.pathname}`);
  },
});

const start = await import('@tanstack/react-start');
mock.module('@tanstack/react-start', () => ({
  ...start,
  createServerFn() {
    let validate: ((value: unknown) => unknown) | undefined;
    return {
      validator(next: (value: unknown) => unknown) {
        validate = next;
        return this;
      },
      handler(handler: (input: { data: unknown }) => Promise<unknown>) {
        return async (input: { data?: unknown; headers?: HeadersInit } = {}) => {
          const data = validate ? validate(input.data) : input.data;
          const headers = new Headers(requestHeaders);
          for (const [name, value] of new Headers(input.headers)) headers.set(name, value);
          if (!headers.has('cookie')) headers.set('cookie', `__Host-rezics_session=${'a'.repeat(43)}`);
          currentRequest = new Request('https://site.review.test/en/_server/review-entry', { headers });
          serverCalls.push({ data: structuredClone(data), request: currentRequest });
          return handler({ data });
        };
      },
    };
  },
}));
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => currentRequest,
  setResponseHeader: (name: string, value: string) => responseHeaders.push({ name, value }),
}));
mock.module('cloudflare:workers', () => ({ env: sessionEnv }));
const kernelModule = await import('../src/kernel/client');
mock.module('../src/kernel/client', () => ({
  ...kernelModule,
  kernelClient: () => nativeClient,
  requestLocale: () => 'en',
}));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.review.test/en/subjects/book/reviews' });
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
const previousGlobals = new Map(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { createRoot } = await import('react-dom/client');
const { sessionQuery } = await import('../src/session/query');
const { fingerprintReviewCsrf } = await import('../src/subject/write-review-lifetime');
const { WriteReviewAction } = await import('../src/subject/write-review');
const { subjectPublicationHref } = await import('../src/features/pages/subject-community-navigation');
const { readMyRealmsPageForReview } = await import('../src/community/space-actions');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');

type Session = { state: string; subject: string | null; csrfToken: string | null };
const signedIn = (subject = readerA, csrfToken: string | null = null): Session => ({
  state: 'signed-in',
  subject,
  csrfToken,
});
const realm = (n: number) => {
  const original = memberships.items[0]!;
  const realmId = `0192f3a0-6c1e-7b2a-9d4e-${String(300 + n).padStart(12, '0')}`;
  return {
    ...original,
    realmId,
    name: `Realm ${n}`,
    current: {
      ...original.current,
      destination: { ...original.current.destination, realmId },
      actions: {
        ...original.current.actions,
        enter: { ...original.current.actions.enter, path: `/v1/realms/${realmId}` },
      },
    },
  };
};
const expectedReader = async (subject = readerA, csrfToken: string | null = null) => ({
  subject,
  csrfFingerprint: await fingerprintReviewCsrf(csrfToken),
});
const settle = () =>
  act(async () => {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
  });
async function until(predicate: () => boolean, label: string) {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (predicate()) return;
    await settle();
  }
  throw new Error(`Timed out waiting for ${label}`);
}
function response(items: unknown[], next: string | null = null) {
  return Response.json({ items, next });
}
function membershipCalls() {
  return nativeCalls.filter((call) => call.path === '/v1/me/realms');
}
async function createSurface(options: { strict?: boolean; session?: Session } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  client.setQueryData(sessionQuery.queryKey, options.session ?? signedIn());
  const host = window.document.createElement('main');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  let target = { subjectId: subjectA, subjectTitle: 'Original title', locale: 'en', returnTo: returnToA };
  const action = () =>
    createElement(WriteReviewAction, {
      ...target,
      session: 'signed-in',
    });
  const tree = () =>
    createElement(
      QueryClientProvider,
      { client },
      options.strict ? createElement(StrictMode, null, action()) : action(),
    );
  const render = async (next?: Partial<typeof target>) => {
    if (next) target = { ...target, ...next };
    await act(async () => root.render(tree()));
  };
  const clickText = async (label: string) => {
    await until(
      () => [...host.querySelectorAll('button')].some((button) => button.textContent?.trim() === label),
      label,
    );
    const button = [...host.querySelectorAll('button')].find((entry) => entry.textContent?.trim() === label);
    if (!button) throw new Error(`The button is missing: ${label}`);
    await act(async () => button.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  };
  const clickWrite = () => clickText(m.thread_review_write());
  const clickRealm = async (name: string) => {
    await until(() => [...host.querySelectorAll('li')].some((item) => item.textContent?.trim() === name), name);
    const item = [...host.querySelectorAll('li')].find((entry) => entry.textContent?.trim() === name);
    const button = item?.querySelector('button');
    if (!button) throw new Error(`The Realm choice is missing: ${name}`);
    await act(async () => button.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  };
  const unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
    client.clear();
  };
  await render();
  return { client, host, render, clickText, clickWrite, clickRealm, unmount };
}

afterAll(async () => {
  await window.happyDOM.close();
  mock.restore();
  for (const [key, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('one connected review-entry preparation and chooser admits only same-prepared reads and current navigation', async () => {
  await setLocale('en', { reload: false });
  nativeCalls.length = 0;
  serverCalls.length = 0;
  credentialReads.length = 0;
  responseHeaders.length = 0;
  membershipPlans.length = 0;
  realmItems = [realm(1)];
  serverReader = readerA;
  serverCsrf = null;
  requestHeaders = {};

  // The server wrapper prepares once and carries the fingerprint from that same Request.
  const expectedA = await expectedReader(readerA, null);
  const prepared = await readMyRealmsPageForReview({ data: { expected: expectedA } });
  expect(prepared).toMatchObject({
    kind: 'ready',
    page: { signedIn: true, realms: [{ realmId: realmA, name: 'Realm 1' }] },
    provenance: expectedA,
  });
  expect(credentialReads.at(-1)).toEqual({ subject: readerA, csrfToken: null });
  expect(nativeCalls.at(-1)?.authorization).toBe(`Bearer access-${readerA}`);
  expect(nativeCalls.every((call) => call.method === 'GET' && call.csrfHeader === null)).toBe(true);
  expect(JSON.stringify(prepared)).not.toContain(`access-${readerA}`);
  expect(JSON.stringify(prepared)).not.toContain('csrfToken');

  serverReader = readerB;
  const mismatched = await readMyRealmsPageForReview({ data: { expected: expectedA } });
  expect(mismatched).toEqual({ kind: 'mismatch' });
  expect(JSON.stringify(mismatched)).not.toContain('Realm 1');

  // An externally supplied bearer can complete the native read but has no same-prepared subject
  // provenance, so the private page is withheld instead of being stamped with expected state.
  serverReader = readerA;
  const missingProvenance = await readMyRealmsPageForReview({
    data: { expected: expectedA },
    headers: { authorization: 'Bearer external-reader' },
  } as never);
  expect(missingProvenance).toEqual({ kind: 'mismatch' });
  expect(JSON.stringify(missingProvenance)).not.toContain('Realm 1');

  expect(serverCalls.every(({ data }) => !JSON.stringify(data).includes('access-'))).toBe(true);
  expect(serverCalls.every(({ data }) => !JSON.stringify(data).includes('csrfToken'))).toBe(true);

  const navigations: string[] = [];
  Object.defineProperty(window.location, 'assign', {
    configurable: true,
    value: (href: string) => navigations.push(href),
  });

  const pending = deferred<Response>();
  membershipPlans.push(() => pending.promise);
  const before = membershipCalls().length;
  const surface = await createSurface({ strict: true, session: signedIn(readerA, null) });
  try {
    expect(membershipCalls()).toHaveLength(before);
    await surface.clickWrite();
    await until(() => membershipCalls().length === before + 1, 'the pending membership read');

    const observer = new QueryObserver(surface.client, { ...sessionQuery, enabled: false });
    const stopObserver = observer.subscribe(() => undefined);
    await settle();
    stopObserver();
    expect(membershipCalls()).toHaveLength(before + 1);
    expect(navigations).toHaveLength(0);

    pending.resolve(response([realm(1)]));
    await surface.clickRealm('Realm 1');
    expect(navigations).toEqual([
      subjectPublicationHref({
        locale: 'en',
        placeId: realmA,
        subjectId: subjectA,
        kind: 'review',
        returnTo: returnToA,
      }),
    ]);

    const stale = deferred<Response>();
    membershipPlans.push(() => stale.promise);
    await act(async () => surface.client.setQueryData(sessionQuery.queryKey, signedIn(readerA, null)));
    await surface.clickWrite();
    await until(() => membershipCalls().length === before + 2, 'the pending replacement membership read');
    await act(async () =>
      notifyManager.batch(() => {
        surface.client.setQueryData(sessionQuery.queryKey, signedIn(readerB, 'csrf-b'));
        surface.client.setQueryData(sessionQuery.queryKey, signedIn(readerA, null));
      }),
    );
    await surface.render({
      subjectId: subjectB,
      subjectTitle: 'Changed title & name',
      locale: 'zh-Hant',
      returnTo: returnToB,
    });
    realmItems = Array.from({ length: 20 }, (_, index) => realm(index + 1));
    await surface.clickWrite();
    await until(
      () => surface.host.querySelectorAll('section[aria-labelledby="review-realm-heading"] li').length === 20,
      'the bounded fresh membership page',
    );
    stale.resolve(response([{ realmId: realmA, name: 'Obsolete Realm' }]));
    await settle();
    expect(surface.host.textContent).not.toContain('Obsolete Realm');
    expect(membershipCalls()).toHaveLength(before + 3);
    await surface.clickRealm('Realm 1');
    expect(navigations[1]).toBe(
      subjectPublicationHref({
        locale: 'zh-Hant',
        placeId: realmA,
        subjectId: subjectB,
        kind: 'review',
        returnTo: returnToB,
      }),
    );
    expect(nativeCalls.every(({ path }) => path === '/v1/me/realms')).toBe(true);

    await act(async () => surface.client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true }));
    await settle();
    expect(surface.host.textContent).toContain(m.thread_review_unavailable());
  } finally {
    await surface.unmount();
  }

  expect(serverCalls.every(({ data }) => !JSON.stringify(data).includes('access-'))).toBe(true);
  expect(
    responseHeaders.every(({ name, value }) => name.toLowerCase() === 'cache-control' && value === 'private, no-store'),
  ).toBe(true);
});

import { expect, mock, test } from 'bun:test';
import { act, createElement, useState } from 'react';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import type { SessionEnv } from '../src/session/client';
import type { SessionStore } from '../src/session/store';

import { loadMineFollowingPage, unfollowFollow } from '../src/library/mine-following';
import type { MineFollowingPage } from '../src/library/mine-following';
import { loadCurrentFollowState, writeFollowRecord, type FollowWriteInput } from '../src/library/follow-records';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const siteOrigin = 'https://site.example.test';
const sessionId = 'a'.repeat(43);
const csrfToken = 'A'.repeat(22);
const stamp = '2026-10-30T07:00:00.000Z';

function signedInSession() {
  return {
    async credential() {
      return { status: 'active', subject: 'alice', accessToken: 'alice-page-token', csrfToken };
    },
    async signedIn() {
      return { signedIn: true, subject: 'alice', csrfToken };
    },
  };
}

function sessionEnv(): Partial<SessionEnv> {
  const session = signedInSession();
  const sessions = {
    idFromName: (name: string) => name,
    get: () => session,
  } as unknown as DurableObjectNamespace<SessionStore>;

  return {
    SITE_ORIGINS: siteOrigin,
    AUTH_ISSUER: 'https://auth.example.test',
    API_RESOURCE: 'https://api.example.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'rezics-web-following-test',
    WEBSITE_CLIENT_KEY: 'unused-by-the-session-read',
    SESSIONS: sessions,
  };
}

function pageRequest(path: string, method = 'GET', unsafe = false): Request {
  return new Request(`${siteOrigin}${path}`, {
    method,
    headers: {
      cookie: `__Host-rezics_session=${sessionId}`,
      ...(unsafe ? { origin: siteOrigin, 'x-csrf-token': csrfToken } : {}),
    },
  });
}

test('Following reads only each requested FULL page and maps embedded targets without exposing totals', async () => {
  const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(url);
      expect(url.pathname).toBe('/v1/follows');
      expect(request.method).toBe('GET');
      expect(request.headers.get('authorization')).toBe('Bearer alice-page-token');
      expect(url.searchParams.get('view')).toBe('FULL');
      expect(url.searchParams.get('limit')).toBe('20');

      if (url.searchParams.get('cursor') === null)
        return Response.json({
          follows: [
            {
              targetId: 'subject-1',
              targetType: 'subject',
              state: 'following',
              reason: 'explicit',
              updatedAt: stamp,
              target: {
                id: 'subject-1',
                type: 'schema:Book',
                types: ['schema:Book'],
                label: { value: 'Embedded book title', language: 'en' },
                creativeWork: true,
                cover: null,
              },
            },
            {
              targetId: 'collection-1',
              targetType: 'collection',
              state: 'following',
              reason: 'explicit',
              updatedAt: stamp,
              target: { id: 'collection-1', type: 'collection', label: 'Embedded collection title' },
            },
          ],
          next: 'cursor-page-two',
        });

      expect(url.searchParams.get('cursor')).toBe('cursor-page-two');
      return Response.json({
        follows: [
          {
            targetId: realmId,
            targetType: 'realm',
            state: 'following',
            reason: 'membership',
            updatedAt: stamp,
            target: { id: realmId, type: 'realm', label: 'Reading club' },
            destination: { kind: 'realm', realmId, address: 'reading-club' },
            actions: {
              status: 'available',
              resourceType: 'community.realm',
              resourceId: realmId,
              viewerActions: [{ action: 'realm:join', operations: ['realm.join', 'realm.leave'] }],
            },
          },
          {
            targetId: 'erased-subject',
            targetType: 'subject',
            state: 'following',
            reason: 'explicit',
            updatedAt: stamp,
            target: null,
          },
        ],
        next: null,
      });
    }) as typeof fetch,
  });
  const env = sessionEnv();

  const first = await loadMineFollowingPage(client, pageRequest('/en/library/following'), env, {});
  expect(first.signedIn).toBe(true);
  expect(first.follows.map(({ targetId, targetType }) => [targetId, targetType])).toEqual([
    ['subject-1', 'subject'],
    ['collection-1', 'collection'],
  ]);
  expect(first.follows[0]?.target?.label).toEqual({ value: 'Embedded book title', language: 'en' });
  expect(first.follows[1]?.target?.label).toBe('Embedded collection title');
  expect(first.next).toBe('cursor-page-two');

  const second = await loadMineFollowingPage(client, pageRequest('/en/library/following?cursor=cursor-page-two'), env, {
    cursor: first.next ?? undefined,
  });
  expect(second.signedIn).toBe(true);
  const { prepareFollowing } = await import('../src/library/following-reading/presentation');
  const { rows } = prepareFollowing(second, 'en');
  expect(rows).toMatchObject([
    {
      follow: {
        targetId: realmId,
        targetType: 'realm',
        reason: 'membership',
        actions: {
          status: 'available',
          resourceType: 'community.realm',
          resourceId: realmId,
          viewerActions: [{ action: 'realm:join', operations: ['realm.join', 'realm.leave'] }],
        },
      },
      title: { text: 'Reading club' },
      destination: { kind: 'realm', href: '/en/realms/by-address/reading-club' },
    },
    {
      follow: { targetId: 'erased-subject', targetType: 'subject', target: null, state: 'following' },
      destination: null,
    },
  ]);
  expect(second.next).toBeNull();
  expect(requests.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'cursor-page-two']);
  expect([...first.follows, ...second.follows].every((follow) => !('followerCount' in follow))).toBe(true);
});

test('signed-out Following returns an empty private view without reading the native list', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async () => {
      throw new Error('signed-out Following must not read native follows');
    }) as typeof fetch,
  });

  const page = await loadMineFollowingPage(client, new Request(`${siteOrigin}/en/library/following`), {}, {});

  expect(page).toEqual({ signedIn: false, follows: [], next: null });
});

test('unfollow sends one authenticated native delete for the selected target', async () => {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return Response.json({ follow: { targetId: 'collection-1', state: 'unfollowed' } });
    }) as typeof fetch,
  });

  const ok = await unfollowFollow(client, pageRequest('/en/library/following', 'POST', true), sessionEnv(), {
    targetId: 'collection-1',
    idempotencyKey: '123e4567-e89b-42d3-a456-426614174000',
  });

  expect(ok).toBe(true);
  expect(requests).toHaveLength(1);
  expect(requests[0]?.method).toBe('DELETE');
  expect(new URL(requests[0]!.url).pathname).toBe('/v1/follows/collection-1');
  expect(requests[0]?.headers.get('authorization')).toBe('Bearer alice-page-token');
  expect(requests[0]?.headers.get('idempotency-key')).toBe(JSON.stringify('123e4567-e89b-42d3-a456-426614174000'));
});

// Install the browser before the shared rendering preload initializes portal support.
const { Window } = await import('happy-dom');
const window = new Window({ url: `${siteOrigin}/en/library/following`, width: 1280, height: 900 });
window.document.documentElement.lang = 'en';
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLAnchorElement: window.HTMLAnchorElement,
  FocusEvent: window.FocusEvent,
  KeyboardEvent: window.KeyboardEvent,
  CSS: window.CSS,
  Element: window.Element,
  Node: window.Node,
  NodeFilter: window.NodeFilter,
  Document: window.Document,
  ShadowRoot: window.ShadowRoot,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  PointerEvent: window.PointerEvent,
  getComputedStyle: window.getComputedStyle.bind(window),
  scrollTo: window.scrollTo.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

test('Following management has a genuine discovery destination after the last unfollow and never claims a partial empty page proves an empty account', async () => {
  const requests: Request[] = [];
  const follow = {
    targetId: '01a17a3b-6b89-748f-a486-33c354ef3c9a',
    targetType: 'subject',
    state: 'following',
    reason: 'library',
    updatedAt: stamp,
    target: { id: '01a17a3b-6b89-748f-a486-33c354ef3c9a', type: 'schema:Book', label: 'Kokoro' } as {
      id: string;
      type: string;
      label: string;
    } | null,
  };
  let list = { follows: [follow], next: 'opaque-next' as string | null };
  let listStatus = 200;
  let deleteResponse = async () => Response.json({ code: 'forbidden' }, { status: 403 });
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      expect(request.headers.get('authorization')).toBe('Bearer alice-page-token');
      const url = new URL(request.url);
      if (request.method === 'GET') {
        expect(url.pathname).toBe('/v1/follows');
        expect(url.searchParams.get('view')).toBe('FULL');
        expect(url.searchParams.get('limit')).toBe('20');
        return listStatus === 200
          ? Response.json(list)
          : Response.json({ code: listStatus === 403 ? 'forbidden' : 'unavailable' }, { status: listStatus });
      }
      expect(request.method).toBe('DELETE');
      expect(url.pathname).toBe(`/v1/follows/${follow.targetId}`);
      return deleteResponse();
    },
  });
  const env = sessionEnv();
  const read = (cursor?: string) =>
    loadMineFollowingPage(client, pageRequest('/en/library/following'), env, { cursor });
  // Only the server-function transport/session boundary is supplied by this DOM test.
  // The page, shared control and default client consume constructed HTTP responses, not native evidence.
  const originalFollowActions = { ...(await import('../src/library/follow-actions')) };
  mock.module('../src/library/follow-actions', () => ({
    ...originalFollowActions,
    readCurrentFollowState: ({ data }: { data: { targetId: string } }) =>
      loadCurrentFollowState(client, pageRequest('/en/library/following'), env, data.targetId),
    setFollow: ({ data, headers }: { data: FollowWriteInput; headers: Record<string, string> }) => {
      expect(headers['X-CSRF-Token']).toBe(csrfToken);
      return writeFollowRecord(client, pageRequest('/en/library/following', 'POST', true), env, data);
    },
  }));
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const { sessionQuery, exposureQuery } = await import('../src/session/query');
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
  const { within } = await import('@testing-library/dom');
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document });
  const { LibraryApplicationContext } = await import('../src/library/application');
  const { libraryApplication } = await import('../src/session/library-application');
  const { MineFollowingPageView } = await import('../src/library/mine-following-page');
  const { m } = await import('../src/paraglide/messages.js');
  const initial = await read();
  let showPage!: (page: MineFollowingPage) => void;
  let showAddressRejected!: (rejected: boolean) => void;
  function Page() {
    const [page, setPage] = useState(initial);
    const [addressRejected, setRejected] = useState(false);
    showPage = setPage;
    showAddressRejected = setRejected;
    return createElement(MineFollowingPageView, {
      page,
      ...(addressRejected ? { cursor: 'x'.repeat(2049) } : {}),
      invalidAddress: addressRejected,
    });
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnMount: false } } });
  queryClient.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken });
  queryClient.setQueryData(exposureQuery.queryKey, ['personal_library']);
  const lifetime = browserObservation(queryClient);
  const stopAdmission = lifetime.subscribe(() => {});
  const admission = lifetime.getSnapshot();
  if (admission.state !== 'signed-in') throw new Error('Expected current viewer observation');
  queryClient.setQueryData(viewerExposureQuery(admission.observation).queryKey, {
    subject: 'alice',
    admitted: ['personal_library'],
  });
  const router = createRouter({
    routeTree: createRootRoute({ component: Page }),
    history: createMemoryHistory({ initialEntries: ['/library/following'] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const row = () => host.querySelector(`[data-follow-target="${follow.targetId}"]`);
  const empty = () => host.querySelector<HTMLElement>('[data-slot="empty-state"]');
  const discovery = () => within(empty()!).getByRole('link', { name: m.search_heading() });
  const more = () => within(host).getByRole<HTMLAnchorElement>('link', { name: m.library_collection_more() });
  const followButton = () =>
    within(host).queryByRole<HTMLButtonElement>('button', { name: m.library_follow_more_actions({ title: 'Kokoro' }) });
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 20));
    });
  const awaitFollowAction = async () => {
    for (let i = 0; i < 20 && (!followButton() || followButton()!.disabled); i++) await settle();
    expect(followButton()).not.toBeNull();
    expect(followButton()!.disabled).toBe(false);
  };
  const remove = async () => {
    await awaitFollowAction();
    await act(async () => user.click(followButton()!));
    const action = await within(document.body).findByRole('menuitem', { name: m.library_follow_unfollow() });
    await act(async () => user.click(action));
    await settle();
  };
  try {
    await router.load();
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(
            LibraryApplicationContext,
            { value: libraryApplication },
            createElement(RouterProvider, { router }),
          ),
        ),
      );
    });
    expect(row()?.textContent).toContain('Kokoro');
    const inspect = within(host).getByRole('button', {
      name: m.following_reading_inspect_target({ title: 'Kokoro' }),
    });
    await act(async () => inspect.click());
    const dialog = within(host).getByRole('dialog', { name: 'Kokoro' });
    const details = dialog.querySelector('details')!;
    await act(async () => details.querySelector('summary')!.click());
    expect(details.open).toBe(true);
    expect(details.textContent).toContain(m.library_follow_reason_library());
    await act(async () => within(dialog).getByRole('button', { name: m.following_reading_close() }).click());
    expect(document.activeElement).toBe(inspect);
    const search = within(host).getByRole('searchbox', { name: m.following_search_page() });
    await act(async () => user.type(search, 'KOKORO'));
    expect(row()?.textContent).toContain('Kokoro');
    await act(async () => user.type(search, '?'));
    expect(row()).toBeNull();
    expect(host.textContent).toContain(m.thread_saved_discussions_no_matches());
    expect(new URL(more().href).searchParams.get('cursor')).toBe('opaque-next');
    expect(empty()).toBeNull();
    await act(async () => user.click(within(host).getByRole('button', { name: m.favorites_filter_clear() })));
    expect(row()?.textContent).toContain('Kokoro');
    await awaitFollowAction();
    expect(empty()).toBeNull();
    await act(async () => showAddressRejected(true));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(m.library_directory_address_invalid());
    expect(
      within(host).getByRole('link', { name: m.library_directory_address_first_page() }).getAttribute('href'),
    ).toBe('/en/library/following');
    expect(row()).toBeNull();
    expect(host.textContent).not.toContain('Kokoro');
    await act(async () => showAddressRejected(false));
    expect(row()?.textContent).toContain('Kokoro');
    await awaitFollowAction();
    for (const response of [
      async () => Response.json({ code: 'forbidden' }, { status: 403 }),
      async () => Response.json({ code: 'unavailable' }, { status: 503 }),
      async () => Response.json({}),
      async () => {
        throw new TypeError('Response lost');
      },
    ]) {
      deleteResponse = response;
      await remove();
      expect(row()?.textContent).toContain('Kokoro');
      expect(host.querySelector('[role="alert"]')).not.toBeNull();
      expect(empty()).toBeNull();
      expect(host.textContent).not.toContain(m.library_follow_removed());
    }
    let resolveDelete!: (response: Response) => void;
    deleteResponse = () =>
      new Promise<Response>((resolve) => {
        resolveDelete = resolve;
      });
    await remove();
    expect(row()).not.toBeNull();
    expect(host.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(empty()).toBeNull();
    await act(async () => {
      resolveDelete(Response.json({ follow: { ...follow, state: 'unfollowed' } }));
    });
    expect(row()).toBeNull();
    expect(host.textContent).toContain(m.library_follow_removed());
    expect(empty()?.textContent).toContain(m.library_following_page_empty());
    expect(discovery()?.getAttribute('href')).toBe('/en/search');
    expect(new URL(more().href).searchParams.get('cursor')).toBe('opaque-next');
    const deletes = requests.filter((request) => request.method === 'DELETE');
    expect(deletes).toHaveLength(5);
    expect(
      deletes.every(
        (request) => request.headers.get('idempotency-key') === JSON.stringify(initial.follows[0]!.idempotencyKey),
      ),
    ).toBe(true);
    expect(requests.filter((request) => request.method === 'GET')).toHaveLength(1);

    list = { follows: [{ ...follow, state: 'unfollowed', target: null }], next: 'opaque-next' };
    const inactive = await read('opaque-current');
    await act(async () => showPage(inactive));
    expect(row()).toBeNull();
    expect(empty()?.textContent).toContain(m.library_following_page_empty());
    expect(empty()?.textContent).not.toContain(m.library_following_empty());
    expect(host.textContent).not.toContain(m.library_follow_removed());
    expect(discovery()?.getAttribute('href')).toBe('/en/search');
    expect(new URL(more().href).searchParams.get('cursor')).toBe('opaque-next');
    expect(requests.filter((request) => request.method === 'GET')).toHaveLength(2);
    expect(new URL(requests.at(-1)!.url).searchParams.get('cursor')).toBe('opaque-current');

    list = { follows: [], next: null };
    await act(async () => showPage(await read()));
    expect(empty()?.textContent).toContain(m.library_following_empty());
    expect(host.textContent).not.toContain(m.library_follow_removed());
    expect(discovery()?.getAttribute('href')).toBe('/en/search');
    const beforeSignedOut = requests.length;
    const signedOut = await loadMineFollowingPage(client, new Request(`${siteOrigin}/en/library/following`), {}, {});
    await act(async () => showPage(signedOut));
    expect(empty()).toBeNull();
    expect(requests).toHaveLength(beforeSignedOut);
    listStatus = 403;
    expect(await read()).toEqual({ signedIn: true, forbidden: true, follows: [], next: null });
    for (const status of [503]) {
      listStatus = status;
      await expect(read()).rejects.toThrow();
    }
  } finally {
    stopAdmission();
    await act(async () => root.unmount());
    queryClient.clear();
    await window.happyDOM.close();
    mock.module('../src/library/follow-actions', () => originalFollowActions);
    mock.restore();
    for (const key of Object.keys(globals)) {
      const descriptor = previous.get(key);
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

test('hidden follow targets stay a successful FULL page and never become a thrown kernel read', async () => {
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async () =>
      Response.json({
        follows: [
          {
            targetId: 'hidden-subject',
            targetType: 'subject',
            state: 'following',
            reason: 'explicit',
            updatedAt: stamp,
            target: null,
          },
          {
            targetId: 'visible-subject',
            targetType: 'subject',
            state: 'following',
            reason: 'library',
            updatedAt: stamp,
            target: { id: 'visible-subject', type: 'schema:Book', label: 'Kokoro', types: ['schema:Book'] },
          },
        ],
        next: null,
      }),
  });
  const page = await loadMineFollowingPage(client, pageRequest('/en/library/following'), sessionEnv(), {});
  expect(page.signedIn).toBe(true);
  expect(page.follows).toHaveLength(2);
  expect(page.follows[0]).toMatchObject({ targetId: 'hidden-subject', target: null, state: 'following' });
  expect(page.follows[1]?.target).toMatchObject({ id: 'visible-subject', label: 'Kokoro' });
});

test('a terminal later Following page is one bounded read without reset metadata or a whole-list count', async () => {
  const calls: Request[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async (input, init) => {
      const call = new Request(input, init);
      calls.push(call);
      return Response.json({ follows: [], next: null });
    },
  });
  const page = await loadMineFollowingPage(client, pageRequest('/en/library/following'), sessionEnv(), {
    cursor: 'terminal/page+',
  });
  expect(page).toEqual({ signedIn: true, follows: [], next: null });
  expect(calls).toHaveLength(1);
  expect(Object.fromEntries(new URL(calls[0]!.url).searchParams)).toEqual({
    view: 'FULL',
    limit: '20',
    cursor: 'terminal/page+',
  });
  expect(calls[0]!.headers.get('authorization')).toBe('Bearer alice-page-token');
  expect(calls[0]!.cache).toBe('no-store');
  expect(calls[0]!.redirect).toBe('manual');
});

test('Following marks only a successful single stale-cursor fallback and never retries the fallback or unrelated errors', async () => {
  for (const fallbackStatus of [200, 403, 409, 503]) {
    const calls: Request[] = [];
    const client = createKernelClient('https://kernel.example.test', {
      fetch: async (input, init) => {
        const call = new Request(input, init);
        calls.push(call);
        if (new URL(call.url).searchParams.has('cursor'))
          return Response.json({ code: 'stale_cursor' }, { status: 409 });
        return fallbackStatus === 200
          ? Response.json({ follows: [], next: 'new/next+' })
          : Response.json(
              { code: fallbackStatus === 409 ? 'stale_cursor' : fallbackStatus === 403 ? 'forbidden' : 'unavailable' },
              { status: fallbackStatus },
            );
      },
    });
    const result = loadMineFollowingPage(client, pageRequest('/en/library/following'), sessionEnv(), {
      cursor: 'expired/page+',
    });
    if (fallbackStatus === 200)
      expect(await result).toEqual({ signedIn: true, follows: [], next: 'new/next+', cursorReset: true });
    else if (fallbackStatus === 403)
      expect(await result).toEqual({ signedIn: true, forbidden: true, follows: [], next: null });
    else await expect(result).rejects.toThrow();
    expect(calls.map((call) => new URL(call.url).searchParams.get('cursor'))).toEqual(['expired/page+', null]);
    expect(calls.every((call) => call.headers.get('authorization') === 'Bearer alice-page-token')).toBe(true);
    expect(calls.every((call) => call.cache === 'no-store' && call.redirect === 'manual')).toBe(true);
    expect(calls.every((call) => new URL(call.url).searchParams.get('limit') === '20')).toBe(true);
  }
  for (const [cursor, status] of [
    [undefined, 409],
    ['current/page+', 503],
  ] as const) {
    let calls = 0;
    const client = createKernelClient('https://kernel.example.test', {
      fetch: async () => {
        calls++;
        return Response.json({ code: status === 409 ? 'stale_cursor' : 'unavailable' }, { status });
      },
    });
    await expect(
      loadMineFollowingPage(client, pageRequest('/en/library/following'), sessionEnv(), { cursor }),
    ).rejects.toThrow();
    expect(calls).toBe(1);
  }
});

test('one FULL Realm category page uses only exact disclosed shelves and localized, distinct actions', async () => {
  const realmId = '0192f3a0-6c1e-7b2a-9d4e-000000000099';
  const edge = (index: number, category: string) => {
    const targetId = `0192f3a0-6c1e-7b2a-9d4e-00000000000${index}`;
    return {
      targetId,
      targetType: 'realm_category',
      state: 'following',
      reason: 'explicit',
      updatedAt: stamp,
      target: { id: targetId, type: 'realm_category', label: 'Spring Press' },
      destination: { kind: 'realm_category', realmId, category },
    };
  };
  const self = edge(8, 'concepts');
  const follows = [
    edge(1, 'characters'),
    edge(2, 'works'),
    edge(3, 'concepts'),
    edge(4, 'works#private'),
    { ...edge(5, 'characters'), target: null },
    { ...edge(6, 'works'), destination: { kind: 'unavailable' } },
    { ...edge(7, 'works'), target: edge(2, 'works').target },
    { ...self, destination: { ...self.destination, realmId: self.targetId } },
    edge(9, 'social'),
  ];
  const requests: URL[] = [];
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async (input, init) => {
      requests.push(new URL(new Request(input, init).url));
      return Response.json({ follows, next: 'next/opaque+' });
    },
  });
  const result = await loadMineFollowingPage(client, pageRequest('/ja/library/following'), sessionEnv(), {
    kind: 'realm_category',
    cursor: 'current/opaque+',
  });
  const { prepareFollowing } = await import('../src/library/following-reading/presentation');
  const { rows, byId } = prepareFollowing(result, 'ja');
  expect(requests).toHaveLength(1);
  expect(requests[0]?.searchParams.get('view')).toBe('FULL');
  expect(requests[0]?.searchParams.get('targetType')).toBe('realm_category');
  expect(requests[0]?.searchParams.get('cursor')).toBe('current/opaque+');
  expect(result.next).toBe('next/opaque+');
  expect(rows.map(({ follow }) => follow.targetId)).toEqual(follows.map(({ targetId }) => targetId));
  expect(rows.slice(0, 3).map(({ targetKind }) => targetKind)).toEqual(['キャラクター', '作品', '概念']);
  expect(rows.slice(0, 3).map(({ actionTitle }) => actionTitle)).toEqual([
    'Spring Pressのキャラクター',
    'Spring Pressの作品',
    'Spring Pressの概念',
  ]);
  for (const key of ['characters', 'works', 'concepts']) {
    const row = rows.find(({ destination }) => destination?.kind === 'realm_category' && destination.category === key)!;
    expect(row.destination?.href).toBe(`/ja/realms/${realmId}?node=${key}#realm-${key}-heading`);
    expect(byId.get(row.follow.targetId)).toBe(row);
  }
  expect(byId.has(realmId)).toBe(false);
  for (const row of rows.slice(3)) {
    expect(row.destination).toBeNull();
    expect(row.targetKind).toBe('レルムのカテゴリー');
    expect(row.actionTitle).not.toContain('Spring Press');
  }
});

test('live contribution attribution names the Subject without substituting an account ID or linking a deletion', async () => {
  const account = '0192f3a0-6c1e-7b2a-9d4e-000000000022';
  const agent = '0192f3a0-6c1e-7b2a-9d4e-000000000023';
  const hidden = '0192f3a0-6c1e-7b2a-9d4e-000000000024';
  const target = { id: account, kind: 'actor', displayName: 'Mina Chen' };
  const edge = { targetType: 'subject', state: 'following', reason: 'explicit', updatedAt: stamp };
  const client = createKernelClient('https://kernel.example.test', {
    fetch: async () =>
      Response.json({
        follows: [
          { ...edge, targetId: agent, target, accountHandle: 'minac' },
          { ...edge, targetId: hidden, accountHandle: 'hidden', target: { displayName: 'Deleted account' } },
        ],
        next: null,
      }),
  });
  const page = await loadMineFollowingPage(client, pageRequest('/en/library/following'), sessionEnv(), {});
  const { prepareFollowing, displayedFollows } = await import('../src/library/following-reading/presentation');
  const { rows } = prepareFollowing(page, 'en');
  expect(rows[0]?.title.text).toBe('Mina Chen');
  const lookup = (query: string) => displayedFollows(rows, { query, order: 'original' }, 'en');
  expect(lookup('@MINAC').map((row) => row.follow.targetId)).toEqual([agent]);
  expect(lookup('hidden')).toHaveLength(0);
  expect(lookup(hidden)).toEqual([rows[1]]);
  expect(lookup('…000024')).toEqual([rows[1]]);
  expect(lookup('000024')).toEqual([rows[1]]);
  expect(lookup('00002')).toHaveLength(0);
  expect(displayedFollows(rows, { query: '', order: 'original', unavailableOnly: true }, 'en')).toEqual([rows[1]]);
  expect(JSON.stringify(rows)).not.toContain('hidden');
  expect(rows[0]?.follow.target?.accountKind).toBe('actor');
  expect(rows[0]?.destination?.href).toContain(`/en/subjects/${agent}/`);
  expect(rows[0]?.follow.target?.avatarAccountId).toBe(account);
  expect(rows[0]?.follow.target?.id).toBe(agent);
  expect(rows[0]?.destination?.href).not.toContain(account);
  expect(rows[1]?.follow.target).toBeNull();
  expect(rows[1]?.destination).toBeNull();
});

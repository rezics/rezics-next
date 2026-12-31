import { afterAll, expect, mock, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { MutedDiscussionsIO, MutedDiscussionsRead } from '../src/settings/muted-discussions-native';
import { performanceAmbientTree } from './performance-ambient';
import { installPostReadingDom } from './post-reading-dom';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const dom = installPostReadingDom();
afterAll(dom.restore);
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider } =
  await import('@tanstack/react-router');
const { sessionQuery } = await import('../src/session/query');
const { SettingsWatchesOwner } = await import('../src/settings/settings-page');
const { unavailableWatchManagement } = await import('../src/settings/watch-native');
const { clearNativeMutedDiscussion, decodeMutedDiscussionsPage, readNativeMutedDiscussions } =
  await import('../src/settings/muted-discussions-native');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale } = await import('../src/paraglide/runtime.js');

const alice = '00000000-0000-7000-8000-000000000001';
const bob = '00000000-0000-7000-8000-000000000002';
const firstMute = '00000000-0000-7000-8000-000000000010';
const hiddenMute = '00000000-0000-7000-8000-000000000011';
const firstThread = '00000000-0000-7000-8000-000000000020';
const hiddenThread = '00000000-0000-7000-8000-000000000021';
const cursor = 'opaque+/=owner-page-two';
const firstTitle = 'Evening readers';
const firstHref = `/${getLocale()}/threads/${firstThread}/evening-readers`;
const laterTitle = 'A discussion with changing access';
const laterHref = `/${getLocale()}/threads/${hiddenThread}/a-discussion-with-changing-access`;

test('native transport scopes the page and sends only the exact episode when clearing', async () => {
  const requests: { method: string; pathname: string; query: [string, string][]; body: unknown }[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer alice' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      expect(request.headers.get('authorization')).toBe('Bearer alice');
      requests.push({
        method: request.method,
        pathname: url.pathname,
        query: [...url.searchParams],
        body: request.method === 'POST' ? await request.json() : null,
      });
      if (request.method === 'POST') return new Response(null, { status: 204 });
      return Response.json({
        viewer: { accountId: alice },
        items: [
          { id: firstMute, target: { state: 'available', threadId: firstThread, title: firstTitle } },
          { id: hiddenMute, target: { state: 'withheld' } },
        ],
        next: null,
      });
    }) as typeof fetch,
  });
  const signal = new AbortController().signal;
  expect(await readNativeMutedDiscussions(client, alice, cursor, signal)).toEqual({
    kind: 'page',
    page: {
      accountId: alice,
      items: [
        { id: firstMute, target: { title: firstTitle, href: firstHref } },
        { id: hiddenMute, target: null },
      ],
      next: null,
    },
  });
  expect(await clearNativeMutedDiscussion(client, alice, hiddenMute, signal)).toBe('cleared');
  expect(requests).toEqual([
    {
      method: 'GET',
      pathname: `/v1/accounts/${alice}/notification-mutes`,
      query: [
        ['limit', '20'],
        ['cursor', cursor],
      ],
      body: null,
    },
    {
      method: 'POST',
      pathname: `/v1/accounts/${alice}/notification-mutes:clear`,
      query: [],
      body: { muteId: hiddenMute },
    },
  ]);
});

test('the native decoder rejects a foreign page, concealed target data, duplicate ids and looping cursors', () => {
  const withheld = { id: hiddenMute, target: { state: 'withheld' } };
  for (const value of [
    { viewer: { accountId: bob }, items: [withheld], next: null },
    {
      viewer: { accountId: alice },
      items: [{ ...withheld, target: { state: 'withheld', threadId: hiddenThread, title: 'Private discussion' } }],
      next: null,
    },
    { viewer: { accountId: alice }, items: [withheld, withheld], next: null },
    { viewer: { accountId: alice }, items: [withheld], next: cursor },
  ]) {
    expect(decodeMutedDiscussionsPage(value, alice, cursor)).toEqual({ kind: 'unavailable' });
  }
});

async function mount(io: MutedDiscussionsIO, csrfToken: string | null = 'csrf-alice') {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: alice, csrfToken });
  const base = createRootRoute();
  const settings = createRoute({
    getParentRoute: () => base,
    path: '/settings',
    component: () => (
      <SettingsWatchesOwner io={unavailableWatchManagement} mutedDiscussionsIO={io} initialReturn={null} />
    ),
  });
  const router = createRouter({
    routeTree: base.addChildren([settings]),
    history: createMemoryHistory({ initialEntries: ['/settings#watches'] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    await router.load();
    root.render(
      <QueryClientProvider client={client}>
        {performanceAmbientTree(<RouterProvider router={router} />)}
      </QueryClientProvider>,
    );
  });
  const region = () => host.querySelector('[aria-labelledby="settings-muted-discussions-heading"]');
  const click = async (label: string) => {
    const button = [...(region()?.querySelectorAll('button') ?? [])].find((item) => item.textContent === label || item.getAttribute('aria-label') === label);
    expect(button?.disabled).toBe(false);
    await act(async () => button?.click());
  };
  return {
    client,
    region,
    click,
    async close() {
      await act(async () => root.unmount());
      host.remove();
      client.clear();
    },
  };
}

test('Settings Watches finds saved mutes on a fresh mount and pages and clears a concealed episode', async () => {
  const reads: { accountId: string; cursor: string | null }[] = [];
  const clears: { accountId: string; muteId: string; csrfToken: string }[] = [];
  let targetWithheld = false;
  const mounted = await mount({
    read: async (accountId, pageCursor) => {
      reads.push({ accountId, cursor: pageCursor });
      return {
        kind: 'page',
        page: {
          accountId,
          items:
            pageCursor === null
              ? [{ id: firstMute, target: { title: firstTitle, href: firstHref } }]
              : clears.length
                ? []
                : [{ id: hiddenMute, target: targetWithheld ? null : { title: laterTitle, href: laterHref } }],
          next: pageCursor === null ? cursor : null,
        },
      };
    },
    clear: async (accountId, muteId, csrfToken) => {
      clears.push({ accountId, muteId, csrfToken });
      return 'cleared';
    },
  });
  try {
    expect(reads).toHaveLength(0);
    await mounted.click(m.settings_muted_discussions_show());
    expect(mounted.region()?.querySelector('a')?.getAttribute('href')).toBe(firstHref);
    await mounted.click([m.search_window_next(), m.library_window_number({ page: 2 }), m.settings_muted_discussions_heading()].join(' · '));
    expect(mounted.region()?.querySelector('a')?.getAttribute('href')).toBe(laterHref);
    targetWithheld = true;
    await mounted.click(m.settings_muted_discussions_refresh());
    expect(mounted.region()?.textContent).toContain(m.settings_muted_discussions_withheld());
    expect(mounted.region()?.textContent).not.toContain(firstTitle);
    expect(mounted.region()?.textContent).not.toContain(laterTitle);
    expect(mounted.region()?.innerHTML).not.toContain(hiddenThread);
    expect(mounted.region()?.querySelector('a')).toBeNull();
    expect(clears).toHaveLength(0);
    await mounted.click(m.settings_muted_discussions_unmute());
    expect(clears).toEqual([{ accountId: alice, muteId: hiddenMute, csrfToken: 'csrf-alice' }]);
    expect(mounted.region()?.textContent).toContain(m.settings_muted_discussions_cleared());
    expect(mounted.region()?.textContent).toContain(m.settings_muted_discussions_empty_page());
    await mounted.click([m.search_window_previous(), m.library_window_number({ page: 1 }), m.settings_muted_discussions_heading()].join(' · '));
    expect(mounted.region()?.textContent).toContain(firstTitle);
    expect(reads).toEqual([
      { accountId: alice, cursor: null },
      { accountId: alice, cursor },
      { accountId: alice, cursor },
      { accountId: alice, cursor },
      { accountId: alice, cursor: null },
    ]);
  } finally {
    await mounted.close();
  }
});

test('a failed reread retries the same page and restores only the exact retry without arming its neighbor', async () => {
  const reads: (string | null)[] = [];
  const clears: string[] = [];
  const first = { id: firstMute, target: { title: firstTitle, href: firstHref } };
  const duplicate = { id: hiddenMute, target: { title: firstTitle, href: laterHref } };
  const mounted = await mount({
    read: async (accountId, pageCursor) => {
      reads.push(pageCursor);
      if (pageCursor === null) return { kind: 'page', page: { accountId, items: [], next: cursor } };
      if (reads.length === 3) return { kind: 'unavailable' };
      const items = clears.length === 0 ? [first, duplicate] : clears.length === 1 ? [duplicate, first] : [first];
      return { kind: 'page', page: { accountId, items, next: null } };
    },
    clear: async (_accountId, muteId) => {
      clears.push(muteId);
      return clears.length === 1 ? 'unavailable' : 'cleared';
    },
  });
  const action = (id: string) =>
    mounted.region()!.querySelector<HTMLButtonElement>(`button[aria-describedby="muted-discussion-${id}"]`)!;
  try {
    await mounted.click(m.settings_muted_discussions_show());
    await mounted.click([m.search_window_next(), m.library_window_number({ page: 2 }), m.settings_muted_discussions_heading()].join(' · '));
    action(hiddenMute).focus();
    await act(async () => action(hiddenMute).click());
    expect(mounted.region()!.textContent).toContain(m.settings_muted_discussions_unconfirmed());
    expect(mounted.region()!.textContent).not.toContain(firstTitle);
    expect(document.activeElement?.textContent).toBe(m.settings_muted_discussions_refresh());
    await mounted.click(m.settings_muted_discussions_refresh());
    expect(clears).toEqual([hiddenMute]);
    expect(document.activeElement).toBe(action(hiddenMute));
    await act(async () => action(hiddenMute).click());
    expect(clears).toEqual([hiddenMute, hiddenMute]);
    expect(reads).toEqual([null, cursor, cursor, cursor, cursor]);
    expect(action(hiddenMute)).toBeNull();
    expect(document.activeElement?.textContent).toBe(m.settings_muted_discussions_cleared());
  } finally {
    await mounted.close();
  }
});

test('a late unmute read does not pull focus back from another Settings control', async () => {
  const pending = Promise.withResolvers<MutedDiscussionsRead>();
  let sent = false;
  const item = { id: firstMute, target: null };
  const mounted = await mount({
    read: async (accountId) =>
      sent ? pending.promise : { kind: 'page', page: { accountId, items: [item], next: null } },
    clear: async () => {
      sent = true;
      return 'unavailable';
    },
  });
  const other = document.createElement('button');
  document.body.append(other);
  try {
    await mounted.click(m.settings_muted_discussions_show());
    const row = mounted.region()!.querySelector<HTMLButtonElement>('li button')!;
    row.focus();
    await act(async () => row.click());
    expect(sent).toBe(true);
    other.focus();
    await act(async () => pending.resolve({ kind: 'page', page: { accountId: alice, items: [item], next: null } }));
    expect(mounted.region()!.textContent).toContain(m.settings_muted_discussions_withheld());
    expect(document.activeElement).toBe(other);
  } finally {
    other.remove();
    await mounted.close();
  }
});

test('read-only mutes explain the disabled action and keep an unnamed discussion reachable', async () => {
  const clears: string[] = [];
  const mounted = await mount(
    {
      read: async (accountId) => ({
        kind: 'page',
        page: { accountId, items: [{ id: firstMute, target: { title: '   ', href: firstHref } }], next: null },
      }),
      clear: async (_accountId, muteId) => {
        clears.push(muteId);
        return 'denied';
      },
    },
    null,
  );
  try {
    await mounted.click(m.settings_muted_discussions_show());
    const region = mounted.region()!;
    expect(region.textContent).toContain(m.rwmutevisit_read_only());
    const link = region.querySelector('a');
    expect(link?.textContent).toBe(m.threads_untitled());
    expect(link?.getAttribute('href')).toBe(firstHref);
    const action = region.querySelector<HTMLButtonElement>('li button')!;
    expect(action.textContent).toBe(m.settings_muted_discussions_unmute());
    expect(action.disabled).toBe(true);
    await act(async () => action.click());
    expect(clears).toEqual([]);
  } finally {
    await mounted.close();
  }
});

test('account replacement aborts an outstanding read and cannot expose its late page', async () => {
  const pending = Promise.withResolvers<MutedDiscussionsRead>();
  let signal: AbortSignal | undefined;
  const mounted = await mount({
    read: (_accountId, _cursor, requestSignal) => {
      signal = requestSignal;
      return pending.promise;
    },
    clear: async () => 'denied',
  });
  try {
    await mounted.click(m.settings_muted_discussions_show());
    expect(signal?.aborted).toBe(false);
    await act(async () => {
      mounted.client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: bob, csrfToken: 'csrf-bob' });
      pending.resolve({
        kind: 'page',
        page: {
          accountId: alice,
          next: null,
          items: [{ id: firstMute, target: { title: firstTitle, href: firstHref } }],
        },
      });
    });
    expect(signal?.aborted).toBe(true);
    expect(mounted.region()).toBeNull();
  } finally {
    await mounted.close();
  }
});

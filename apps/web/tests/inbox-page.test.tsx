import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { getByRole, getByText, queryByRole } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { act, createElement, Fragment, type MouseEvent } from 'react';
import * as start from '../.storybook/react-start';
import type {
  InboxNoticeSeenAttempt,
  InboxPage,
  InboxPageQuery,
  InboxSeenAttempt,
  InboxSeenResult,
} from '../src/inbox/inbox-read';
import { readyInboxPage } from '../src/inbox/inbox-read';
import { inboxPageSearch } from '../src/inbox/route-search';
import { createBrowserInboxAmbient } from '../src/inbox/adapters/ambient.ts';
import { InboxAmbientProvider } from '../src/inbox/adapters/ambient-view.tsx';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient.ts';
import { SettingsAmbientProvider } from '../src/settings/adapters/ambient-view.tsx';
import type { NotificationPatch } from '../src/settings/preferences';

const inboxAmbient = createBrowserInboxAmbient();
const settingsAmbient = createBrowserSettingsAmbient();

let sessionSubject = 'alice';
let sessionToken = 'original-token';
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () =>
    new Request('https://site.test/en/inbox', {
      headers: { cookie: `__Host-rezics_session=${'a'.repeat(43)}` },
    }),
  setResponseHeader: () => {},
}));
mock.module('cloudflare:workers', () => ({
  env: {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'inbox-page',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({ signedIn: async () => ({ signedIn: true, subject: sessionSubject, csrfToken: sessionToken }) }),
    },
  },
}));
const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/inbox' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  NodeFilter: window.NodeFilter,
  scrollTo: () => {},
});
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterContextProvider,
  RouterProvider,
  useRouterState,
} = await import('@tanstack/react-router');
const buttonModule = await import('@rezics/ui/shadcn/button');
const OriginalButton = buttonModule.Button;
const buttonCallbacks = new Map<string, (event: MouseEvent<HTMLButtonElement>) => void>();
spyOn(buttonModule, 'Button').mockImplementation((props) => {
  if (typeof props.children === 'string' && props.onClick)
    buttonCallbacks.set(props.children, props.onClick as (event: MouseEvent<HTMLButtonElement>) => void);
  return createElement(OriginalButton, props);
});
const reads = await import('../src/inbox/inbox-read');
const countSpy = spyOn(reads, 'readUnreadCount').mockImplementation(async () => ({
  signedIn: true,
  state: 'ready',
  count: 2,
  capped: false,
  basis: 'current-visible-unread',
  witness: { kind: 'current-disclosure', at: '2026-11-04T00:00:00.000Z' },
}));
const seenCommands: InboxSeenAttempt[] = [];
spyOn(reads, 'markInboxSeen').mockImplementation(async ({ data }) => {
  seenCommands.push(data);
  return { signedIn: true } satisfies InboxSeenResult;
});
const { InboxPageView } = await import('../src/inbox/inbox-page');
const { NotificationsCard } = await import('../src/settings/notifications');
const { notificationPreferenceTarget } = await import('../src/settings/notification-target');
const { settingsPreferencePage } = await import('../src/kernel/fake/settings-notifications');
const { inboxContent } = await import('../src/inbox/adapters/presentation');
const { UnreadBadge } = await import('../src/inbox/unread-badge');
const { fetchInboxUnreadCount, inboxViewerQueryKey, unreadCountQueryFor } = await import('../src/inbox/inbox-query');
const { currentInboxViewer } = await import('../src/inbox/inbox-viewer');
const { armInboxReturn, completeInboxReturn, inboxReturnFor, restoreInboxRow, subscribeInboxReturn } =
  await import('../src/inbox/inbox-return');
const { sessionQuery } = await import('../src/session/query');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
setLocale('en', { reload: false });
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});
test('Back restores the row coordinate independently of its unread action', () => {
  const row = document.createElement('li');
  const action = document.createElement('button');
  row.append(action);
  document.body.append(row);
  const scroll = spyOn(window, 'scrollBy').mockImplementation(() => {});
  const nearest = spyOn(action, 'scrollIntoView').mockImplementation(() => {});
  try {
    const frame = (top: number, height: number) => new window.DOMRect(0, top, 124, height);
    row.getBoundingClientRect = () => frame(460, 210);
    action.getBoundingClientRect = () => frame(585, 44);
    restoreInboxRow(row, action, 160);
    expect(document.activeElement).toBe(action);
    expect(scroll).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
    expect(nearest).not.toHaveBeenCalled();
    restoreInboxRow(row, action, window.innerHeight - 20);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(nearest).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' });
  } finally {
    scroll.mockRestore();
    nearest.mockRestore();
    row.remove();
  }
});

function returnNavigation() {
  type Location = { pathname: string; state: { key: string } };
  type Navigate = (value: { fromLocation: Location; toLocation: Location }) => void;
  let navigate: Navigate = () => {
    throw new Error('Missing navigation observer');
  };
  const router = {
    subscribe(_event: string, listener: Navigate) {
      navigate = listener;
      return () => {};
    },
  };
  return { router, go: (fromLocation: Location, toLocation: Location) => navigate({ fromLocation, toLocation }) };
}

test('a post retry preserves the original notification only across the same post and detail entries', () => {
  const inbox = { pathname: '/en/inbox', state: { key: 'list' } };
  const detail = { pathname: '/en/inbox/notice', state: { key: 'notice' } };
  const source = { pathname: '/en/threads/item', href: '/en/threads/item?post=a#post-a', state: { key: 'post' } };
  for (const [retry, back] of [
    [source, detail],
    [{ ...source, state: { key: 'another-visit' } }, detail],
    [{ ...source, href: '/en/threads/item?post=b#post-b' }, detail],
    [source, { ...detail, state: { key: 'other' } }],
  ] as const) {
    const { router, go } = returnNavigation();
    armInboxReturn(router, {
      historyKey: 'list',
      selection: 'unread',
      cursor: 'older',
      noticeId: 'reply',
      source: 'detail',
      owner: { admitDeparture: () => true, isCurrent: () => true },
    });
    go(inbox, detail);
    go(detail, source);
    go(source, retry);
    go(retry, back);
    go(back, inbox);
    const receipt = inboxReturnFor(router, 'list');
    expect(receipt?.noticeId).toBe(retry === source && back === detail ? 'reply' : undefined);
    if (receipt) completeInboxReturn(router, receipt.id);
  }
});

test('input while Back waits for the current window cancels the automatic jump', () => {
  const { router, go } = returnNavigation();
  const here = { pathname: '/inbox', state: { key: 'first' } };
  const there = { pathname: '/threads/item', state: { key: 'second' } };
  for (const input of ['wheel', 'pointerdown', 'keydown', 'focusin', null]) {
    armInboxReturn(router, {
      historyKey: 'first',
      selection: 'all',
      cursor: undefined,
      noticeId: 'reply',
      rowTop: 166,
      owner: { admitDeparture: () => true, isCurrent: () => true },
    });
    go(here, there);
    document.dispatchEvent(new window.Event('wheel'));
    go(there, here);
    const receipt = inboxReturnFor(router, 'first')!;
    expect(receipt.rowTop).toBe(166);
    if (input) document.dispatchEvent(new window.Event(input));
    expect(completeInboxReturn(router, receipt.id)?.restoreFocus).toBe(input === null);
    expect(completeInboxReturn(router, receipt.id)).toBeNull();
  }
});

const notice = (id: string, unread = true, overrides: { text?: string } = {}) => ({
  id,
  unread,
  kind: 'reply',
  createdAt: '2026-10-29T10:00:00.000Z',
  actorId: 'actor',
  actorName: 'Momo',
  threadId: 'thread',
  postId: id,
  decisionId: null,
  reportId: null,
  href: `/threads/thread#post-${id}`,
  text: overrides.text ?? `Private reply ${id}`,
  unavailable: false,
});
const tick = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

async function mount(
  loadPage: (query: InboxPageQuery) => Promise<InboxPage>,
  badge = false,
  acknowledgeNotice?: (attempt: InboxNoticeSeenAttempt, csrfToken: string) => Promise<void>,
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, {
    state: 'signed-in',
    subject: 'alice',
    csrfToken: 'original-token',
  });
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/en/inbox'] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const tree = () =>
    createElement(
      SettingsAmbientProvider,
      { ambient: settingsAmbient },
      createElement(
        InboxAmbientProvider,
        { ambient: inboxAmbient },
        createElement(
          QueryClientProvider,
          { client },
          createElement(
            RouterContextProvider,
            { router },
            createElement(
              Fragment,
              null,
              badge ? createElement(UnreadBadge) : null,
              createElement(InboxPageView, {
                content: inboxContent,
                loadPage,
                ...(acknowledgeNotice ? { acknowledgeNotice } : {}),
              }),
            ),
          ),
        ),
      ),
    );
  await act(async () => {
    root.render(tree());
  });
  await tick();
  return {
    host,
    client,
    click: (label: string) =>
      act(async () => {
        const node = [...host.querySelectorAll('button')].find(
          (button) => (button.getAttribute('aria-label') ?? button.textContent) === label,
        );
        expect(node, label).toBeDefined();
        node!.click();
      }),
    rerender: () => act(async () => root.render(tree())),
    unmount: () =>
      act(async () => {
        root.unmount();
        host.remove();
      }),
  };
}

async function mountRouted(
  loadPage: (query: InboxPageQuery) => Promise<InboxPage>,
  acknowledgeNotice?: (attempt: InboxNoticeSeenAttempt, csrfToken: string) => Promise<void>,
  additionalNotices?: string,
  initialHref = '/en/inbox',
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, {
    state: 'signed-in',
    subject: 'alice',
    csrfToken: 'original-token',
  });
  const rootRoute = createRootRoute({
    component: () => createElement(Fragment, null, createElement(UnreadBadge), createElement(Outlet)),
  });
  const inboxRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/en/inbox',
    validateSearch: inboxPageSearch,
    component: () => {
      const historyKey = useRouterState({
        select: (state) => {
          const routeState = state.location.state as { key?: unknown; __TSR_key?: unknown };
          const key = typeof routeState.key === 'string' ? routeState.key : routeState.__TSR_key;
          return typeof key === 'string' ? key : state.location.href;
        },
      });
      const search = inboxRoute.useSearch();
      return createElement(InboxPageView, {
        initialAddress: search,
        loadPage,
        content: inboxContent,
        historyKey,
        ...(additionalNotices ? { additionalNotices } : {}),
        ...(acknowledgeNotice ? { acknowledgeNotice } : {}),
      });
    },
  });
  const threadRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/threads/$threadId',
    component: () => createElement('h1', null, 'Thread destination'),
  });
  const canonicalThreadRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/en/threads/$threadId/$slug',
    component: () => createElement('h1', null, 'Thread destination'),
  });
  const preferenceWrites: NotificationPatch[] = [];
  const originalPreferences = { reply: true, mention: true, thread_watch: true, publication_activity: true };
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/en/settings',
    component: () => {
      const href = useRouterState({ select: (state) => state.location.href });
      return createElement(NotificationsCard, {
        initial: settingsPreferencePage(originalPreferences, 1),
        version: 1,
        csrfToken: 'original-token',
        action: '/en/settings',
        focusKind: notificationPreferenceTarget(href),
        onVersionChange: () => undefined,
        io: {
          read: async () => {
            throw new Error('Unexpected preference read');
          },
          save: async (change) => {
            preferenceWrites.push(change.notifications);
            const notifications = { ...originalPreferences, mention: false };
            return { ok: true, notifications, version: 2, page: settingsPreferencePage(notifications, 2) };
          },
        },
      });
    },
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([inboxRoute, threadRoute, canonicalThreadRoute, settingsRoute]),
    history: createMemoryHistory({ initialEntries: [initialHref] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await router.load();
  await act(async () => {
    root.render(
      createElement(
        SettingsAmbientProvider,
        { ambient: settingsAmbient },
        createElement(
          InboxAmbientProvider,
          { ambient: inboxAmbient },
          createElement(QueryClientProvider, { client }, createElement(RouterProvider, { router })),
        ),
      ),
    );
  });
  await tick();
  const settle = async (ready: () => boolean) => {
    for (let count = 0; count < 180 && !ready(); count++)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
    if (!ready())
      throw new Error(
        `Route did not settle: ${JSON.stringify({
          href: router.state.location.href,
          matches: router.state.matches.map((match) => ({ routeId: match.routeId, status: match.status })),
          text: host.textContent?.slice(0, 500),
        })}`,
      );
  };
  const click = async (label: string) =>
    act(async () => {
      const node = [...host.querySelectorAll('button')].find(
        (button) => (button.getAttribute('aria-label') ?? button.textContent) === label,
      );
      expect(node, label).toBeDefined();
      node!.click();
    });
  return {
    host,
    client,
    router,
    preferenceWrites,
    click,
    settle,
    unmount: async () => {
      await act(async () => {
        root.unmount();
        host.remove();
      });
      client.clear();
    },
  };
}

test('All/Unread restarts without a cursor, sparse unread is not empty, and invalid cursor is a distinct restart', async () => {
  const queries: InboxPageQuery[] = [];
  const view = await mount(async (query) => {
    queries.push(query);
    if (query.selection === 'unread' && !query.cursor) return readyInboxPage([], 'sparse-next', 'alice', 'unread');
    if (query.cursor === 'sparse-next')
      return { signedIn: true, state: 'unavailable', failure: { status: 400, code: 'invalid_cursor' } };
    return readyInboxPage([notice('newest')], 'all-next', 'alice', query.selection);
  });
  try {
    expect(queries).toEqual([{ selection: 'all' }]);
    await view.click(m.inbox_triage_filter_unread());
    await tick();
    expect(queries).toEqual([{ selection: 'all' }, { selection: 'unread' }]);
    expect(view.host.textContent).toContain(m.inbox_selection_sparse());
    expect(view.host.textContent).toContain(m.inbox_triage_no_unread_loaded());
    expect(view.host.textContent).not.toContain(m.inbox_empty());
    await view.click(m.inbox_next_page());
    await tick();
    expect(queries.at(-1)).toEqual({ selection: 'unread', cursor: 'sparse-next' });
    expect(view.host.textContent).toContain(m.inbox_invalid_cursor());
  } finally {
    await view.unmount();
  }
});

test('switching to Unread keeps the applied filter and disables retained actions until the replacement arrives', async () => {
  let resolveUnread!: (page: InboxPage) => void;
  const unreadPage = new Promise<InboxPage>((resolve) => {
    resolveUnread = resolve;
  });
  const view = await mount(async (query) =>
    query.selection === 'unread' ? unreadPage : readyInboxPage([notice('old')], null, 'alice', 'all'),
  );
  try {
    const unread = [...view.host.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label') === m.inbox_triage_filter_unread(),
    )!;
    const all = [...view.host.querySelectorAll('button')].find(
      (button) => button.getAttribute('aria-label') === m.inbox_triage_filter_all(),
    )!;
    await view.click(m.inbox_triage_filter_all());
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(view.host.querySelector('[data-notice-id="old"]')).not.toBeNull();
    unread.focus();
    await view.click(m.inbox_triage_filter_unread());
    expect(document.activeElement).toBe(unread);
    expect(all.getAttribute('aria-pressed')).toBe('true');
    expect(unread.getAttribute('aria-pressed')).toBe('false');
    expect(unread.getAttribute('aria-disabled')).toBe('true');
    expect(view.host.textContent).toContain(m.inbox_loading());
    const old = view.host.querySelector('[data-notice-id="old"]')!;
    expect(old.querySelector('[data-inbox-notice-action]')?.hasAttribute('disabled')).toBe(true);
    expect(old.querySelector('a[href*="/inbox/notice"]')).toBeNull();
    await act(async () => resolveUnread(readyInboxPage([], null, 'alice', 'unread')));
    await tick();
    expect(all.getAttribute('aria-pressed')).toBe('false');
    expect(unread.getAttribute('aria-pressed')).toBe('true');
    expect(old.isConnected).toBe(false);
    expect(document.activeElement).toBe(unread);
    expect(view.host.textContent).not.toContain(m.inbox_loading());
    expect(view.host.querySelector('[data-slot="empty-state"] h2')?.textContent).toBe(
      m.inbox_triage_no_unread_loaded(),
    );
    expect(view.host.textContent).not.toContain(m.inbox_empty());
  } finally {
    await view.unmount();
  }
});

test('bulk acknowledgement uses the owner-supplied through and retries that original command', async () => {
  seenCommands.length = 0;
  const { InboxSeenError } = reads;
  let fail = true;
  spyOn(reads, 'markInboxSeen').mockImplementation(async ({ data }) => {
    seenCommands.push(data);
    if (fail) {
      fail = false;
      throw new InboxSeenError({ status: 503, retryable: true, code: 'deadline_exceeded' });
    }
    return { signedIn: true } satisfies InboxSeenResult;
  });
  const view = await mount(async () => readyInboxPage([notice('displayed'), notice('older')], null, 'alice'));
  try {
    await view.click(m.inbox_triage_mark());
    await tick();
    expect(seenCommands).toHaveLength(1);
    expect(seenCommands[0]?.through).toBe('displayed');
    expect(view.host.textContent).toContain(m.inbox_seen_unknown());
    expect(view.host.textContent).toContain(m.rwnoticeseen_range());
    const original = seenCommands[0]!;
    await view.click(m.inbox_seen_retry());
    await tick();
    expect(seenCommands).toHaveLength(2);
    expect(seenCommands[1]).toEqual(original);
    expect(view.host.textContent).toContain(m.rwnoticeseen_remaining());
    expect(view.host.textContent).not.toContain(m.inbox_triage_marked());
    expect(view.host.querySelectorAll('[data-unread="true"][data-notice-id]')).toHaveLength(2);
  } finally {
    await view.unmount();
  }
});

test('individual Retry-After survives a shorter page wait and one deliberate retry sends the same intent', async () => {
  const { InboxSeenError } = reads;
  buttonCallbacks.clear();
  let pageReads = 0;
  const attempts: InboxNoticeSeenAttempt[] = [];
  const view = await mount(
    async () => {
      pageReads += 1;
      return pageReads === 1
        ? readyInboxPage([notice('chosen')], null, 'alice')
        : { signedIn: true, state: 'unavailable', failure: { status: 503, retryable: true, retryAfter: '1' } };
    },
    false,
    async (attempt) => {
      attempts.push(attempt);
      if (attempts.length === 1) throw new InboxSeenError({ status: 503, retryable: true, retryAfter: '2' });
    },
  );
  try {
    await view.click(m.inbox_notice_mark_seen());
    await tick();
    expect(attempts).toHaveLength(1);
    const retry = buttonCallbacks.get(m.inbox_notice_seen_retry());
    expect(retry).toBeDefined();
    const retryButton = () =>
      [...view.host.querySelectorAll<HTMLButtonElement>('button')].find(
        (button) => button.textContent === m.inbox_notice_seen_retry(),
      );
    expect(retryButton()).toBeDefined();

    const viewer = currentInboxViewer(view.client)!;
    await act(async () => {
      await view.client.refetchQueries({ queryKey: inboxViewerQueryKey(viewer) });
    });
    await tick();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_050));
    });
    await act(async () => retry!(undefined as unknown as MouseEvent<HTMLButtonElement>));
    expect(attempts).toHaveLength(1);
    expect(retryButton()?.disabled).toBe(true);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1_050));
    });
    await act(async () => {
      retry!(undefined as unknown as MouseEvent<HTMLButtonElement>);
      retry!(undefined as unknown as MouseEvent<HTMLButtonElement>);
    });
    await tick();
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    expect(view.host.textContent).toContain(m.inbox_notice_marked_seen());
  } finally {
    await view.unmount();
  }
});

test('an Inbox window for another recipient exposes neither the notice nor its commands', async () => {
  const view = await mount(async () => readyInboxPage([notice('private-notice')], 'older', 'bob'));
  try {
    expect(view.host.textContent).toContain(m.inbox_read_denied());
    expect(view.host.textContent).not.toContain('private-notice');
    expect(view.host.querySelector('[data-notice-id], [data-inbox-notice-action]')).toBeNull();
    expect(queryByRole(view.host, 'button', { name: m.inbox_next_page() })).toBeNull();
  } finally {
    await view.unmount();
  }
});

test('losing the session observation retires the private list while the viewer is unknown', async () => {
  const loadPage = mock(async () => readyInboxPage([notice('private-notice')], null, 'alice'));
  const view = await mount(loadPage);
  try {
    const row = getByRole(getByRole(view.host, 'list', { name: m.inbox_heading() }), 'listitem');
    expect(row.dataset.noticeId).toBe('private-notice');
    const viewer = currentInboxViewer(view.client)!;
    await act(async () => view.client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true }));
    await tick();
    expect(viewer.isCurrent()).toBe(false);
    expect(getByText(view.host, m.inbox_loading()).getAttribute('aria-busy')).toBe('true');
    expect(row.isConnected).toBe(false);
    expect(queryByRole(view.host, 'list', { name: m.inbox_heading() })).toBeNull();
    expect(loadPage).toHaveBeenCalledTimes(1);
  } finally {
    await view.unmount();
  }
});

test('A to B to A retires individual acknowledgement custody and fences its late completion', async () => {
  let finishOld: (() => void) | undefined;
  const oldCompletion = new Promise<void>((resolve) => {
    finishOld = resolve;
  });
  const attempts: InboxNoticeSeenAttempt[] = [];
  const view = await mount(
    async () => readyInboxPage([notice('chosen')], null, 'alice'),
    false,
    async (attempt) => {
      attempts.push(attempt);
      if (attempts.length === 1) await oldCompletion;
    },
  );
  try {
    await view.click(m.inbox_notice_mark_seen());
    expect(attempts).toHaveLength(1);
    await act(async () => {
      view.client.setQueryData(sessionQuery.queryKey, {
        state: 'signed-in',
        subject: 'bob',
        csrfToken: 'bob-token',
      });
      view.client.setQueryData(sessionQuery.queryKey, {
        state: 'signed-in',
        subject: 'alice',
        csrfToken: 'original-token',
      });
    });
    await view.rerender();
    await tick();
    finishOld!();
    await tick();
    expect(view.host.textContent).not.toContain(m.inbox_notice_marked_seen());
    await view.click(m.inbox_notice_mark_seen());
    await tick();
    expect(attempts).toHaveLength(2);
    expect(attempts[1]!.accountId).toBe('alice');
    expect(attempts[1]!.noticeId).toBe('chosen');
    expect(attempts[1]!.idempotencyKey).not.toBe(attempts[0]!.idempotencyKey);
  } finally {
    finishOld?.();
    await view.unmount();
  }
});

const nativeCount = (
  count: number,
  extras: { capped?: boolean; basis?: 'current-visible-unread' | 'current-visible-lower-bound' } = {},
) => ({
  signedIn: true as const,
  state: 'ready' as const,
  count,
  capped: extras.capped ?? false,
  basis: extras.basis ?? 'current-visible-unread',
  witness: { kind: 'current-disclosure' as const, at: '2026-11-04T00:00:00.000Z' },
});

test('a failed unread summary stays unavailable on a usable page, and Retry-After blocks count IO until a deliberate eligible retry', async () => {
  seenCommands.length = 0;
  const clock = Date.now;
  let now = Date.parse('2026-11-05T00:00:00.000Z');
  Date.now = () => now;
  let countReads = 0;
  countSpy.mockImplementation(async () => {
    countReads += 1;
    return countReads === 1
      ? { signedIn: true, state: 'unavailable', failure: { status: 503, retryAfter: '5' } }
      : nativeCount(4);
  });
  let pageReads = 0;
  const view = await mount(async () => {
    pageReads += 1;
    return readyInboxPage([notice('displayed')], null, 'alice');
  }, true);
  try {
    expect(countReads).toBe(1);
    expect(pageReads).toBe(1);
    expect(view.host.textContent).toContain(m.inbox_unread_unavailable());
    expect(view.host.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(m.inbox_unread_unavailable());
    expect(view.host.textContent).toContain('Private reply displayed');
    expect(view.host.textContent).toContain(m.inbox_triage_mark());
    const viewer = currentInboxViewer(view.client)!;
    const key = unreadCountQueryFor(viewer, inboxAmbient.now).queryKey;
    const captured = () => view.client.refetchQueries({ queryKey: key });
    await act(async () => {
      await view.client.refetchQueries({ queryKey: key });
    });
    await act(async () => {
      await captured();
    });
    await act(async () => {
      await view.client.invalidateQueries({ queryKey: key, exact: true });
    });
    expect(countReads).toBe(1);
    now += 5_000;
    expect(countReads).toBe(1);
    await view.rerender();
    await view.click(m.inbox_unread_retry());
    await tick();
    expect(countReads).toBe(2);
    expect(pageReads).toBe(1);
    const countText = m.inbox_unread_count({ count: '4' });
    const summary = getByRole(view.host, 'status', { name: m.inbox_unread_summary() });
    expect(summary.textContent).toContain(countText);
    const badgeText = getByText(view.host, countText, { selector: '.sr-only' });
    expect(badgeText.closest('[aria-hidden="true"]')).toBeNull();
    expect(seenCommands).toHaveLength(0);
    await act(async () => {
      view.client.setQueryData(sessionQuery.queryKey, {
        state: 'signed-in',
        subject: 'bob',
        csrfToken: 'original-token',
      });
    });
    await expect(fetchInboxUnreadCount(viewer, inboxAmbient.now)).rejects.toThrow('Inbox viewer changed');
  } finally {
    Date.now = clock;
    await view.unmount();
  }
});

test('ready zero and lower-bound summaries stay distinct from the selected page, and signed-out is not a zero count', async () => {
  countSpy.mockImplementation(async () => nativeCount(0));
  const divergent = await mount(async () => readyInboxPage([notice('visible')], null, 'alice'));
  try {
    expect(divergent.host.textContent).not.toContain(m.inbox_unread_none());
    expect(divergent.host.textContent).toContain(m.inbox_unread_retry());
    expect(divergent.host.textContent).toContain('Private reply visible');
  } finally {
    await divergent.unmount();
  }
  const empty = await mount(async () => readyInboxPage([notice('visible', false)], null, 'alice'));
  try {
    expect(empty.host.textContent).toContain(m.inbox_unread_none());
    expect(empty.host.textContent).not.toContain(m.inbox_empty());
    expect(empty.host.textContent).toContain('Private reply visible');
  } finally {
    await empty.unmount();
  }
  countSpy.mockImplementation(async () => nativeCount(100, { capped: true, basis: 'current-visible-lower-bound' }));
  const capped = await mount(async () => readyInboxPage([notice('visible')], null, 'alice'));
  try {
    expect(capped.host.textContent).toContain(m.inbox_unread_lower_bound({ count: '100' }));
    expect(capped.host.textContent).not.toContain(m.inbox_unread_none());
  } finally {
    await capped.unmount();
  }
  countSpy.mockImplementation(async () => ({ signedIn: false }));
  const signedOut = await mount(async () => readyInboxPage([notice('visible')], null, 'alice'));
  try {
    expect(signedOut.host.textContent).toContain(m.inbox_unread_signed_out());
    expect(signedOut.host.textContent).not.toContain(m.inbox_unread_none());
    expect(signedOut.host.textContent).toContain('Private reply visible');
  } finally {
    await signedOut.unmount();
  }
});

test('Previous and browser return re-admit the exact unread address and restore only its current notice', async () => {
  const queries: InboxPageQuery[] = [];
  const noticeAcknowledgements: InboxNoticeSeenAttempt[] = [];
  let unreadFirstPageReads = 0;
  const view = await mountRouted(
    async (query) => {
      queries.push(query);
      if (query.selection === 'all') return readyInboxPage([notice('all-first')], 'all-older', 'alice', 'all');
      if (query.cursor === 'unread-older')
        return readyInboxPage([notice('sparse-only')], 'unread-end', 'alice', 'unread');
      if (query.selection === 'unread') {
        unreadFirstPageReads += 1;
        if (unreadFirstPageReads === 1)
          return readyInboxPage(
            [notice('return-origin', true, { text: 'Original admitted notice' })],
            'unread-older',
            'alice',
            'unread',
          );
        if (unreadFirstPageReads === 2)
          return readyInboxPage(
            [notice('return-origin', true, { text: 'Previous fresh notice' }), notice('read-neighbor', false)],
            'unread-older',
            'alice',
            'unread',
          );
        return readyInboxPage(
          [notice('return-origin', true, { text: 'Current native replacement' })],
          'unread-older',
          'alice',
          'unread',
        );
      }
      throw new Error(`Unexpected inbox query: ${JSON.stringify(query)}`);
    },
    async (attempt) => {
      noticeAcknowledgements.push(attempt);
    },
  );
  const returnEvents: Array<{ phase: string | null; historyKey: string | null }> = [];
  const stopReturnEvents = subscribeInboxReturn(view.router, (receipt) =>
    returnEvents.push({ phase: receipt?.phase ?? null, historyKey: receipt?.historyKey ?? null }),
  );
  try {
    await view.settle(() => view.host.textContent?.includes('all-first') === true);
    await view.click(m.inbox_triage_filter_unread());
    await view.settle(() => view.host.textContent?.includes('Original admitted notice') === true);
    await view.click(m.inbox_next_page());
    await view.settle(() => view.host.textContent?.includes('sparse-only') === true);
    expect(view.host.textContent).toContain(m.inbox_previous_page());
    await view.click(m.inbox_previous_page());
    await view.settle(() => view.host.textContent?.includes('Previous fresh notice') === true);
    expect(view.host.textContent).toContain('read-neighbor');

    const destination = view.host.querySelector<HTMLAnchorElement>('[data-notice-id="return-origin"] a[href]');
    expect(destination?.getAttribute('href')).toBe('/threads/thread#post-return-origin');
    await act(async () => {
      destination!.dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 }));
    });
    await tick();
    expect(view.router.state.location.pathname).toBe('/threads/thread');
    await view.settle(() => view.host.textContent?.includes('Thread destination') === true);
    expect(returnEvents.map(({ phase }) => phase)).toEqual(['armed', 'departed']);
    await act(async () => view.router.history.back());
    await tick();
    expect(returnEvents.some(({ phase }) => phase === 'arrived')).toBe(true);
    await view.settle(() => view.host.textContent?.includes('Current native replacement') === true);

    expect(queries).toEqual([
      { selection: 'all' },
      { selection: 'unread' },
      { selection: 'unread', cursor: 'unread-older' },
      { selection: 'unread' },
      { selection: 'unread' },
    ]);
    expect(view.host.textContent).not.toContain('Original admitted notice');
    expect(view.host.querySelector('[data-notice-id="return-origin"]')?.textContent).toContain(
      m.inbox_return_notice_restored(),
    );
    expect(document.activeElement).toBe(
      view.host.querySelector('[data-notice-id="return-origin"] [data-inbox-notice-action]'),
    );
    expect(noticeAcknowledgements).toEqual([]);
    expect(seenCommands).toEqual([]);
  } finally {
    stopReturnEvents();
    await view.unmount();
  }
});

test('Mention re-admits a now read notice and keeps the preceding sparse page', async () => {
  const queries: InboxPageQuery[] = [];
  let nextReads = 0;
  const view = await mountRouted(
    async (query) => {
      queries.push(query);
      if (query.kind === undefined) return readyInboxPage([notice('unfiltered')], null, 'alice', query.selection);
      if (!query.cursor) return readyInboxPage([], 'mention-older', 'alice', query.selection, query.kind);
      const text = ++nextReads === 1 ? 'Selected mention' : 'Current mention';
      const item = { ...notice('older-mention', nextReads === 1, { text }), kind: 'mention' };
      return readyInboxPage([item], null, 'alice', query.selection, query.kind);
    },
    undefined,
    'Achievement notices',
  );
  try {
    await view.settle(() => view.host.textContent?.includes('unfiltered') === true);
    expect(view.host.textContent).toContain('Achievement notices');
    await view.click(m.inbox_kind_mention());
    await view.settle(() => view.host.textContent?.includes(m.inbox_selection_sparse()) === true);
    expect(view.host.textContent).not.toContain('Achievement notices');
    await view.click(m.inbox_next_page());
    await view.settle(() => view.host.textContent?.includes('Selected mention') === true);
    expect(view.host.textContent).not.toContain(m.inbox_triage_mark_help());
    const destination = view.host.querySelector<HTMLAnchorElement>('[data-notice-id="older-mention"] a[href]');
    expect(destination).not.toBeNull();
    await act(async () => {
      destination!.dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 }));
    });
    await view.settle(() => view.host.textContent?.includes('Thread destination') === true);
    await act(async () => view.router.history.back());
    await view.settle(() => view.host.textContent?.includes('Current mention') === true);
    expect(view.host.textContent).toContain(m.inbox_return_notice_restored());
    expect(document.activeElement).toBe(
      view.host.querySelector('[data-notice-id="older-mention"] a[data-slot="list-row-link"]'),
    );
    await view.click(m.inbox_previous_page());
    await view.settle(() => view.host.textContent?.includes(m.inbox_selection_sparse()) === true);
    await view.click(m.inbox_triage_filter_unread());
    await view.settle(() => view.host.textContent?.includes(m.inbox_selection_sparse()) === true);
    await view.click(m.inbox_kind_mention());
    await view.settle(() => view.host.textContent?.includes('unfiltered') === true);
    expect(view.host.textContent).toContain('Achievement notices');
    expect(queries).toEqual([
      { selection: 'all' },
      { selection: 'all', kind: 'mention' },
      { selection: 'all', kind: 'mention', cursor: 'mention-older' },
      { selection: 'all', kind: 'mention', cursor: 'mention-older' },
      { selection: 'all', kind: 'mention' },
      { selection: 'unread', kind: 'mention' },
      { selection: 'unread' },
    ]);
  } finally {
    await view.unmount();
  }
});

function threadNotice(id: string, threadId: string, kind = 'reply', unread = true, postId = id) {
  const reportId = kind === 'moderation_decision' ? 'private-report' : null;
  return {
    id,
    kind,
    createdAt: '2026-10-29T10:00:00.000Z',
    unread,
    actorId: reportId ? null : 'actor',
    actor: reportId
      ? { state: 'system', displayName: 'Moderation team', handle: null, avatar: null, avatarUrl: null }
      : {
          state: 'available',
          accountId: 'actor',
          displayName: 'Momo',
          handle: null,
          avatar: null,
          avatarUrl: null,
          automated: false,
        },
    threadId,
    postId,
    decisionId: null,
    reportId,
    target: {
      state: 'available',
      threadId,
      postId,
      boardId: 'board',
      threadTitle: 'Shared title',
      boardTitle: null,
    },
    summary: 'Discussion activity',
    actions: {
      open: reportId ? { kind: 'report_outcome', reportId } : { kind: 'thread_post', threadId, postId },
      markSeen: { method: 'POST', path: `/v1/accounts/alice/notifications/${id}:markSeen` },
    },
  };
}

async function resolvedThreadPage(rows: ReturnType<typeof threadNotice>[], next: string | null, query: InboxPageQuery) {
  const page = reads.decodeInboxPage(
    reads.nativeInboxEnvelope(rows, next, 'alice', query.selection, query.kind),
    'alice',
  );
  const resolved = await reads.resolveInboxItems(page, inboxContent.threadHref);
  return { signedIn: true as const, state: 'ready' as const, ...resolved };
}

for (const outcome of [
  'next visible',
  'sparse',
  'group dissolves',
  'moved focus',
  'pointer',
  'pointer while waiting',
  'row retry',
] as const) {
  test(`marking one Unread notice follows the refreshed list and the reader's focus: ${outcome}`, async () => {
    const chosen = threadNotice('chosen', 'origin');
    const rows =
      outcome === 'sparse'
        ? [chosen]
        : outcome === 'group dissolves'
          ? [chosen, threadNotice('next', 'origin')]
          : [
              threadNotice('earlier', 'earlier'),
              chosen,
              threadNotice('hidden-a', 'closed'),
              threadNotice('hidden-b', 'closed'),
              threadNotice('next', 'later'),
            ];
    const queries: InboxPageQuery[] = [];
    const writes: string[] = [];
    const refresh = Promise.withResolvers<void>();
    const countRefresh = Promise.withResolvers<void>();
    const attempts: InboxNoticeSeenAttempt[] = [];
    const mark = spyOn(reads, 'markInboxItemSeen').mockImplementation(async ({ data }) => {
      attempts.push(data);
      if (outcome === 'row retry' && attempts.length === 1)
        return { signedIn: true, failure: { status: 503, retryable: true, code: 'deadline_exceeded' } };
      writes.push(data.noticeId);
      return { signedIn: true };
    });
    const bulkWrites = seenCommands.length;
    countSpy
      .mockImplementationOnce(async () => nativeCount(rows.length))
      .mockImplementationOnce(async () => {
        if (outcome === 'next visible') await countRefresh.promise;
        return nativeCount(rows.length - writes.length);
      });
    const view = await mountRouted(
      async (query) => {
        queries.push(query);
        if (writes.length) await refresh.promise;
        return resolvedThreadPage(
          rows.filter(({ id }) => !writes.includes(id)),
          'older',
          query,
        );
      },
      undefined,
      undefined,
      '/en/inbox?selection=unread',
    );
    const action = (id: string) =>
      view.host.querySelector<HTMLButtonElement>(`[data-notice-id="${id}"] [data-inbox-notice-action]`);
    const user = userEvent.setup({ document });
    try {
      await view.settle(() => !!action('chosen'));
      const origin = action('chosen')!;
      const group = view.host.querySelector<HTMLDetailsElement>('details[data-inbox-conversation]');
      if (outcome === 'group dissolves') {
        expect(group?.contains(origin)).toBe(true);
        group!.open = true;
      } else if (outcome !== 'sparse') {
        expect(group?.open).toBe(false);
      }
      origin.focus();
      await act(async () => (outcome === 'pointer' ? user.click(origin) : user.keyboard('{Enter}')));
      if (outcome === 'row retry') {
        await view.settle(() => origin.textContent === m.inbox_notice_seen_retry());
        const row = origin.closest<HTMLElement>('[data-notice-id]')!;
        expect(getByRole(row, 'status').textContent).toBe(m.inbox_notice_seen_unknown());
        expect(document.activeElement).toBe(origin);
        expect(queries).toEqual([{ selection: 'unread' }]);
        await act(async () => user.keyboard('{Enter}'));
        expect(attempts).toHaveLength(2);
        expect(attempts[1]).toEqual(attempts[0]);
      }
      await view.settle(() => queries.length === 2);
      if (outcome !== 'pointer') {
        expect(document.activeElement).toBe(origin);
        expect(origin.disabled).toBe(false);
        await act(async () => user.keyboard('{Enter}'));
        expect(writes).toEqual(['chosen']);
      }
      const preferences = view.host.querySelector<HTMLAnchorElement>('header a')!;
      if (outcome === 'moved focus') preferences.focus();
      if (outcome === 'pointer while waiting')
        document.body.dispatchEvent(new window.PointerEvent('pointerdown', { bubbles: true }));
      await act(async () => refresh.resolve());
      await view.settle(() => !origin.isConnected);
      if (outcome === 'next visible') await act(async () => countRefresh.resolve());
      await view.settle(() =>
        outcome === 'sparse'
          ? view.host.textContent?.includes(m.inbox_selection_sparse()) === true
          : action('next')?.disabled === false,
      );
      const heading = getByRole(view.host, 'heading', { name: m.inbox_heading(), level: 1 });
      if (outcome === 'next visible' || outcome === 'row retry') {
        expect(document.activeElement).toBe(action('next'));
        expect(view.host.querySelector<HTMLDetailsElement>('details[data-inbox-conversation]')?.open).toBe(false);
      } else if (outcome === 'group dissolves') {
        expect(action('next')?.closest('details')).toBeNull();
        expect(document.activeElement).toBe(action('next'));
      } else if (outcome === 'sparse') {
        expect(document.activeElement).toBe(heading);
        expect(view.host.textContent).toContain(m.inbox_selection_sparse());
      } else if (outcome === 'moved focus') {
        expect(document.activeElement).toBe(preferences);
      } else {
        expect(document.activeElement).not.toBe(action('next'));
        expect(document.activeElement).not.toBe(heading);
      }
      expect(writes).toEqual(['chosen']);
      expect(seenCommands).toHaveLength(bulkWrites);
      expect(queries).toEqual([{ selection: 'unread' }, { selection: 'unread' }]);
    } finally {
      refresh.resolve();
      countRefresh.resolve();
      await view.unmount();
      mark.mockRestore();
    }
  });
}

test('Inbox catches up on one exact conversation and acknowledges only the selected notice', async () => {
  const attempts: InboxNoticeSeenAttempt[] = [];
  const acknowledged = new Set<string>();
  const fromThread = (id: string, threadId: string, kind = 'reply') =>
    threadNotice(id, threadId, kind, !acknowledged.has(id));
  const view = await mountRouted(
    async (query) => {
      const rows = [
        { ...fromThread('chosen', 'thread'), summary: 'New reading list' },
        fromThread('other-thread', 'different'),
        { ...fromThread('sibling', 'thread'), summary: 'Updated reading order' },
        fromThread('private-outcome', 'thread', 'moderation_decision'),
        fromThread('board-update', 'thread', 'publication_activity'),
      ];
      return resolvedThreadPage(query.kind ? [] : rows, null, query);
    },
    async (attempt) => {
      attempts.push(attempt);
      acknowledged.add(attempt.noticeId);
    },
  );
  const group = () => view.host.querySelector<HTMLDetailsElement>('details[data-inbox-conversation]');
  const row = (id: string) => view.host.querySelector<HTMLElement>(`[data-notice-id="${id}"]`);
  const action = () => row('chosen')?.querySelector<HTMLButtonElement>('[data-inbox-notice-action]');
  try {
    await view.settle(() => !!group());
    expect(view.host.querySelectorAll('details[data-inbox-conversation]')).toHaveLength(1);
    expect(group()?.open).toBe(false);
    const groupLabel = () => group()?.querySelector('summary')?.textContent;
    expect(groupLabel()).toContain(m.inbox_unread_count({ count: '2' }));
    expect(groupLabel()).toContain('New reading list');
    expect(group()?.textContent?.split('Shared title')).toHaveLength(2);
    expect(row('chosen')?.querySelector('a[href]')?.getAttribute('aria-label')).toContain('Shared title');
    expect(groupLabel()).not.toContain('Updated reading order');
    expect(
      [...group()!.querySelectorAll<HTMLElement>('[data-notice-id]')].map((element) => element.dataset.noticeId),
    ).toEqual(['chosen', 'sibling']);
    for (const id of ['other-thread', 'private-outcome', 'board-update'])
      expect(row(id)?.closest('details[data-inbox-conversation]')).toBeNull();

    await act(async () => {
      group()!.open = true;
      row('chosen')!
        .querySelector('a[href]')!
        .dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 }));
    });
    await view.settle(
      () => view.router.state.location.href === '/en/threads/thread/shared-title?post=chosen#post-chosen',
    );
    expect(attempts).toEqual([]);
    await act(async () => view.router.history.back());
    await view.settle(() => !!action() && document.activeElement === action());
    expect(group()?.open).toBe(true);

    await act(async () => action()!.click());
    await view.settle(() => row('chosen')?.dataset.unread === 'false');
    expect(attempts.map(({ accountId, noticeId }) => [accountId, noticeId])).toEqual([['alice', 'chosen']]);
    expect(row('sibling')?.dataset.unread).toBe('true');
    expect(row('other-thread')?.dataset.unread).toBe('true');
    expect(groupLabel()).toContain(m.inbox_notice_unread());
    expect(groupLabel()).toContain('Updated reading order');
    expect(groupLabel()).not.toContain('New reading list');

    await view.click(m.inbox_kind_mention());
    await view.settle(() => !row('chosen') && !group());
  } finally {
    await view.unmount();
  }
});

test('locating an unconfirmed group member restores the exact retry without sending it', async () => {
  const attempts: InboxNoticeSeenAttempt[] = [];
  const view = await mountRouted(
    (query) => resolvedThreadPage([threadNotice('sibling', 'thread'), threadNotice('chosen', 'thread')], null, query),
    async (attempt) => {
      attempts.push(attempt);
      if (attempts.length === 1) throw new reads.InboxSeenError({ status: 503, retryable: true });
    },
  );
  try {
    await view.settle(() => !!view.host.querySelector('details[data-inbox-conversation]'));
    const group = view.host.querySelector<HTMLDetailsElement>('details[data-inbox-conversation]')!;
    const chosen = group.querySelector<HTMLElement>('[data-notice-id="chosen"]')!;
    const sibling = group.querySelector<HTMLElement>('[data-notice-id="sibling"]')!;
    group.open = true;
    await act(async () => getByRole(chosen, 'button', { name: m.inbox_notice_mark_seen() }).click());
    await view.settle(() => !!queryByRole(view.host, 'button', { name: m.rwnoticeseen_find() }));
    group.open = false;
    const find = getByRole(view.host, 'button', { name: m.rwnoticeseen_find() });
    find.focus();
    await act(async () => find.click());
    expect(group.open).toBe(true);
    const retry = getByRole(chosen, 'button', { name: m.inbox_notice_seen_retry() });
    expect(document.activeElement).toBe(retry);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.noticeId).toBe('chosen');
    expect(chosen.dataset.unread).toBe('true');
    await act(async () => retry.click());
    await view.settle(() => chosen.dataset.unread === 'false');
    expect(attempts).toEqual([attempts[0], attempts[0]]);
    expect(sibling.dataset.unread).toBe('true');
    expect(queryByRole(view.host, 'button', { name: m.rwnoticeseen_find() })).toBeNull();
  } finally {
    await view.unmount();
  }
});

test('a grouped Inbox notice can read, set and clear the exact conversation mute', async () => {
  const threadId = '019b0000-0000-7000-8000-000000000001';
  const rows = ['selected', 'sibling', 'moderation'].map((id) => {
    const reportId = id === 'moderation' ? 'private-report' : null;
    return {
      ...notice(id),
      kind: reportId ? 'moderation_decision' : 'reply',
      threadId,
      reportId,
      href: reportId ? `/en/moderation/reports/${reportId}` : `/threads/${threadId}#post-${id}`,
      target: {
        state: 'available' as const,
        threadId,
        postId: id,
        boardId: 'board',
        threadTitle: 'Current discussion',
        boardTitle: null,
      },
      actions: {
        open: reportId
          ? { kind: 'report_outcome' as const, reportId }
          : { kind: 'thread_post' as const, threadId, postId: id },
        markSeen: { method: 'POST' as const, path: `/v1/accounts/alice/notifications/${id}:markSeen` },
      },
    };
  });
  const muteTransport = await import('../src/inbox/conversation-mute-transport');
  const preferencesTransport = await import('../src/settings/actions');
  let muted = false;
  const muteReceipt = Promise.withResolvers<void>();
  const requestMute = spyOn(muteTransport, 'requestConversationMute').mockImplementation(async ({ data }) => {
    if (data.muted === true) await muteReceipt.promise;
    muted = data.muted ?? muted;
    if (data.muted === true) throw new Error('Reply lost after accepting the change');
    return { kind: 'current', muted };
  });
  const savePreferences = spyOn(preferencesTransport, 'saveNotifications').mockImplementation(async () => {
    throw new Error('Unexpected account-wide preference write');
  });
  const acknowledge = mock(async () => {});
  const originalMarkPageCalls = seenCommands.length;
  const view = await mountRouted(async () => readyInboxPage(rows, null, 'alice'), acknowledge);
  const group = () => view.host.querySelector<HTMLDetailsElement>('details[data-inbox-conversation]');
  try {
    await view.settle(() => !!group());
    const selected = group()!.querySelector<HTMLElement>('[data-notice-id="selected"]')!;
    const moderation = view.host.querySelector<HTMLElement>('[data-notice-id="moderation"]')!;
    const options = { name: m.inbox_conversation_mute_options() };
    expect(queryByRole(moderation, 'button', options)).toBeNull();
    expect(requestMute).not.toHaveBeenCalled();

    await act(async () => {
      group()!.open = true;
      selected.querySelector<HTMLButtonElement>('[data-inbox-reason]')!.click();
    });
    const delivery = document.querySelector<HTMLElement>('[data-inbox-options-for="selected"]')!;
    expect(requestMute).not.toHaveBeenCalled();
    await act(async () => getByRole(delivery, 'button', options).click());
    const choice = (name: string) => queryByRole(delivery, 'button', { name });
    await view.settle(() => !!choice(m.inbox_conversation_mute()));
    const action = choice(m.inbox_conversation_mute())!;
    const status = getByText(delivery, m.rwmutevisit_unmuted());
    expect(status.getAttribute('role')).toBe('status');
    expect(action.getAttribute('aria-describedby')).toBe(status.id);
    action.focus();
    await act(async () => action.click());
    expect(status.textContent).toBe(m.rwmutevisit_updating());
    expect(choice(m.thread_mute_check())?.getAttribute('aria-disabled')).toBe('true');
    expect(choice(m.inbox_conversation_unmute())).toBeNull();
    await act(async () => action.click());
    await act(async () => muteReceipt.resolve());
    await view.settle(() => !!choice(m.inbox_conversation_unmute()));
    expect(status.textContent).toBe(m.rwmutevisit_muted());
    expect(document.activeElement).toBe(choice(m.thread_mute_check()));
    await act(async () => choice(m.inbox_conversation_unmute())!.click());
    await view.settle(() => !!choice(m.inbox_conversation_mute()));
    expect(status.textContent).toBe(m.rwmutevisit_unmuted());
    expect(document.activeElement).toBe(choice(m.thread_mute_check()));

    expect(requestMute.mock.calls.map(([request]) => request.data)).toEqual([
      { viewerId: 'alice', threadId },
      { viewerId: 'alice', threadId, muted: true },
      { viewerId: 'alice', threadId },
      { viewerId: 'alice', threadId, muted: false },
    ]);
    expect(requestMute.mock.calls.map(([request]) => new Headers(request.headers).get('X-CSRF-Token'))).toEqual(
      Array.from({ length: 4 }, () => 'original-token'),
    );
    expect(view.host.querySelectorAll('[data-notice-id][data-unread="true"]')).toHaveLength(3);
    expect(acknowledge).not.toHaveBeenCalled();
    expect(seenCommands).toHaveLength(originalMarkPageCalls);
    expect(savePreferences).not.toHaveBeenCalled();
    expect(view.preferenceWrites).toEqual([]);
  } finally {
    await view.unmount();
    requestMute.mockRestore();
    savePreferences.mockRestore();
  }
});

test('a Mention reason opens its exact preference and returns to the fresh filtered row', async () => {
  seenCommands.length = 0;
  const queries: InboxPageQuery[] = [];
  const acknowledgements: InboxNoticeSeenAttempt[] = [];
  const view = await mountRouted(
    async (query) => {
      queries.push(query);
      if (query.kind === undefined) return readyInboxPage([notice('ordinary-reply')], null, 'alice');
      if (!query.cursor) return readyInboxPage([], 'mention-preferences', 'alice', query.selection, query.kind);
      const chosen = { ...notice('selected-mention'), kind: 'mention' };
      return readyInboxPage([chosen], null, 'alice', query.selection, query.kind);
    },
    async (attempt) => {
      acknowledgements.push(attempt);
    },
  );
  const options = () =>
    view.host.querySelector<HTMLButtonElement>('[data-notice-id="selected-mention"] [data-inbox-reason]');
  const preferenceLink = () =>
    document.querySelector<HTMLAnchorElement>(
      '[data-inbox-options-for="selected-mention"] [data-inbox-notice-preference]',
    );
  try {
    const selected = '/en/settings?notification=mention#notifications';
    expect(notificationPreferenceTarget('/en/settings?notification=moderation_decision#notifications')).toBeUndefined();
    expect(
      notificationPreferenceTarget('/en/settings?notification=mention&notification=reply#notifications'),
    ).toBeUndefined();
    await view.settle(() => view.host.textContent?.includes('ordinary-reply') === true);
    await view.click(m.inbox_kind_mention());
    await view.settle(() => view.host.textContent?.includes(m.inbox_selection_sparse()) === true);
    await view.click(m.inbox_next_page());
    await view.settle(() => options() !== null);
    expect(options()?.getAttribute('aria-expanded')).toBe('false');
    await act(async () => options()!.click());
    expect(preferenceLink()?.getAttribute('href')).toBe(selected);
    expect(preferenceLink()?.textContent).toBe(m.settings_notification_mention());
    await act(async () => {
      preferenceLink()!.dispatchEvent(new window.MouseEvent('click', { bubbles: true, button: 0 }));
    });
    await view.settle(() => view.router.state.location.href === selected);
    const mention = getByRole(view.host, 'switch', { name: m.settings_notification_mention() });
    expect(document.activeElement).toBe(mention);
    await act(async () => mention.click());
    await view.settle(() => view.preferenceWrites.length === 1);
    expect(view.preferenceWrites).toEqual([{ mention: false }]);
    expect(getByRole(view.host, 'switch', { name: m.settings_notification_reply() }).getAttribute('aria-checked')).toBe(
      'true',
    );
    await act(async () => view.router.history.back());
    await view.settle(() => view.host.textContent?.includes(m.inbox_return_notice_restored()) === true);
    await view.settle(() => !!preferenceLink() && document.activeElement === preferenceLink());
    expect(options()?.getAttribute('aria-expanded')).toBe('true');
    await act(async () =>
      preferenceLink()!.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );

    // The header must also return to this window, even though no row owns the link.
    const headerLink = () => view.host.querySelector<HTMLAnchorElement>('header a[href="/en/settings#notifications"]');
    const reads = queries.length;
    await act(async () => headerLink()!.click());
    await view.settle(() => view.router.state.location.href === '/en/settings#notifications');
    await act(async () => view.router.history.back());
    await view.settle(() => options() !== null);
    expect(document.activeElement).toBe(headerLink());
    expect(view.host.textContent).not.toContain(m.inbox_return_notice_missing());
    expect(queries.slice(reads)).toEqual([{ selection: 'all', kind: 'mention', cursor: 'mention-preferences' }]);
    expect(acknowledgements).toEqual([]);
    expect(seenCommands).toEqual([]);
  } finally {
    await view.unmount();
  }
});

test('Back to a later Unread window drops a revoked reply and offers a deliberate first-page read', async () => {
  const cursor = 'older/+opaque==';
  const first = { selection: 'unread' } as const;
  const later = { ...first, cursor };
  const origin = threadNotice('reply-notice', 'original-thread', 'reply', true, 'original-post');
  origin.target.threadTitle = 'Title before withdrawal';
  const href = '/en/threads/original-thread/title-before-withdrawal?post=original-post#post-original-post';
  const returned = Promise.withResolvers<void>();
  let total = 5;
  let countReads = 0;
  countSpy.mockImplementation(async () => {
    countReads++;
    return nativeCount(total);
  });
  const queries: InboxPageQuery[] = [];
  const acknowledge = mock(async () => {});
  const bulkWrites = seenCommands.length;
  const view = await mountRouted(
    async (query) => {
      queries.push(query);
      if (!query.cursor) return resolvedThreadPage([], cursor, query);
      expect(query.cursor).toBe(cursor);
      if (queries.length === 2) return resolvedThreadPage([origin], 'next-window', query);
      await returned.promise;
      return resolvedThreadPage([threadNotice('current-neighbor', 'current-thread')], 'next-window', query);
    },
    acknowledge,
    undefined,
    '/en/inbox?selection=unread',
  );
  const oldLink = () => view.host.querySelector<HTMLAnchorElement>(`[data-notice-id="reply-notice"] a[href="${href}"]`);
  try {
    await view.settle(() => view.host.textContent?.includes(m.inbox_selection_sparse()) === true);
    await view.click(m.inbox_next_page());
    await view.settle(() => !!oldLink());
    expect(view.host.textContent).toContain(origin.target.threadTitle);
    await act(async () => oldLink()!.click());
    await view.settle(() => view.host.textContent?.includes('Thread destination') === true);
    expect(view.router.state.location.href).toBe(href);

    expect(countReads).toBe(1);
    total = 4;
    await act(async () => view.router.history.back());
    await view.settle(() => queries.length === 3 && view.host.textContent?.includes(m.inbox_loading()) === true);
    expect(queries).toEqual([first, later, later]);
    expect(view.host.textContent).not.toContain(origin.target.threadTitle);
    expect(oldLink()).toBeNull();

    await act(async () => returned.resolve());
    await view.settle(() => view.host.textContent?.includes(m.inbox_return_notice_missing()) === true);
    expect(view.host.querySelector('[data-notice-id="current-neighbor"][data-unread="true"]')).not.toBeNull();
    expect(view.host.querySelector('[data-notice-id="reply-notice"]')).toBeNull();
    expect(view.host.textContent).not.toContain(origin.target.threadTitle);
    expect(view.host.textContent).not.toContain(m.inbox_return_notice_restored());
    expect(document.activeElement).toBe(getByRole(view.host, 'heading', { name: m.inbox_heading(), level: 1 }));
    expect(queries).toEqual([first, later, later]);

    const summary = getByRole(view.host, 'status', { name: m.inbox_unread_summary() });
    await view.settle(() => summary.textContent === m.inbox_unread_count({ count: '4' }));
    expect(countReads).toBe(2);
    await view.click(m.inbox_start_first_page());
    await view.settle(() => view.host.textContent?.includes(m.inbox_selection_sparse()) === true);
    expect(queries).toEqual([first, later, later, first]);
    expect(acknowledge).not.toHaveBeenCalled();
    expect(seenCommands).toHaveLength(bulkWrites);
  } finally {
    returned.resolve();
    await view.unmount();
  }
});

test('a validated receipt followed by failed page and count observations offers a current read, not another command', async () => {
  const noticeAttempts: InboxNoticeSeenAttempt[] = [];
  spyOn(reads, 'markInboxItemSeen').mockImplementation(async ({ data }) => {
    noticeAttempts.push(data);
    return { signedIn: true } satisfies InboxSeenResult;
  });
  let pages = 0;
  let counts = 0;
  countSpy.mockImplementation(async () => {
    counts += 1;
    return counts === 1
      ? nativeCount(2)
      : { signedIn: true, state: 'unavailable', failure: { status: 503, retryable: true, code: 'deadline_exceeded' } };
  });
  const view = await mount(async () => {
    pages += 1;
    if (pages === 2)
      return {
        signedIn: true,
        state: 'unavailable',
        failure: { status: 503, retryable: true, code: 'deadline_exceeded' },
      };
    return readyInboxPage([notice('chosen')], null, 'alice');
  });
  try {
    await view.click(m.inbox_notice_mark_seen());
    await tick();
    expect(noticeAttempts).toHaveLength(1);
    expect(view.host.textContent).toContain(m.inbox_notice_marked_seen());
    expect(view.host.textContent).toContain(m.inbox_acknowledged_observation_unavailable());
    expect(view.host.textContent).toContain(m.inbox_acknowledged_observation_stale());
    expect(view.host.textContent).not.toContain(m.inbox_notice_seen_retry());
    expect(view.host.textContent).not.toContain(m.inbox_unavailable());
    await view.click(m.rwnoticeseen_reload());
    await tick();
    expect(pages).toBe(3);
    expect(noticeAttempts).toHaveLength(1);
    expect(view.host.textContent).not.toContain(m.inbox_acknowledged_observation_unavailable());
    expect(view.host.textContent).not.toContain(m.inbox_notice_marked_seen());
    expect(view.host.querySelector('[data-notice-id="chosen"]')?.getAttribute('data-unread')).toBe('true');
  } finally {
    await view.unmount();
  }
});

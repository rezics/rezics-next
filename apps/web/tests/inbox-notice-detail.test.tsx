import { installLayoutGlobals } from './support/dom-globals.ts';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import userEvent from '@testing-library/user-event';
import { act, createElement } from 'react';
import type { NoticeInboxItem } from '@rezics/client';
import { createKernelClient } from '@rezics/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import * as start from '../.storybook/react-start';
import { performanceAmbientTree } from './performance-ambient';

let detailKernel: ReturnType<typeof createKernelClient>;
const responseHeaders = new Headers();

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://site.test/en/inbox'),
  setResponseHeader: (name: string, value: string) => responseHeaders.set(name, value),
}));
const requestBindings = { ...(await import('../src/session/request')) };
mock.module('../src/session/request', () => ({
  ...requestBindings,
  prepareSession: async () => false,
  sessionSubject: () => 'alice',
  viewerCredential: () => 'Bearer fixture-viewer',
}));
const kernelBindings = { ...(await import('../src/kernel/client')) };
mock.module('../src/kernel/client', () => ({ ...kernelBindings, kernelClient: () => detailKernel }));
mock.module('cloudflare:workers', () => ({
  env: {
    AUTH_ISSUER: 'https://auth.test',
    API_RESOURCE: 'https://kernel.test',
    WEBSITE_SCOPES: 'openid',
    WEBSITE_CLIENT_ID: 'inbox-detail',
    WEBSITE_CLIENT_KEY: '{}',
    SESSIONS: {
      idFromName: (id: string) => id,
      get: () => ({ signedIn: async () => ({ signedIn: true, subject: 'alice', csrfToken: 'token' }) }),
    },
  },
}));

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/inbox' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  HTMLButtonElement: window.HTMLButtonElement,
  NodeFilter: window.NodeFilter,
  scrollTo: window.scrollTo.bind(window),
});
const { createRoot } = await import('react-dom/client');
const { InboxNoticeDetailView } = await import('../src/inbox/inbox-notice-detail');
const { decodeInboxNotice, inboxOpenHref, nativeInboxEnvelope } = await import('../src/inbox/inbox-decode');
const { inboxPageSearch } = await import('../src/inbox/route-search');
const { MAX_INBOX_CURSOR_LENGTH } = await import('../src/inbox/inbox-work');
const { Route: inboxRoute } = await import('../src/routes/inbox');
const { Route: detailRoute } = await import('../src/routes/inbox_.notice');
const { sessionQuery } = await import('../src/session');
const { inboxContent } = await import('../src/inbox/adapters/presentation');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
setLocale('en', { reload: false });

afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  restoreDomGlobals();
});

function notice(overrides: Partial<NoticeInboxItem> = {}): NoticeInboxItem {
  return Object.assign(
    {
      id: 'notice-1',
      kind: 'reply',
      createdAt: '2026-11-03T10:00:00.000Z',
      actorId: 'actor-1',
      threadId: 'thread-1',
      postId: 'post-1',
      decisionId: null,
      reportId: null,
      actor: {
        state: 'available',
        accountId: 'actor-1',
        displayName: 'Momo Lin',
        handle: 'momo',
        avatarUrl: 'https://images.test/momo.png',
        automated: false,
      },
      target: {
        state: 'available',
        threadId: 'thread-1',
        postId: 'post-1',
        boardId: 'board-1',
        threadTitle: 'Current discussion',
        boardTitle: 'Current board',
      },
      summary: 'Momo replied in a discussion',
      actions: {
        open: { kind: 'thread_post', threadId: 'thread-1', postId: 'post-1' },
        markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications/notice-1:markSeen' },
      },
      unread: true,
    },
    overrides,
  );
}

async function mount(item: NoticeInboxItem, selection: 'all' | 'unread', cursor?: string) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      createElement(InboxNoticeDetailView, {
        notice: item,
        selection,
        content: inboxContent,
        ...(cursor ? { cursor } : {}),
      }),
    ),
  );
  return {
    host,
    unmount: () =>
      act(async () => {
        root.unmount();
        host.remove();
      }),
  };
}

test('shows the current actor, full event time and exact native post location while preserving the unread frontier', async () => {
  const view = await mount(notice(), 'unread', 'opaque/+range==');
  try {
    expect(view.host.textContent).toContain('Momo Lin');
    expect(view.host.textContent).toContain('@momo');
    expect(view.host.textContent).toContain('Current discussion · Current board');
    expect(view.host.querySelector('time')?.textContent).toMatch(/Tuesday, November 3, 2026/);
    const links = [...view.host.querySelectorAll('a')];
    expect(links[0]?.getAttribute('href')).toContain('selection=unread&cursor=opaque%2F%2Brange%3D%3D');
    expect(links[1]?.getAttribute('href')).toContain('#post-post-1');
  } finally {
    await view.unmount();
  }
});

test('a default account name appears as one handle beside the reply and its Realm', async () => {
  const reply = notice();
  if (reply.actor.state !== 'available') throw new Error('Expected an admitted reply actor');
  const view = await mount(
    notice({
      ...reply,
      actor: { ...reply.actor, displayName: 'momo' },
      summary: 'replied in a discussion',
      target: {
        ...reply.target,
        place: { kind: 'realm', id: 'realm-1', title: 'Readers', address: 'north' },
      },
    }),
    'unread',
  );
  try {
    const header = view.host.querySelector('header')!;
    expect(header.textContent).toContain('Readers · r/north · Current board');
    expect(header.textContent?.match(/momo/g)).toHaveLength(1);
    expect(header.textContent).toContain('@momo');
    expect(header.textContent).toContain(m.inbox_notice_reply_summary());
  } finally {
    await view.unmount();
  }
});

test('conceals withheld actor and target data and offers no destination', async () => {
  const view = await mount(
    notice({
      actorId: null,
      threadId: null,
      postId: null,
      actor: {
        state: 'withheld',
        displayName: 'Former or unavailable account',
        handle: null,
        avatarUrl: null,
      },
      target: {
        state: 'withheld',
        threadId: null,
        postId: null,
        boardId: null,
        threadTitle: null,
        boardTitle: null,
      },
      actions: {
        open: null,
        markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications/notice-1:markSeen' },
      },
      summary: 'A private event',
    }),
    'all',
  );
  try {
    expect(view.host.textContent).toContain(m.inbox_actor_unknown());
    expect(view.host.textContent).toContain(m.inbox_notice_target_unavailable());
    expect(view.host.textContent).not.toContain(m.inbox_notice_destination_unavailable());
    expect(view.host.textContent).not.toContain('Former or unavailable account');
    expect(view.host.textContent).not.toContain('actor-1');
    expect(view.host.textContent).not.toContain('thread-1');
    expect(view.host.querySelectorAll('a')).toHaveLength(1);
  } finally {
    await view.unmount();
  }
});

test('the mounted exact route retries only its notice and reuses the original acknowledgement key', async () => {
  const requests: Request[] = [];
  let reads = 0;
  const writes: Request[] = [];
  const lateAcknowledgement = Promise.withResolvers<Response>();
  const failure = () => Response.json({ code: 'dependency_unavailable', retryable: true }, { status: 503 });
  detailKernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      if (request.method === 'GET') {
        if (++reads === 1) return failure();
        const id = new URL(request.url).pathname.split('/').at(-1)!;
        const item = notice({ id });
        item.actions.markSeen.path = `/v1/accounts/alice/notifications/${id}:markSeen`;
        if (id !== 'notice-1' && item.actor.state === 'available') item.actor.displayName = id;
        return Response.json({ viewer: { state: 'current' }, notice: item });
      }
      writes.push(request);
      if (writes.length === 1) return failure();
      if (writes.length === 3) return lateAcknowledgement.promise;
      if (writes.length === 4) return Response.json({ code: 'not_found' }, { status: 404 });
      return new Response(null, { status: 204 });
    }) as typeof fetch,
  });
  const cache = new QueryClient();
  const invalidation = spyOn(cache, 'invalidateQueries');
  cache.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: 'token' });
  const parent = createRootRoute();
  const route = detailRoute.update({
    id: '/inbox_/notice',
    path: '/inbox/notice',
    getParentRoute: () => parent,
  } as never);
  const router = createRouter({
    routeTree: parent.addChildren([route]),
    history: createMemoryHistory({
      initialEntries: ['/inbox/notice?noticeId=notice-1&selection=unread&kind=mention&cursor=old%2B%2Fcursor'],
    }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const settle = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 10)));
  const button = (label: string) => [...host.querySelectorAll('button')].find((entry) => entry.textContent === label);
  const waitFor = async (label: string) => {
    for (let i = 0; i < 15 && !host.textContent?.includes(label); i++) await settle();
    expect(host.textContent).toContain(label);
  };
  try {
    await router.load();
    await act(async () =>
      root.render(
        performanceAmbientTree(
          createElement(QueryClientProvider, { client: cache }, createElement(RouterProvider, { router })),
        ),
      ),
    );
    await waitFor(m.inbox_retry());
    await act(async () => button(m.inbox_retry())!.click());
    await waitFor('Momo Lin');
    expect(reads).toBe(2);
    expect(writes).toHaveLength(0);
    expect(host.querySelector('a')?.getAttribute('href')).toBe(
      '/en/inbox?selection=unread&kind=mention&cursor=old%2B%2Fcursor',
    );
    expect(responseHeaders.get('cache-control')).toBe('private, no-store');
    await act(async () => button(m.inbox_notice_mark_seen())!.click());
    await waitFor(m.inbox_notice_seen_retry());
    await act(async () => button(m.inbox_notice_seen_retry())!.click());
    await waitFor(m.inbox_notice_marked_seen());
    expect(host.textContent).not.toContain(m.inbox_notice_unread());
    expect(writes).toHaveLength(2);
    expect(writes[0]!.headers.get('idempotency-key')).toBe(writes[1]!.headers.get('idempotency-key'));
    expect(writes[0]!.headers.get('idempotency-key')).toBeTruthy();
    expect(requests.map((request) => new URL(request.url).pathname)).toEqual([
      '/v1/accounts/alice/notifications/notice-1',
      '/v1/accounts/alice/notifications/notice-1',
      '/v1/accounts/alice/notifications/notice-1:markSeen',
      '/v1/accounts/alice/notifications/notice-1:markSeen',
    ]);
    const move = (noticeId: string) => act(async () => router.navigate({ href: `/inbox/notice?noticeId=${noticeId}` }));
    await move('notice-2');
    await waitFor('notice-2');
    await act(async () => button(m.inbox_notice_mark_seen())!.click());
    await waitFor(m.inbox_notice_marking_seen());
    expect(writes).toHaveLength(3);
    await move('notice-3');
    await waitFor('notice-3');
    const confirmedInvalidations = invalidation.mock.calls.length;
    await act(async () => lateAcknowledgement.resolve(new Response(null, { status: 204 })));
    await settle();
    expect(invalidation.mock.calls).toHaveLength(confirmedInvalidations);
    expect(host.textContent).not.toContain(m.inbox_notice_marked_seen());
    await act(async () => button(m.inbox_notice_mark_seen())!.click());
    await waitFor(m.inbox_notice_target_unavailable());
    expect(host.textContent).not.toContain('notice-3');
    expect(host.querySelector('a[href*="#post-"]')).toBeNull();
    expect(button(m.inbox_notice_seen_retry())).toBeUndefined();
    expect(host.querySelector('a')?.textContent).toBe(m.inbox_notice_back());
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/en/inbox?selection=all');
  } finally {
    await act(async () => root.unmount());
    cache.clear();
    host.remove();
  }
});

test('the exact decoder rejects another owner, notice or viewer envelope', () => {
  const envelope = { viewer: { state: 'current' }, notice: notice() };
  expect(decodeInboxNotice(envelope, 'alice', 'notice-1')).toEqual(envelope.notice);
  expect(() => decodeInboxNotice(envelope, 'bob', 'notice-1')).toThrow();
  expect(() => decodeInboxNotice(envelope, 'alice', 'notice-2')).toThrow();
  expect(() =>
    decodeInboxNotice({ ...envelope, viewer: { state: 'current', accountId: 'bob' } }, 'alice', 'notice-1'),
  ).toThrow();
});

test('discussion changes cannot substitute another post, a stale label or a private view definition', () => {
  const item = notice({
    kind: 'status_change',
    summary: 'changed the discussion status',
    target: { ...notice().target, status: 'Fixed' },
  });
  const decode = (notice: unknown) => decodeInboxNotice({ viewer: { state: 'current' }, notice }, 'alice', item.id);
  expect(decode(item).target.status).toBe('Fixed');
  expect(() => decode({ ...item, summary: 'cleared the discussion status' })).toThrow();
  expect(() => decode({ ...item, target: notice().target })).toThrow();
  const answer = notice({ kind: 'answer_change', summary: 'accepted an answer' });
  expect(() => decode(answer)).toThrow();
  const open = { kind: 'thread_post', threadId: answer.threadId, postId: answer.postId, revisionId: 'version-a' };
  expect(decode({ ...answer, actions: { ...answer.actions, open } }).actions.open).toEqual(open);
  expect(() =>
    decode({
      ...answer,
      actions: { ...answer.actions, open: { kind: 'thread_post', threadId: answer.threadId, postId: 'post-2' } },
    }),
  ).toThrow();
  const view = notice({ kind: 'discussion_view', summary: 'new match for a saved view' });
  expect(decode(view).summary).toBe(view.summary);
  expect(() => decode({ ...view, target: { ...view.target, viewName: 'My saved view' } })).toThrow();
});

test('geographic notices open only the admitted Subject and do not accept private context', () => {
  const item = notice({
    kind: 'geo_subscription',
    actorId: null,
    actor: {
      state: 'system',
      displayName: 'Geographic subscriptions',
      handle: null,
      avatar: null,
      avatarUrl: null,
    },
    threadId: null,
    postId: null,
    target: {
      state: 'available',
      subjectId: 'subject-1',
      threadId: null,
      postId: null,
      boardId: null,
      threadTitle: null,
      boardTitle: null,
    },
    summary: 'a place entered a subscribed area',
    actions: {
      open: { kind: 'subject', subjectId: 'subject-1' },
      markSeen: { method: 'POST', path: '/v1/accounts/alice/notifications/notice-1:markSeen' },
    },
  });
  const decode = (notice: unknown) => decodeInboxNotice({ viewer: { state: 'current' }, notice }, 'alice', item.id);
  expect(inboxOpenHref(decode(item), inboxContent.threadHref)).toStartWith('/en/subjects/subject-1/');
  expect(() => decode({ ...item, geo_context: { subscriptionId: 'private' } })).toThrow();
  expect(() =>
    decode({ ...item, actions: { ...item.actions, open: { kind: 'subject', subjectId: 'wrong-subject' } } }),
  ).toThrow();
});

async function mountFilteredNotice(cursor: string, kind?: 'reply' | 'mention') {
  const cache = new QueryClient();
  cache.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'alice', csrfToken: 'token' });
  const parent = createRootRoute();
  const detail = detailRoute.update({ path: '/en/inbox/notice', getParentRoute: () => parent } as never);
  const inbox = inboxRoute.update({ path: '/en/inbox', getParentRoute: () => parent } as never);
  const search = new URLSearchParams({ noticeId: 'notice-1', selection: 'unread', cursor });
  if (kind) search.set('kind', kind);
  const router = createRouter({
    routeTree: parent.addChildren([detail, inbox]),
    history: createMemoryHistory({ initialEntries: [`/en/inbox/notice?${search}`] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const tick = () => act(async () => new Promise<void>((resolve) => setTimeout(resolve, 10)));
  await router.load();
  await act(async () =>
    root.render(
      performanceAmbientTree(
        createElement(QueryClientProvider, { client: cache }, createElement(RouterProvider, { router })),
      ),
    ),
  );
  const waitForText = async (label: string) => {
    for (let i = 0; i < 15 && !host.textContent?.includes(label); i++) await tick();
    expect(host.textContent).toContain(label);
  };
  return {
    host,
    router,
    tick,
    waitForText,
    async unmount() {
      await act(async () => root.unmount());
      cache.clear();
      host.remove();
    },
  };
}

for (const outcome of ['post', 'filtered Inbox', 'moved focus', 'pointer'] as const) {
  test(`acknowledging a notice preserves the reader's focus choice: ${outcome}`, async () => {
    const response = Promise.withResolvers<Response>();
    const writes: string[] = [];
    const item = notice({ kind: 'mention' });
    if (outcome === 'filtered Inbox') item.actions.open = null;
    detailKernel = createKernelClient('https://kernel.test', {
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        const path = new URL(request.url).pathname;
        if (request.method === 'GET' && path === '/v1/accounts/alice/notifications/notice-1')
          return Response.json({ viewer: { state: 'current' }, notice: item });
        if (request.method !== 'POST') throw new Error(`Unexpected notice request ${request.method} ${path}`);
        writes.push(path);
        return response.promise;
      }) as typeof fetch,
    });
    const view = await mountFilteredNotice('old+/cursor=', 'mention');
    const user = userEvent.setup({ document });
    try {
      await view.waitForText(m.inbox_notice_mark_seen());
      const mark = view.host.querySelector<HTMLButtonElement>('[data-inbox-notice-action]')!;
      const back = view.host.querySelector<HTMLAnchorElement>('a')!;
      const post = view.host.querySelector<HTMLAnchorElement>('a[href*="#post-post-1"]');
      expect(back.getAttribute('href')).toBe('/en/inbox?selection=unread&kind=mention&cursor=old%2B%2Fcursor%3D');
      if (outcome === 'filtered Inbox') expect(post).toBeNull();
      else expect(post).not.toBeNull();

      mark.focus();
      await act(async () => (outcome === 'pointer' ? user.click(mark) : user.keyboard('{Enter}')));
      await view.waitForText(m.inbox_notice_marking_seen());
      expect(document.activeElement).toBe(mark);
      expect(mark.getAttribute('aria-disabled')).toBe('true');
      await act(async () => user.keyboard('{Enter}'));
      expect(writes).toEqual(['/v1/accounts/alice/notifications/notice-1:markSeen']);
      if (outcome === 'moved focus') {
        await act(async () => user.tab({ shift: true }));
        expect(document.activeElement).toBe(back);
      }

      await act(async () => response.resolve(new Response(null, { status: 204 })));
      await view.waitForText(m.inbox_notice_marked_seen());
      if (outcome === 'pointer') {
        expect(document.activeElement).not.toBe(post);
        expect(document.activeElement).not.toBe(back);
      } else {
        expect(document.activeElement).toBe(outcome === 'post' ? post : back);
      }
    } finally {
      await view.unmount();
    }
  });
}

test('Back to Inbox reopens the exact Unread Mention window for the current viewer', async () => {
  const cursor = 'old+/cursor=';
  const listRequests: URL[] = [];
  detailKernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (request.method !== 'GET') throw new Error('Navigation must leave notices unread');
      if (url.pathname.endsWith('/notifications/notice-1'))
        return Response.json({ viewer: { state: 'current' }, notice: notice({ kind: 'mention' }) });
      if (url.pathname.endsWith('/notifications')) {
        listRequests.push(url);
        const kind = url.searchParams.get('kind') === 'mention' ? 'mention' : undefined;
        const selection = url.searchParams.get('selection') === 'unread' ? 'unread' : 'all';
        return Response.json(nativeInboxEnvelope([], null, 'alice', selection, kind));
      }
      return Response.json({ code: 'dependency_unavailable' }, { status: 503 });
    }) as typeof fetch,
  });
  const view = await mountFilteredNotice(cursor, 'mention');
  const { host, router, tick } = view;
  try {
    await view.waitForText('Momo Lin');
    const back = [...host.querySelectorAll('a')].find((link) => link.textContent === m.inbox_notice_back());
    const href = back?.getAttribute('href');
    expect(href).toBe('/en/inbox?selection=unread&kind=mention&cursor=old%2B%2Fcursor%3D');
    await act(async () => router.navigate({ href: href! }));
    for (let i = 0; i < 15 && listRequests.length === 0; i++) await tick();
    expect(listRequests).toHaveLength(1);
    expect(listRequests[0]?.pathname).toBe('/v1/accounts/alice/notifications');
    expect(Object.fromEntries(listRequests[0]!.searchParams)).toEqual({
      limit: '20',
      selection: 'unread',
      kind: 'mention',
      cursor,
    });
  } finally {
    await view.unmount();
  }
});

test('reopening a withdrawn reply notice retires its source and keeps Back on the same unread window', async () => {
  const renewedRead = Promise.withResolvers<Response>();
  const methods: string[] = [];
  let exactReads = 0;
  detailKernel = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const path = new URL(request.url).pathname;
      methods.push(request.method);
      if (request.method === 'GET' && path === '/v1/accounts/alice/notifications/notice-1') {
        if (++exactReads === 1) return Response.json({ viewer: { state: 'current' }, notice: notice() });
        return renewedRead.promise;
      }
      if (request.method === 'GET' && path === '/v1/accounts/alice/notifications')
        return Response.json(nativeInboxEnvelope([], null, 'alice', 'unread', 'reply'));
      return Response.json({ code: 'not_found' }, { status: 404 });
    }) as typeof fetch,
  });
  const view = await mountFilteredNotice('reply+/cursor=', 'reply');
  const sourceText = ['Momo replied in a discussion', 'Momo Lin', 'Current discussion', 'Current board'];
  const back = '/en/inbox?selection=unread&kind=reply&cursor=reply%2B%2Fcursor%3D';
  const expectSourceRemoved = () => {
    for (const text of sourceText) expect(view.host.textContent).not.toContain(text);
    const links = [...view.host.querySelectorAll('a')];
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([[m.inbox_notice_back(), back]]);
    expect(view.host.querySelector('[data-inbox-notice-action]')).toBeNull();
  };
  try {
    await view.waitForText('Momo Lin');
    for (const text of sourceText) expect(view.host.textContent).toContain(text);
    expect(view.host.querySelector('a[href*="#post-post-1"]')).not.toBeNull();
    const backLink = view.host.querySelector('a')!;
    expect(backLink.getAttribute('href')).toBe(back);
    await act(async () => view.router.navigate({ href: backLink.getAttribute('href')! }));
    await view.waitForText(m.inbox_triage_no_unread_loaded());

    await act(async () => view.router.history.back());
    await view.waitForText(m.inbox_loading());
    expect(exactReads).toBe(2);
    expectSourceRemoved();
    await act(async () => renewedRead.resolve(Response.json({ code: 'not_found' }, { status: 404 })));
    await view.waitForText(m.inbox_notice_target_unavailable());
    expectSourceRemoved();
    expect(exactReads).toBe(2);
    expect(new Set(methods)).toEqual(new Set(['GET']));
  } finally {
    await view.unmount();
  }
});

test('Inbox search keeps only a bounded cursor under recognized filters', () => {
  const cursor = 'x'.repeat(MAX_INBOX_CURSOR_LENGTH);
  for (const kind of ['reply', 'mention', 'moderation_decision']) {
    expect(inboxPageSearch({ selection: 'unread', kind, cursor })).toEqual({ selection: 'unread', kind, cursor });
  }
  expect(inboxPageSearch({ selection: 'unread', kind: 'mention', cursor: `${cursor}x` })).toEqual({
    selection: 'unread',
    kind: 'mention',
  });
  expect(inboxPageSearch({ selection: 'unread', kind: 'unknown', cursor })).toEqual({ selection: 'unread' });
  expect(inboxPageSearch({ selection: 'unknown', kind: 'mention', cursor })).toEqual({
    selection: 'all',
    kind: 'mention',
  });
});

import { afterAll, expect, mock, test } from 'bun:test';
import { createKernelClient, SESSION_HEADER } from '@rezics/client';
import { dirname } from 'node:path';
import type { WorkbenchReader } from '../src/moderation/workbench-queue/read';
import type { ModerationDirectoryPage } from '../src/moderation/workbench-queue/directory';
import { privateReaderRouteCoordinates } from '../src/moderation/private-reader-navigation';
mock.module('cloudflare:workers', () => ({ env: {} }));
const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const browser = new Window({ url: 'https://site.test/moderation/workbench' });
const globals = {
  window: browser,
  document: browser.document,
  navigator: browser.navigator,
  HTMLElement: browser.HTMLElement,
  Element: browser.Element,
  Node: browser.Node,
  MutationObserver: browser.MutationObserver,
  scrollTo: browser.scrollTo.bind(browser),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const saved = Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
const { act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { Route } = await import('../src/routes/moderation/workbench');
const { Route: CaseRoute } = await import('../src/routes/moderation/cases.$id');
const { createWorkbenchLoader } = await import('../src/moderation/workbench-queue/route-loader');
const { readWorkbenchPage } = await import('../src/moderation/workbench-queue/read');
const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
const { prepareModerationReportRead, reportReadKey } = await import('../src/moderation/reports-read');
const { workbenchCaseInput } = await import('../src/moderation/workbench-case/read-model');
const { workbenchQueueHref, workbenchSearch } = await import('../src/moderation/workbench-queue/scope');
const { m } = await import('../src/paraglide/messages.js');
const { deLocalizeUrl, localizeUrl } = await import('../src/paraglide/runtime.js');
afterAll(async () => {
  await browser.happyDOM.close();
  for (const [key, descriptor] of saved)
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
});

test('served discovery selects a direct Board or independent Global queue, inspects an exact case and returns to its captured page', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-in', subject: 'moderator', csrfToken: null });
  const readerOrigin = { subject: 'moderator', csrfFingerprint: await privateReaderFingerprint(null) };
  const directory: ModerationDirectoryPage = {
    state: 'ready',
    source: 'native-source',
    validUntil: new Date(Date.now() + 60000).toISOString(),
    next: 'next-discovery',
    items: [
      {
        scope: { kind: 'publication', id: 'direct-board' },
        label: 'Direct Board',
        parent: { id: 'parent', label: 'Parent Realm' },
        queues: ['reports', 'appeals', 'resolved'],
        viewer: { open: 'permitted' },
      },
      {
        scope: { kind: 'catalogue' },
        label: 'Global catalogue',
        parent: null,
        queues: ['reports', 'resolved'],
        viewer: { open: 'permitted' },
      },
    ],
  };
  const report = {
    id: 'exact-report',
    target: { kind: 'post' as const, id: 'different-target' },
    revisionId: null,
    reason: 'spam',
    evidence: null,
    createdAt: '2026-11-01T00:00:00Z',
    outcome: null,
    resolvedAt: null,
  };
  const calls: string[] = [];
  const historyQueries: Record<string, string>[] = [];
  let directoryAvailable = true;
  const native = createKernelClient('https://kernel.invalid', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      expect(request.headers.get('authorization')).toBe('Bearer prepared');
      expect(init?.cache).toBe('no-store');
      const response = (data: unknown) =>
        Response.json(data, { headers: { [SESSION_HEADER]: 'native-history-source' } });
      const decision = {
        id: 'decision-receipt',
        targetId: 'retained-post',
        targetKind: 'post',
        action: 'takedown',
        statement: 'Retained native decision',
        decidedAt: '2026-11-01T00:00:00Z',
        appeal: null,
        appealDeadline: null,
        history: { reasonState: 'retained', decider: 'withheld', receipt: 'permitted', target: 'unavailable' },
      };
      if (url.pathname === '/v1/moderation-decisions/decision-receipt') {
        calls.push('decision:decision-receipt');
        expect(url.search).toBe('');
        return response({
          ...decision,
          viewer: {
            affectedAuthor: false,
            observedAt: decision.decidedAt,
            appeal: { state: 'unavailable', reason: 'not_affected_author' },
          },
          targetContext: { state: 'concealed' },
        });
      }
      expect(url.searchParams.get('limit')).toBe('20');
      if (url.pathname === '/v1/publication-places/direct-board/moderation-history') {
        calls.push('history:direct-board');
        historyQueries.push(Object.fromEntries(url.searchParams));
        return response({ entries: [decision], nextCursor: null, viewer: { kind: 'board-moderator' } });
      }
      if (url.pathname === '/v1/me/moderation-directory') {
        expect([...url.searchParams.keys()].sort()).toEqual(['cursor', 'limit', 'realmId']);
        calls.push(`directory:${url.searchParams.get('cursor')}:${url.searchParams.get('realmId')}`);
        return Response.json(directoryAvailable ? directory : { state: 'unavailable', items: [], next: null });
      }
      const board = /^\/v1\/publication-places\/([^/]+)\/reports$/.exec(url.pathname);
      if (board) {
        calls.push(`board:${board[1]}:${url.searchParams.get('cursor') ?? undefined}`);
        return Response.json({ reports: [report], next: 'queue-next' });
      }
      expect(url.pathname).toBe('/v1/catalogue/reports');
      calls.push(`catalogue:${url.searchParams.get('status')}`);
      return Response.json({ reports: [], next: null });
    }) as typeof fetch,
  });
  const read: WorkbenchReader = (search, signal) =>
    readWorkbenchPage(native, search, 'Bearer prepared', readerOrigin, signal);
  const parent = createRootRouteWithContext<{ queryClient: typeof client }>()({ component: Outlet });
  const route = Route.update({
    path: '/moderation/workbench',
    getParentRoute: () => parent,
    beforeLoad: () => {},
    head: () => ({}),
    loader: createWorkbenchLoader(read),
  } as never);
  const inspected: string[] = [];
  const caseRoute = CaseRoute.update({
    path: '/moderation/cases/$id',
    getParentRoute: () => parent,
    beforeLoad: () => {},
    head: () => ({}),
    loader: async ({
      params,
      deps,
      context,
      abortController,
      location,
    }: {
      params: { id: string };
      deps: Parameters<typeof workbenchCaseInput>[0];
      context: { queryClient: typeof client };
      abortController: AbortController;
      location: Parameters<typeof privateReaderRouteCoordinates>[0];
    }) => {
      const input = workbenchCaseInput(deps, params.id);
      inspected.push(input.reportId!);
      const page = await prepareModerationReportRead(
        context.queryClient,
        input,
        async () => ({
          readKey: reportReadKey(input),
          generation: crypto.randomUUID(),
          viewerId: 'moderator',
          readerOrigin,
          input,
          reports: [report],
          targets: [],
          revisions: [],
          next: null,
          state: 'ready',
        }),
        abortController.signal,
      );
      return { ...page, readNavigation: privateReaderRouteCoordinates(location) };
    },
  } as never);
  const original = workbenchSearch({ realm: 'original-filter', directoryCursor: 'opaque:/+frontier=' });
  const router = createRouter({
    routeTree: parent.addChildren([route, caseRoute]),
    context: { queryClient: client },
    history: createMemoryHistory({ initialEntries: [workbenchQueueHref(original)] }),
    parseSearch: (input) => Object.fromEntries(new URLSearchParams(input)),
    stringifySearch: (input) => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(input)) {
        if (typeof value === 'string') params.append(key, value);
      }
      return params.size ? '?' + params : '';
    },
    rewrite: { input: ({ url }) => deLocalizeUrl(url), output: ({ url }) => localizeUrl(url) },
  });
  const host = document.createElement('main');
  document.body.replaceChildren(host);
  const root = createRoot(host);
  const canonical = (href: string) => {
    const url = new URL(href, 'https://site.test');
    url.searchParams.sort();
    return url.pathname + url.search;
  };
  const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;
  const task = (label: string) =>
    [...host.querySelectorAll<HTMLAnchorElement>('[data-shell-context-navigation] a')].find(
      (a) => a.textContent === label,
    )!;
  const follow = async (link: HTMLAnchorElement) => {
    const url = deLocalizeUrl(new URL(link.href));
    await act(() => router.navigate({ href: url.pathname + url.search }));
  };
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      await router.load();
    });
    expect(host.textContent).toContain('Direct Board');
    const initialDirectoryReads = calls.filter((call) => call.startsWith('directory:')).length;
    const select = host.querySelector<HTMLAnchorElement>(
      '[aria-label="Direct Board: ' + m.moderation_workbench_queue_reports() + '"]',
    )!;
    expect(Object.fromEntries(new URL(select.href).searchParams)).toMatchObject({
      place: 'direct-board',
      realm: 'parent',
      directory: 'true',
      directoryRealm: 'original-filter',
      directoryCursor: original.directoryCursor,
    });
    await act(() => select.click());
    expect(router.state.location.search).toMatchObject({
      place: 'direct-board',
      realm: 'parent',
      directory: 'true',
      directoryRealm: 'original-filter',
      directoryCursor: original.directoryCursor,
    });
    await act(() => button(m.threads_next_page()).click());
    const queueLocation = canonical(router.state.location.href);
    await act(() => task(m.moderation_workbench_history()).click());
    expect(calls.at(-1)).toBe('history:direct-board');
    const historyQuery = { limit: '20', targetKind: 'all', kind: 'discussion' };
    expect(historyQueries).toEqual([historyQuery]);
    await act(() => button(m.moderation_history_open_receipt()).click());
    expect(calls.at(-1)).toBe('decision:decision-receipt');
    expect(host.textContent).toContain('Retained native decision');
    expect(host.textContent).toContain(m.moderation_target_withheld());
    await act(() => button(m.moderation_history_close_receipt()).click());
    expect(historyQueries).toEqual([historyQuery, historyQuery, historyQuery]);
    await act(() => button(m.moderation_workbench_history_return()).click());
    const returnedQueue = new URL(router.state.location.href, 'https://site.test');
    expect(returnedQueue.searchParams.get('historyReturn')).toBe('true');
    returnedQueue.searchParams.delete('historyReturn');
    expect(canonical(returnedQueue.href)).toBe(queueLocation);
    expect(router.state.location.search.historyDecision).toBeUndefined();
    await follow(host.querySelector<HTMLAnchorElement>('a[href*="/moderation/cases/"]')!);
    expect(inspected).toEqual(['exact-report']);
    expect(host.querySelector('article')).not.toBeNull();
    await follow(host.querySelector<HTMLAnchorElement>('a[href*="/moderation/workbench?"]')!);
    expect(canonical(router.state.location.href)).toBe(queueLocation);
    await act(() => task(m.moderation_directory_return()).click());
    expect(calls.filter((call) => call.startsWith('directory:'))).toEqual(
      Array(initialDirectoryReads + 1).fill('directory:opaque:/+frontier=:original-filter'),
    );
    const globalQueue = host.querySelector<HTMLAnchorElement>(
      '[aria-label="Global catalogue: ' + m.moderation_workbench_queue_resolved() + '"]',
    )!;
    await act(() => globalQueue.click());
    expect(calls.at(-1)).toBe('catalogue:resolved');
    expect(task(m.moderation_workbench_queue_appeals())).toBeUndefined();
    expect(router.state.location.search).toMatchObject({
      scope: 'catalogue',
      directoryCursor: original.directoryCursor,
    });
    await act(() => task(m.moderation_directory_return()).click());
    expect(host.textContent).toContain('Direct Board');
    await act(async () => {
      router.history.back();
      await router.load();
    });
    expect(router.state.location.search).toMatchObject({
      scope: 'catalogue',
      queue: 'resolved',
      directoryCursor: original.directoryCursor,
    });
    await act(async () => {
      router.history.forward();
      await router.load();
    });
    expect(host.textContent).toContain('Direct Board');
    directoryAvailable = false;
    await act(() => router.invalidate({ sync: true }));
    expect(host.textContent).toContain(m.moderation_directory_continuation_failed());
    expect(host.querySelector('[data-moderation-scope]')).toBeNull();
    await act(() => router.navigate({ href: workbenchQueueHref(workbenchSearch({ place: 'manual-board' })) }));
    expect(calls.at(-1)).toBe('board:manual-board:undefined');
    expect(host.querySelector('a[href*="/moderation/cases/"]')).not.toBeNull();
  } finally {
    await act(() => root.unmount());
    client.clear();
  }
});

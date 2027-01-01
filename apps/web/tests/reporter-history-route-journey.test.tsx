import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import * as start from '../.storybook/react-start';
import type { ReporterHistoryRead } from '../src/moderation/reporter-history/journey';
import type { ReporterHistoryQuery } from '../src/moderation/reporter-history/model';

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { Window } = await import('happy-dom');

test('served operands, exact own status and recovery form one fresh private route journey', async () => {
  const window = new Window({ url: 'https://site.test/moderation/reports' });
  window.scrollTo = () => undefined;
  const restoreDomGlobals = installReactGlobals(
    window,
    {
      MutationObserver: window.MutationObserver,
      scrollTo: window.scrollTo,
      getComputedStyle: window.getComputedStyle.bind(window),
    },
    { preserveWritability: true },
  );
  const { act } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { waitFor } = await import('@testing-library/dom');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
    await import('@tanstack/react-router');
  const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { privateReaderFingerprint } = await import('../src/moderation/private-reader-origin');
  const historyServer = await import('../src/moderation/reporter-history/server');
  const statusServer = await import('../src/moderation/reporter-status-read');
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  const reportId = '11111111-1111-8111-8111-123411111111';
  const otherId = '33333333-3333-8333-8333-345633333333';
  const targetId = '22222222-2222-7222-8222-234522222222';
  const origin = {
    subject: '44444444-4444-8444-8444-345644444444',
    csrfFingerprint: await privateReaderFingerprint('credential'),
  };
  cache.setQueryData(['session'], { state: 'signed-in', subject: origin.subject, csrfToken: 'credential' });
  const browser = browserObservation(cache);
  const stopBrowser = browser.subscribeCache(() => {});
  const admission = browser.getSnapshot();
  if (admission.state !== 'signed-in') throw new Error('Expected prepared reporter');
  cache.setQueryData(viewerExposureQuery(admission.observation).queryKey, { subject: origin.subject, admitted: [] });
  const reads: ReporterHistoryQuery[] = [];
  const cursor = 'opaque/+%2F ?frontier=two';
  const third = 'native window three';
  let failNext = true;
  let mode: 'ready' | 'preparing' | 'expired' | 'sparse' = 'ready';
  let resolveLate: (() => void) | undefined;
  let gate: Promise<void> | undefined;
  const read = async ({ data: query }: { data: ReporterHistoryQuery }): Promise<ReporterHistoryRead> => {
    reads.push({ ...query });
    const sparse = mode === 'sparse' && query.cursor === cursor;
    const capturedMode = mode === 'sparse' ? 'ready' : mode;
    if (gate) await gate;
    if (query.cursor === cursor && failNext) {
      failNext = false;
      return { readerOrigin: origin, result: { state: 'unavailable' } };
    }
    if (capturedMode === 'expired') return { readerOrigin: origin, result: { state: 'expired' } };
    const id = query.reportId ?? (query.cursor ? otherId : reportId);
    return {
      readerOrigin: origin,
      result: {
        state: 'loaded',
        nativeSourceFingerprint: 'native-session',
        page: {
          state: capturedMode,
          selectedReportId: capturedMode === 'ready' && query.reportId === id ? id : null,
          retry: { cursor: query.cursor ?? null },
          nextCursor:
            capturedMode === 'preparing' || query.cursor === third ? null : query.cursor === cursor ? third : cursor,
          viewer: { kind: 'reporter' },
          entries:
            capturedMode === 'preparing' || sparse
              ? []
              : [
                  {
                    id,
                    target: { kind: 'realm', id: targetId },
                    revisionId: null,
                    reason: 'spam',
                    evidence: 'Own evidence',
                    createdAt: '2026-11-01T10:00:00.000Z',
                    outcome: null,
                    resolvedAt: null,
                    targetSummary: { state: 'unavailable' },
                    viewer: { ownsReport: true },
                    actions: {
                      open: { method: 'GET', href: `/v1/reports/${id}` },
                      follow: { method: 'GET', href: `/v1/reports/${id}` },
                      target: null,
                    },
                  },
                ],
        },
      },
    };
  };
  const statuses: string[] = [];
  let statusMode: 'loaded' | 'unavailable' | 'closed' | 'concealed' = 'loaded';
  mock.module('../src/moderation/reporter-history/server', () => ({ ...historyServer, readReporterHistory: read }));
  mock.module('../src/moderation/reporter-status-read', () => ({
    ...statusServer,
    readReporterStatus: async ({ data }: { data: { id: string; generation: string } }) => {
      statuses.push(data.id);
      if (statusMode !== 'loaded')
        return { ...data, readerOrigin: origin, viewer: origin, result: { state: statusMode } };
      return {
        ...data,
        readerOrigin: origin,
        viewer: origin,
        result: {
          state: 'loaded',
          report: {
            id: data.id,
            target: { kind: 'realm', id: targetId },
            revisionId: null,
            reporterId: origin.subject,
            reason: 'spam',
            evidence: 'Exact own Realm evidence',
            createdAt: '2026-11-01T10:00:00.000Z',
            outcome: 'dismissed',
            resolvedAt: '2026-11-02T10:00:00.000Z',
            targetAvailability: 'unavailable',
          },
        },
      };
    },
  }));
  const { Route } = await import('../src/routes/moderation/reports.index');
  const { Route: StatusRoute } = await import('../src/routes/moderation/reports.$id');
  const parent = createRootRouteWithContext<{ queryClient: typeof cache }>()({ component: Outlet });
  // Mount the actual route options, loader preparation, consumed search and components.
  Route.update({
    id: '/moderation/reports',
    path: '/moderation/reports',
    getParentRoute: () => parent,
    head: () => ({}),
  } as never);
  StatusRoute.update({
    id: '/moderation/reports/$id',
    path: '/moderation/reports/$id',
    getParentRoute: () => parent,
    head: () => ({}),
  } as never);
  const history = createMemoryHistory({ initialEntries: ['/moderation/reports'] });
  const router = createRouter({
    routeTree: parent.addChildren([Route, StatusRoute]),
    context: { queryClient: cache },
    history,
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  });
  const host = window.document.createElement('main');
  const elsewhere = window.document.createElement('button');
  elsewhere.textContent = 'Elsewhere';
  window.document.body.append(elsewhere, host);
  const root = createRoot(host);
  const previousLocale = getLocale();
  setLocale('en', { reload: false });
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
  const button = (text: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!;
  const pageButton = (direction: 'next' | 'previous') =>
    host.querySelector<HTMLButtonElement>(`button[data-page-direction="${direction}"]`);
  const click = async (target: string | HTMLButtonElement) =>
    act(async () => {
      const source = typeof target === 'string' ? button(target) : target;
      source.focus();
      source.click();
      await tick();
    });
  const follow = async (link: HTMLAnchorElement) => {
    await act(async () => {
      link.focus();
      link.click();
      await tick();
    });
  };
  try {
    await act(async () => {
      await router.load();
      root.render(
        <QueryClientProvider client={cache}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
    });
    expect(reads).toEqual([{}]);
    expect(statuses).toEqual([]);
    expect(host.querySelector('a[data-reporter-status]')?.getAttribute('data-report-id')).toBe(reportId);
    expect(host.innerHTML).not.toContain(targetId);
    await click(pageButton('next')!);
    expect(router.state.location.search).toEqual({ cursor });
    expect(host.textContent).toContain('next page could not be loaded');
    expect(window.document.activeElement === host.querySelector('h1')).toBe(true);
    const failedAddress = history.location.href;
    await click('Try again');
    expect(history.location.href).toBe(failedAddress);
    expect(reads.slice(1, 3)).toEqual([{ cursor }, { cursor }]);
    await click(pageButton('next')!);
    expect(router.state.location.search).toEqual({ cursor: third });
    failNext = true;
    await click(pageButton('previous')!);
    expect(host.textContent).toContain('next page could not be loaded');
    await click('Try again');
    expect(reads.slice(-2)).toEqual([{ cursor }, { cursor }]);
    expect(reads.at(-1)).toEqual({ cursor });
    await click(pageButton('previous')!);
    expect(reads.at(-1)).toEqual({});
    expect(pageButton('previous')).toBeNull();
    await click(pageButton('next')!);
    expect(statuses).toEqual([]);
    const selectedAddress = `${history.location.href}#report-${otherId}`;
    const historyReadsBeforeStatus = reads.length;
    await follow(host.querySelector<HTMLAnchorElement>('a[href*="historyReportId"]')!);
    expect(statuses).toEqual([otherId]);
    expect(reads).toHaveLength(historyReadsBeforeStatus);
    expect(host.textContent).toContain('Exact own Realm evidence');
    expect(host.textContent).toContain('Dismissed');
    expect(host.textContent?.split('Dismissed')).toHaveLength(2);
    expect(host.textContent).toContain('Realm');
    expect(window.document.activeElement === host.querySelector('h1')).toBe(true);
    const back = host.querySelector<HTMLAnchorElement>('a')!;
    expect(new URL(back.href).searchParams.get('cursor')).toBe(cursor);
    await follow(back);
    expect(history.location.href).toBe(selectedAddress);
    expect(reads.at(-1)).toEqual({ cursor });
    expect(window.document.activeElement === host.querySelector('a[data-reporter-status]')).toBe(true);
    expect(pageButton('previous')).not.toBeNull();
    const beforeBack = statuses.length;
    await act(async () => {
      history.back();
      await tick();
    });
    expect(statuses.length).toBeGreaterThan(beforeBack);
    await act(async () => {
      history.forward();
      await tick();
    });
    expect(history.location.href).toBe(selectedAddress);
    const beforeReload = reads.length;
    await act(async () => {
      await router.invalidate({ sync: true });
    });
    expect(reads).toHaveLength(beforeReload + 1);
    expect(reads.at(-1)).toEqual({ cursor });

    await act(async () => {
      await router.navigate({
        href: `/moderation/reports/${otherId}?historyReportId=${reportId}&historyCursor=bad&returnTo=https%3A%2F%2Fevil.test`,
      });
    });
    const safeReturn = new URL(host.querySelector<HTMLAnchorElement>('a')!.href);
    expect(safeReturn.pathname).toBe('/en/moderation/reports');
    expect(safeReturn.search).toBe('');
    await act(async () => {
      await router.navigate({ href: selectedAddress });
    });
    for (const [state, message] of [
      ['unavailable', 'could not be loaded'],
      ['closed', 'not available on this platform'],
      ['concealed', 'unknown or not visible'],
    ] as const) {
      statusMode = state;
      await follow(host.querySelector<HTMLAnchorElement>('a[href*="historyReportId"]')!);
      expect(host.textContent).toContain(message);
      expect(host.textContent).not.toContain('Exact own Realm evidence');
      expect(host.querySelector('details')).toBeNull();
      const back = host.querySelector<HTMLAnchorElement>('a')!;
      if (state === 'unavailable') {
        expect(new URL(back.href).searchParams.get('cursor')).toBe(cursor);
        await follow(back);
        expect(router.state.location.search).toEqual({ cursor });
        expect(window.document.activeElement === host.querySelector('a[data-reporter-status]')).toBe(true);
      } else {
        // Revoked access leaves a normal localized anchor. Capture the browser handoff before default navigation.
        expect(back.getAttribute('href')).toBe('/en/moderation/reports');
        expect(host.innerHTML).not.toContain(otherId);
        const intercepted: boolean[] = [];
        window.addEventListener(
          'click',
          (event: Event) => {
            intercepted.push(event.defaultPrevented);
            event.preventDefault();
          },
          { once: true },
        );
        await follow(back);
        expect(intercepted).toEqual([false]);
        await act(async () => {
          await router.navigate({ href: '/moderation/reports' });
        });
        expect(router.state.location.search).toEqual({});
        expect(reads.at(-1)).toEqual({});
        await act(async () => {
          await router.navigate({ href: selectedAddress });
        });
      }
    }
    statusMode = 'loaded';
    mode = 'preparing';
    await click('Refresh');
    expect(host.textContent).toContain('report history is being prepared');
    expect(host.textContent).not.toContain('You have not submitted any reports');
    expect(router.state.location.search).toEqual({ cursor });
    mode = 'expired';
    const prepared = reads.length;
    await waitFor(
      async () => {
        await act(tick);
        expect(host.textContent).toContain('Start over');
      },
      { container: host, timeout: 4000 },
    );
    expect(reads.slice(prepared)).toEqual([{ cursor }]);
    mode = 'ready';
    await click('Start over');
    expect(router.state.location.search).toEqual({});
    expect(reads.at(-1)).toEqual({});

    // Empty replacements never create a blank browser-history or page-number destination.
    mode = 'sparse';
    const length = history.length;
    await click(pageButton('next')!);
    await waitFor(
      async () => {
        await act(tick);
        expect(router.state.location.search).toEqual({ cursor: third });
        expect(host.querySelector('a[data-reporter-status]')?.getAttribute('data-report-id')).toBe(otherId);
      },
      { container: host },
    );
    expect(reads.slice(-2)).toEqual([{ cursor }, { cursor: third }]);
    expect(history.length).toBe(length + 1);
    expect(pageButton('previous')!.textContent).toBe('1');
    await click(pageButton('previous')!);
    expect(reads.at(-1)).toEqual({});
    mode = 'ready';

    // Retire focus and private publication while the replacement loader is in flight.
    gate = new Promise<void>((resolve) => {
      resolveLate = resolve;
    });
    await click(pageButton('next')!);
    await act(async () => {
      elsewhere.focus();
      cache
        .getQueryCache()
        .find({ queryKey: ['session'] })!
        .invalidate();
    });
    await act(async () => {
      resolveLate!();
      await tick();
    });
    expect(window.document.activeElement === elsewhere).toBe(true);
    expect(host.textContent).not.toContain('Own evidence');
    expect(host.querySelector('a[href*="historyReportId"]')).toBeNull();
  } finally {
    resolveLate?.();
    await act(async () => root.unmount());
    stopBrowser();
    cache.clear();
    setLocale(previousLocale, { reload: false });
    mock.module('../src/moderation/reporter-history/server', () => historyServer);
    mock.module('../src/moderation/reporter-status-read', () => statusServer);
    restoreDomGlobals();
    window.close();
  }
});

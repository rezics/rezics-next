import { installReactGlobals } from './support/dom-globals.ts';
import { expect, mock } from 'bun:test';
import { act, createElement } from 'react';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { QueryClient } from '@tanstack/react-query';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import { profilePage } from '../src/stories/account/profile/fixtures';

let transport: typeof fetch;
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => ({
  ...start,
  getRequest: () => new Request('https://rezics.test/'),
}));
mock.module('../src/kernel/client', () => ({
  requestLocale: () => 'en',
  preparePrivatePage: () => {},
  hasKernelOrigin: () => true,
  configuredKernelOrigin: () => 'https://kernel.test',
  acceptLanguage: () => 'en',
  kernelClient: () => createKernelClient('https://kernel.test', { fetch: (...args) => transport(...args) }),
}));

export async function setup(entry = '/en/@mira/realms?keep=a%20b&keep=%2f#reading') {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: `https://rezics.test${entry}` });
  const canonical = window.document.createElement('link');
  canonical.rel = 'canonical';
  canonical.href = 'https://rezics.test/en/@mira/realms';
  window.document.head.append(canonical);
  const restoreDomGlobals = installReactGlobals(window, {
    location: window.location,
    MutationObserver: window.MutationObserver,
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    scrollTo: () => {},
  });
  const [{ Route }, { createRoot }, { realmsVisit }] = await Promise.all([
    import('../src/routes/@{$handle}_.$view'),
    import('react-dom/client'),
    import('../src/accounts/public-profile/realm-windows/visit'),
  ]);
  const page = profilePage();
  page.account!.handle = 'mira';
  const calls: Array<string | null> = [];
  let state = 200;
  let published = true;
  let gate: { promise: Promise<void>; release: () => void } | undefined;
  transport = (async (input, init) => {
    const request = new Request(input, init);
    expect(request.headers.has('authorization')).toBe(false);
    const url = new URL(request.url);
    if (request.method === 'POST') {
      const copy = structuredClone(page);
      for (const read of Object.values(copy.reads)) {
        const body = read.body as { accounts?: Array<{ publicViews: { realms: boolean } }> };
        for (const account of body.accounts ?? []) account.publicViews.realms = published;
      }
      return Response.json({ ...copy, account: copy.account!.id });
    }
    if (url.pathname.startsWith('/v1/realms/'))
      return Response.json({ realm: { title: 'Current Realm', summary: 'Disclosed summary' } });
    if (url.pathname.endsWith('/realms')) {
      const cursor = url.searchParams.get('cursor');
      expect(url.searchParams.get('limit')).toBe('20');
      calls.push(cursor);
      const held = gate;
      gate = undefined;
      if (held) await held.promise; // Deliberately ignore cancellation to test retired responses.
      if (state !== 200) return Response.json({}, { status: state });
      const index = cursor === null ? 0 : Number(cursor.slice(1));
      return Response.json({
        realms: index === 12 ? [] : [{ id: 'current', role: 'member' }],
        next: index === 12 ? null : `c${index + 1}`,
      });
    }
    return Response.json({ accounts: [] });
  }) as typeof fetch;
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  Route.update({ id: '/@{$handle}_/$view', path: '/en/@{$handle}/$view', getParentRoute: () => rootRoute } as never);
  const history = createMemoryHistory({ initialEntries: [entry] });
  const router = createRouter({
    rewrite: { input: ({ url }) => url.href, output: ({ url }) => url.href },
    routeTree: rootRoute.addChildren([Route]),
    history,
    context: { queryClient },
    defaultPendingMs: 10000,
    parseSearch: (value) => Object.fromEntries(new URLSearchParams(value)),
    stringifySearch: (value) => {
      const text = new URLSearchParams(value as Record<string, string>).toString();
      return text ? `?${text}` : '';
    },
  });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const loaded = new Promise<void>((resolve) => {
    const release = router.subscribe('onResolved', () => {
      release();
      resolve();
    });
  });
  await act(async () => {
    root.render(createElement(RouterProvider, { router }));
  });
  await act(async () => {
    await loaded;
  });
  const link = (label: string | ((name: string) => boolean)) =>
    [...host.querySelectorAll('a')].find((node) =>
      typeof label === 'string' ? node.textContent === label : label(node.getAttribute('aria-label') ?? ''),
    );
  const click = async (label: Parameters<typeof link>[0], focus = false) => {
    const node = link(label) ?? [...host.querySelectorAll('button')].find((node) => node.textContent === label)!;
    expect(node).toBeDefined();
    await act(async () => {
      if (focus) node.focus();
      node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  return {
    host,
    calls,
    router,
    link,
    click,
    visit: () => realmsVisit(router),
    queryClient,
    state: (value: number) => {
      state = value;
    },
    publish: (value: boolean) => {
      published = value;
    },
    hold: () => {
      let release!: () => void;
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      gate = { promise, release };
      return release;
    },
    close: async () => {
      try {
        await act(async () => root.unmount());
      } finally {
        queryClient.clear();
        restoreDomGlobals();
        await window.happyDOM.abort();
      }
    },
  };
}

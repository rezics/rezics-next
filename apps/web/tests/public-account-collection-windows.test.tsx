import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { createKernelClient } from '@rezics/client';
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import { CollectionVisit, collectionWindowHref } from '../src/accounts/public-profile/collection-windows/visit';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/@mira/collections' });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  scrollTo: window.scrollTo.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
window.document.head.innerHTML = '<link rel="canonical" href="https://site.test/@mira/collections">';
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, value, writable: true });
afterAll(() => {
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: { PUBLIC_ORIGIN: 'https://site.test' } }));
mock.module('../src/accounts/public-profile/reader-presentation/adapter', () => ({
  useProfileReading: () => undefined,
}));
const exposure = { ...(await import('../src/kernel/exposure')) };
mock.module('../src/kernel/exposure', () => ({ ...exposure, useOperation: () => true }));
afterAll(() => mock.module('../src/kernel/exposure', () => exposure));
const { contributionPage } = await import('../src/stories/account/profile/fixtures');
const { loadPublicAccountJourney } = await import('../src/accounts/public-profile/page-read');
const requests: URL[] = [];
let fail = false;
let publication = 0;
let listing: 'original' | 'withdrawn' | 'replacement' | 'sparse' = 'original';
let holdRead: Promise<'unavailable' | 'ready'> | undefined;
let testLocale: 'en' | 'fr' = 'en';
const native = createKernelClient('https://kernel.test', {
  fetch: (async (input, init) => {
    const request = new Request(input, init);
    expect(request.headers.has('authorization')).toBe(false);
    if (request.method === 'POST') {
      const { target } = (await request.json()) as { target: { account: string; view?: 'collections' } };
      const page = contributionPage(target.view);
      if (target.account !== 'mira') page.account = { id: 'other-account', handle: target.account };
      for (const read of Object.values(page.reads)) {
        const body = read.body as {
          collections?: Array<{ title: string }>;
          next?: string | null;
          accounts?: Array<{ id: string; handle: string; displayName: string; publicViews: { collections: boolean } }>;
        };
        for (const profile of body.accounts ?? []) {
          profile.id = page.account!.id;
          profile.handle = target.account;
          if (publication) profile.displayName = 'Changed publication';
          if (listing === 'withdrawn') profile.publicViews.collections = false;
        }
        // The profile also has an unpaginated summary without a continuation field.
        if (body.collections && 'next' in body) {
          if (listing === 'sparse') {
            body.collections = body.collections.slice(1);
            body.next = null;
          } else if (listing === 'replacement') {
            body.collections[0]!.title = 'New public shelf';
            body.next = null;
          } else body.next = 'second+/=';
        }
      }
      return Response.json({ ...page, account: page.account!.id });
    }
    const url = new URL(request.url);
    requests.push(url);
    expect(url.pathname).toEndWith('/collections');
    expect(url.searchParams.get('view')).toBe('BASIC');
    expect(url.searchParams.get('limit')).toBe('24');
    if (fail) {
      fail = false;
      return Response.json({}, { status: 503 });
    }
    return Response.json({ collections: [], next: url.searchParams.get('cursor') === 'second+/=' ? 'final' : null });
  }) as typeof fetch,
});
mock.module('../src/features/pages/agent-actions', () => ({
  readAgentPage: async ({ data }: { data: Parameters<typeof loadPublicAccountJourney>[1] }) => {
    if (holdRead && (await holdRead) === 'unavailable') return { kind: 'state', state: 'unavailable' };
    return loadPublicAccountJourney(native, data);
  },
  readAgentReader: () => {
    throw new Error('Unexpected private read');
  },
}));
const { Route } = await import('../src/routes/@{$handle}_.$view');
const { Route: Overview } = await import('../src/routes/@{$handle}');
const { agentPageQuery, agentViewQuery } = await import('../src/features/pages/agent-queries');
const { createRoot } = await import('react-dom/client');
const { m } = await import('../src/paraglide/messages.js');
const { overwriteGetLocale } = await import('../src/paraglide/runtime.js');
const { withPageVisitHost } = await import('./helpers/subject-render');
overwriteGetLocale(() => testLocale);

async function mountCollections(href: string, overview = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
    component: withPageVisitHost(Outlet),
  });
  const route = overview
    ? Overview.update({ getParentRoute: () => rootRoute, path: '/@{$handle}', id: undefined } as never)
    : Route.update({ getParentRoute: () => rootRoute, path: '/@{$handle}/$view', id: undefined } as never);
  const router = createRouter({
    routeTree: rootRoute.addChildren([route]),
    context: { queryClient: client },
    rewrite: { input: ({ url }) => url.href, output: ({ url }) => url.href },
    history: createMemoryHistory({ initialEntries: [href] }),
  });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  };
  await act(async () => {
    await router.load();
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await settle();
  });
  const close = async () => {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
  };
  return { client, router, host, settle, close };
}

test('served named Collections route replaces sparse/empty windows, survives cursor remount, retries exact failure and browses back/first', async () => {
  const { router, host, settle, close } = await mountCollections('/@mira/collections?keep=a%2fb&keep=2#anchor');
  const link = (slot: string) => {
    const query =
      slot === 'previous'
        ? 'a[rel="prev"]'
        : slot === 'continuation'
          ? 'a[rel="next"]'
          : slot === 'first'
            ? 'nav a:not([href*="cursor="])'
            : '[data-slot="' + slot + '"]';
    return host.querySelector<HTMLAnchorElement>('[data-slot="account-collections"] ' + query);
  };
  const click = async (slot: string) => {
    expect(link(slot)).not.toBeNull();
    await act(async () => {
      link(slot)!.focus();
      link(slot)!.click();
      await settle();
    });
  };
  try {
    expect(link('previous')).toBeNull();
    await click('continuation');
    expect(requests.at(-1)!.searchParams.get('cursor')).toBe('second+/=');
    expect(link('previous')).not.toBeNull();
    expect(window.document.activeElement?.tagName).toBe('H2');
    expect(requests).toHaveLength(1);
    fail = true;
    await click('continuation');
    const retry =
      link('retry') ??
      [...host.querySelectorAll('button')].find((button) => button.textContent?.trim() === m.public_account_retry());
    expect(
      retry,
      JSON.stringify({
        page: host.textContent,
        calls: requests.map((url) => url.search),
        href: router.state.location.href,
      }),
    ).toBeDefined();
    await act(async () => {
      retry!.click();
      await settle();
    });
    expect(requests.slice(-2).map((url) => url.searchParams.get('cursor'))).toEqual(['final', 'final']);
    expect(requests).toHaveLength(3);
    expect(link('continuation')).toBeNull();
    expect(link('previous')).not.toBeNull();
    await click('previous');
    expect(requests.at(-1)!.searchParams.get('cursor')).toBe('second+/=');
    await click('first');
    expect(router.history.location.search).toBe('?keep=a%2fb&keep=2');
    expect(router.state.location.hash).toBe('anchor');
    expect(link('previous')).toBeNull();
    await act(async () => {
      await router.navigate({ href: '/@mira/collections?cursor=direct' });
      await settle();
    });
    expect(link('previous')).toBeNull();
    await click('first');
    await click('continuation');
    expect(link('previous')).not.toBeNull();
    publication = 1;
    await act(async () => {
      await router.invalidate();
      await settle();
    });
    expect(link('previous')).toBeNull();
    publication = 0;
    await act(async () => {
      await router.invalidate();
      await settle();
    });
    expect(link('previous')).toBeNull();
    await click('first');
    await click('continuation');
    testLocale = 'fr';
    await act(async () => {
      await router.invalidate();
      await settle();
    });
    expect(link('previous')).toBeNull();
    testLocale = 'en';
    await act(async () => {
      await router.invalidate();
      await settle();
    });
    expect(link('previous')).toBeNull();
    await click('first');
    await click('continuation');
    await act(async () => {
      await router.navigate({ href: '/@other/collections?cursor=direct' });
      await settle();
    });
    expect(link('previous')).toBeNull();
    await act(async () => {
      await router.navigate({ href: '/@mira/collections?cursor=second%2B%2F%3D' });
      await settle();
    });
    expect(link('previous')).toBeNull();
  } finally {
    await close();
  }
});

// Exercise the handler inputs in happy-dom. Only the native 18C case can certify a browser restore.
function transition(type: 'pagehide' | 'pageshow', persisted = true, isTrusted = true) {
  const event = new window.Event(type);
  Object.defineProperties(event, { isTrusted: { value: isTrusted }, persisted: { value: persisted } });
  window.dispatchEvent(event);
}

for (const surface of ['overview', 'named'] as const) {
  test(`Profile ${surface} returns to a surviving sibling only after a new publication`, async () => {
    const overview = surface === 'overview';
    const { host, settle, close } = await mountCollections(overview ? '/@mira' : '/@mira/collections', overview);
    const links = () => [...host.querySelectorAll<HTMLAnchorElement>('[data-slot="account-collections"] a[href]')];
    const row = (name: string) => links().find((link) => link.textContent?.includes(name));
    const refresh = Promise.withResolvers<'ready'>();
    try {
      row('Shelf 1')!.focus();
      holdRead = refresh.promise;
      act(() => transition('pagehide'));
      listing = 'sparse';
      await act(async () => {
        transition('pageshow');
        await settle();
      });
      expect(links()).toHaveLength(0);
      await act(async () => {
        refresh.resolve('ready');
        await settle();
      });
      expect(row('Shelf 1')).toBeUndefined();
      expect(row('Shelf 2')).toBeDefined();
      expect(window.document.activeElement).toBe(row('Shelf 2'));
      expect(links().some((link) => link.href.includes('cursor='))).toBe(false);
    } finally {
      refresh.resolve('ready');
      listing = 'original';
      holdRead = undefined;
      await close();
    }
  });

  test(`Profile ${surface} withholds the departing listing through a late response, failed refresh and retry`, async () => {
    const overview = surface === 'overview';
    const { client, host, settle, close } = await mountCollections(
      overview ? '/@mira' : '/@mira/collections',
      overview,
    );
    const query = overview ? agentPageQuery('mira', 'en') : agentViewQuery('mira', 'en', 'collections');
    const rows = () => host.querySelector('[data-slot="account-collections"]');
    const next = () => host.querySelector('[data-slot="account-collections"] a[rel="next"]');
    const withheld = () => {
      expect(rows()).toBeNull();
      expect(host.textContent).not.toContain('Shelf 1');
      expect(host.querySelector('a[href*="/collections?cursor="]')).toBeNull();
    };
    try {
      expect(rows()?.textContent).toContain('Shelf 1');
      if (!overview) expect(next()?.getAttribute('href')).toContain('cursor=');
      act(() => {
        transition('pagehide', false);
        transition('pagehide', true, false);
        transition('pageshow', true, false);
      });
      expect(rows()?.textContent).toContain('Shelf 1');

      // The old request ignores cancellation at the transport. Its result must still be discarded.
      const original = client.getQueryData(query.queryKey);
      expect(original).toBeDefined();
      const late = Promise.withResolvers<void>();
      let departingSignal: AbortSignal | undefined;
      const departure = client.fetchQuery({
        queryKey: query.queryKey,
        queryFn: async ({ signal }) => {
          departingSignal = signal;
          await late.promise;
          return original!;
        },
        staleTime: 0,
      });
      expect(departingSignal?.aborted).toBe(false);
      act(() => {
        transition('pagehide');
        withheld();
      });

      const refresh = Promise.withResolvers<'unavailable' | 'ready'>();
      holdRead = refresh.promise;
      await act(async () => {
        transition('pageshow');
        await settle();
      });
      withheld();
      await act(async () => {
        late.resolve();
        expect(departingSignal?.aborted).toBe(true);
        await departure;
        await settle();
      });
      withheld();
      expect(host.textContent).toContain(m.public_account_preparing());
      await act(async () => {
        refresh.resolve('unavailable');
        await settle();
      });
      withheld();
      const retry = [...host.querySelectorAll('button')].find(
        (button) => button.textContent === m.public_account_retry(),
      );
      expect(retry).toBeDefined();

      const retryRead = Promise.withResolvers<'ready'>();
      holdRead = retryRead.promise;
      listing = overview ? 'withdrawn' : 'replacement';
      await act(async () => {
        retry!.click();
        await settle();
      });
      withheld();
      await act(async () => {
        retryRead.resolve('ready');
        await settle();
      });
      expect(host.textContent).not.toContain(m.public_account_preparing());
      expect(host.textContent).not.toContain(m.public_account_retry());
      if (overview) {
        expect(host.querySelector('h1')?.textContent).toContain('Mira');
        withheld();
      } else {
        expect(rows()?.textContent).toContain('New public shelf');
        expect(rows()?.textContent).not.toContain('Shelf 1');
        expect(next()).toBeNull();
      }
    } finally {
      holdRead = undefined;
      listing = 'original';
      await close();
    }
  });
}

test('admitted coordinates are bounded, direct later entry invents none, failed First retains target, retirement is permanent', () => {
  const visit = new CollectionVisit();
  const activator = window.document.createElement('a') as unknown as HTMLElement;
  visit.receive('direct', true);
  expect(visit.trail).toEqual({ page: null, prior: [] });
  for (let index = 0; index < 12; index++) {
    visit.begin('next', String(index), activator);
    visit.receive(String(index), true);
  }
  expect(visit.coordinates).toHaveLength(9);
  const admitted = [...visit.coordinates];
  visit.begin('first', null, activator);
  visit.receive(null, false);
  expect(visit.coordinates).toEqual(admitted);
  expect(visit.target).toEqual({ movement: 'first', cursor: null });
  visit.begin('first', null, activator);
  visit.receive(null, true);
  expect(visit.coordinates).toEqual([null]);
  visit.retire();
  expect(visit.begin('next', 'old', activator)).toBe(false);
  visit.receive('old', true);
  expect(visit.coordinates).toEqual([]);
  expect(Route.options.validateSearch!({ cursor: 'x'.repeat(4097) } as never)).toEqual({});
  expect(collectionWindowHref('?&keep=x&cursor=y', '', null)).toBe('?&keep=x');
  expect(collectionWindowHref('?keep=a%2fb&%63ursor=x&cursor=y', 'hash', null)).toBe('?keep=a%2fb#hash');
});

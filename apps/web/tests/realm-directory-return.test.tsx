import { pageButton } from './support/visited-page';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { RealmDiscoveryPage, RealmDiscoveryReader } from '../src/search/realm-discovery-loader';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const dom = installPostReadingDom();
const previousScroll = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: dom.window.scrollTo.bind(dom.window) });
const { default: userEvent } = await import('@testing-library/user-event');
const { createRoot } = await import('react-dom/client');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider, useRouter, redirect } =
  await import('@tanstack/react-router');
const { SearchRealmDiscovery } = await import('../src/search/realm-discovery');
const { AppShell } = await import('../src/shell/shell');
const { InboxAmbientProvider, createBrowserInboxAmbient } = await import('../src/inbox/adapters/ambient-view');
const ambient = createBrowserInboxAmbient();
const { m } = await import('../src/paraglide/messages.js');

const cursor = 'second window +/=&';
const firstRealm = '01a1a000-0000-7000-8000-000000000001';
const selectedRealm = '01a1a000-0000-7000-8000-000000000002';
const otherRealm = '01a1a000-0000-7000-8000-000000000003';
const locale = { locale: 'en' } as const;
const selectedHref = `/en/realms/${selectedRealm}`;
const host = document.createElement('div');
document.body.append(host);
let root: ReturnType<typeof createRoot>;
let client: QueryClient;
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  client?.clear();
});
afterAll(async () => {
  host.remove();
  if (previousScroll) Object.defineProperty(globalThis, 'scrollTo', previousScroll);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
  await dom.restore();
});

function realm(realmId: string, name: string) {
  return {
    realmId,
    address: null,
    name,
    description: '',
    avatar: null,
    visibility: 'public',
    joinPolicy: 'open',
  } as const;
}

function button(label: string) {
  const control = [...host.querySelectorAll('button')].find((node) => node.textContent === label);
  expect(control).toBeDefined();
  return control!;
}

async function activate(element: HTMLElement) {
  await act(async () => {
    element.focus();
    element.click();
  });
}

async function openSecondPage(beforeMount?: 'header' | 'withdrawn Zone') {
  const directoryPath = beforeMount ? '/en/zones/reading' : '/en/realms/directory';
  const directoryHref = `${directoryPath}?sort=trending`;
  const gate = Promise.withResolvers<void>();
  let onReturn = false;
  const reads: (string | undefined)[] = [];
  const returning = Promise.withResolvers<RealmDiscoveryPage>();
  const read: RealmDiscoveryReader = async ({ data }) => {
    expect(data).toMatchObject({ locale: 'en', sort: 'trending' });
    reads.push(data.cursor);
    if (data.cursor === undefined) return { kind: 'ready', realms: [realm(firstRealm, 'First Realm')], next: cursor };
    if (reads.length === 2) return { kind: 'ready', realms: [realm(selectedRealm, 'Old name')], next: null };
    return returning.promise;
  };
  const parent = createRootRoute({
    component: () =>
      beforeMount ? (
        <InboxAmbientProvider ambient={ambient}>
          <AppShell communities={null} notifications={null} search={<input aria-label="Search site" />}>
            <Outlet />
          </AppShell>
        </InboxAmbientProvider>
      ) : (
        <main id="main-content" tabIndex={-1}>
          <button type="button">Account</button>
          <Outlet />
        </main>
      ),
  });
  const source = createRoute({
    getParentRoute: () => parent,
    path: directoryPath,
    shouldReload: true,
    loader: {
      staleReloadMode: 'blocking',
      handler: async () => {
        if (beforeMount && onReturn) await gate.promise;
        return !(beforeMount === 'withdrawn Zone' && onReturn);
      },
    },
    validateSearch: (value: Record<string, unknown>) => ({
      sort: value.sort === 'trending' ? ('trending' as const) : ('all' as const),
    }),
    component: () =>
      source.useLoaderData() ? (
        <SearchRealmDiscovery
          initial={{ kind: 'loading' }}
          locale="en"
          sort={source.useSearch().sort}
          read={read}
          directoryRouter={useRouter()}
        />
      ) : (
        <h1>Directory unavailable</h1>
      ),
  });
  const aliasReads: string[] = [];
  const alias = createRoute({
    getParentRoute: () => parent,
    path: '/en/realms/$id',
    loader: ({ params }) => {
      aliasReads.push(params.id);
      throw redirect({ href: '/en/realms/by-address/reading-room', replace: true, statusCode: 307 });
    },
  });
  const detail = createRoute({
    getParentRoute: () => parent,
    path: '/en/realms/by-address/$address',
    component: () => <h1>{detail.useParams().address}</h1>,
  });
  const router = createRouter({
    routeTree: parent.addChildren([source, alias, detail]),
    history: createMemoryHistory({ initialEntries: [directoryHref] }),
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  });
  client = new QueryClient();
  root = createRoot(host);
  await router.load();
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  await activate(pageButton(host, 'next', locale)!);
  const anchor = host.querySelector<HTMLAnchorElement>(`a[href="${selectedHref}"]`);
  expect(anchor?.textContent).toContain('Old name');
  const sourceKey = router.history.location.state.__TSR_key;
  expect(sourceKey).toBeTruthy();
  const user = userEvent.setup({ document });
  anchor!.focus();
  expect(document.activeElement).toBe(anchor);
  await act(async () => user.keyboard('{Enter}'));
  expect(aliasReads).toEqual([selectedRealm]);
  expect(router.state.location.publicHref).toBe('/en/realms/by-address/reading-room');
  expect(host.querySelector('h1')?.textContent).toBe('reading-room');
  onReturn = true;
  await act(async () => router.history.back());
  if (beforeMount) {
    expect(host.querySelector('[data-slot="realm-discovery"]')).toBeNull();
    expect(reads).toEqual([undefined, cursor]);
    const header = host.querySelector<HTMLInputElement>('[data-shell-header] input[aria-label="Search site"]')!;
    await act(async () => {
      if (beforeMount === 'header') header.focus();
      else (document.activeElement as HTMLElement | null)?.blur();
    });
    if (beforeMount === 'header') expect(document.activeElement === header).toBe(true);
    await act(async () => gate.resolve());
    expect(document.activeElement === (beforeMount === 'header' ? header : host.querySelector('main'))).toBe(true);
  }
  expect(router.state.location.publicHref).toBe(directoryHref);
  expect(router.history.location.state.__TSR_key).toBe(sourceKey);
  expect(reads).toEqual(beforeMount === 'withdrawn Zone' ? [undefined, cursor] : [undefined, cursor, cursor]);
  expect(host.textContent).not.toContain('Old name');
  expect(host.querySelector(`a[href="${selectedHref}"]`)).toBeNull();
  return { reads, returning };
}

for (const beforeMount of ['header', 'withdrawn Zone'] as const) {
  test(`the shell completes a blocked Zone return with ${beforeMount} focus`, async () => {
    const { returning } = await openSecondPage(beforeMount);
    if (beforeMount === 'withdrawn Zone') {
      expect(host.querySelector('main h1')?.textContent).toBe('Directory unavailable');
    } else {
      await act(async () =>
        returning.resolve({ kind: 'ready', realms: [realm(selectedRealm, 'Current name')], next: null }),
      );
      expect(host.querySelector(`a[href="${selectedHref}"]`)?.textContent).toContain('Current name');
      expect(document.activeElement?.getAttribute('aria-label')).toBe('Search site');
    }
  });
}

for (const outcome of ['renamed', 'withdrawn', 'expired cursor', 'focus moved'] as const) {
  test(`Back to a ranked Realm re-reads the selected page: ${outcome}`, async () => {
    const { reads, returning } = await openSecondPage();
    const outside = button('Account');
    if (outcome === 'focus moved') await act(async () => outside.focus());
    const current = realm(selectedRealm, 'Current name');
    const other = realm(otherRealm, 'Old name');
    const page: RealmDiscoveryPage =
      outcome === 'expired cursor'
        ? { kind: 'restart' }
        : {
            kind: 'ready',
            realms: outcome === 'withdrawn' ? [other] : [other, current],
            next: null,
          };
    await act(async () => returning.resolve(page));
    const target = host.querySelector<HTMLAnchorElement>(`a[href="${selectedHref}"]`);
    const region = host.querySelector<HTMLElement>('section[data-slot="realm-discovery"]');
    expect(region?.getAttribute('aria-label')).toBe(m.realm_discovery_trending({}, locale));
    if (outcome === 'expired cursor') {
      const restart = button(m.discovery_restart_action({}, locale));
      expect(document.activeElement).toBe(restart);
      expect(target).toBeNull();
      await activate(restart);
      expect(reads).toEqual([undefined, cursor, cursor, undefined]);
      expect(host.textContent).toContain('First Realm');
    } else if (outcome === 'withdrawn') {
      expect(target).toBeNull();
      expect(host.querySelector(`a[href="/en/realms/${otherRealm}"]`)).toBeTruthy();
      expect(document.activeElement).toBe(region);
    } else {
      expect(target?.textContent).toContain('Current name');
      expect(document.activeElement).toBe(outcome === 'focus moved' ? outside : target);
    }
  });
}

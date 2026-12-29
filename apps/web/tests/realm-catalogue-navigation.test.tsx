import { installLayoutGlobals } from './support/dom-globals.ts';
import { catalogueContext, realmContinuity } from './helpers/realm-continuity';
import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { act, createContext, useContext, useMemo } from 'react';
import type { Root } from 'react-dom/client';
import * as start from '../.storybook/react-start';
import { realmCatalogueEntry } from '../src/community/realm-catalogue-entry';
import type { RealmClaimRead } from '../src/community/realm-claim';
import type { RealmPageData } from '../src/community/realm-page-model';
import { realmCatalogueSearchLoaderDeps, searchLoaderDeps } from '../src/search/search-params';
import { parseSearch, stringifySearch } from '../src/router-search';
import type { ProductSite } from '../src/product-entry-navigation';
import type { HeaderSearchPreset } from '../src/search/header-search/types';

const { Window } = await import('happy-dom');
const window = new Window({ url: 'https://site.test/en/realms/by-address/reading' });
const restoreDomGlobals = installLayoutGlobals(window, {
  location: window.location,
  scrollTo: window.scrollTo.bind(window),
  FormData: window.FormData,
  CustomEvent: window.CustomEvent,
  HTMLInputElement: window.HTMLInputElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  matchMedia: window.matchMedia.bind(window),
});
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
// These independent controls are outside the handoff. Keep the actual page/header/shelves/lifetime and Search parser.
mock.module('../src/accounts/resource-access/link', () => ({ ResourceAccessLink: () => null }));
mock.module('../src/library/follow-target-control', () => ({ FollowTargetControl: () => null }));
mock.module('../src/community/realm-membership', () => ({ RealmMembership: () => null }));
mock.module('../src/community/realm-bans-panel', () => ({ RealmBansPanel: () => null }));
mock.module('../src/community/realm-presentation-panel', () => ({ RealmAppearancePanel: () => null }));
mock.module('../src/community/realm-setup-page', () => ({
  RealmSetupEntry: () => null,
  useRealmSetupRead: () => null,
}));
let claimRead: ((read: RealmClaimRead) => void) | undefined;
mock.module('../src/community/realm-claim-panel', () => ({
  RealmClaimPanel: (props: { onRead: typeof claimRead }) => {
    claimRead = props.onRead;
    return null;
  },
}));
const { createRoot } = await import('react-dom/client');
const { renderToString } = await import('react-dom/server');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
const { sessionQuery } = await import('../src/session/query');
const { searchApplication } = await import('../src/search/search-query-options');
const { searchSessionOwner } = await import('../src/search/search-session-owner');
const { RecentSearchBinding } = await import('../src/session/recent-search-binding');
const { RealmPage } = await import('../src/session/community-application');
const { RealmCatalogueCurrent } = await import('../src/community/realm-catalogue-current');
const { HeaderSearchPresetProvider, useHeaderSearchPreset } = await import('../src/search/header-search/preset');
const { ShellSearch } = await import('../src/search/header-search/shell-search');
const { productLink } = await import('../src/product-entry-navigation');
const { RealmPageLifetimeHost, captureRealmPageAdmission, bindRealmPageResult } =
  await import('../src/community/realm-page-lifetime');
const { m } = await import('../src/paraglide/messages.js');
const { getLocale: originalGetLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const actor = { state: 'signed-in' as const, subject: id(8), csrfToken: 'credential-one' };
function page(size = 1, realmId = id(2)): RealmPageData {
  return {
    realm: {
      id: realmId,
      continuity: realmContinuity(realmId, catalogueContext),
      title: 'Reading community',
      summary: 'Read together',
      visibility: 'public',
      credentialMode: 'anonymous',
      viewer: { state: 'member', idempotencyKey: 'membership-is-not-authority' },
      boards: [],
      published: Array.from({ length: size }, (_, index) => ({
        id: id(index + 20),
        label: `Selected ${index}`,
        labels: { en: `Selected ${index}` },
        types: ['schema:Book'],
        cover: null,
      })),
      publicationNext: 'native-continuation',
    },
  };
}
let client: InstanceType<typeof QueryClient>;
let root: Root | undefined;
let host: HTMLElement;
let current: { page: RealmPageData; locale: 'en' | 'de'; epoch: number };
const Context = createContext<typeof current | null>(null);
function Community() {
  const value = useContext(Context)!;
  const admission = useMemo(() => {
    const captured = captureRealmPageAdmission(client, {
      target: { kind: 'address', address: 'reading' },
      locale: value.locale,
      credentialMode: value.page.realm?.credentialMode ?? 'anonymous',
    });
    const bound = bindRealmPageResult(
      value.page,
      captured,
      value.page.realm?.credentialMode === 'session'
        ? { kind: 'signed-in', subject: actor.subject }
        : { kind: 'anonymous' },
    );
    if (!bound) throw new Error('Test source was not admitted');
    return bound;
  }, [value.page, value.locale, value.epoch]);
  return (
    <RealmPageLifetimeHost
      page={value.page}
      admission={admission}
      target={{ kind: 'address', address: 'reading' }}
      locale={value.locale}
      credentialMode={value.page.realm?.credentialMode ?? 'anonymous'}
    >
      <RealmPage page={value.page} />
    </RealmPageLifetimeHost>
  );
}
let currentPreset: HeaderSearchPreset | undefined;
function BrowserSearch() {
  currentPreset = useHeaderSearchPreset();
  return <ShellSearch />;
}
const rootRoute = createRootRoute({
  component: () => (
    <HeaderSearchPresetProvider>
      <header data-test-shared-search>
        <BrowserSearch />
      </header>
      <Outlet />
    </HeaderSearchPresetProvider>
  ),
});
const communityRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/en/realms/by-address/$address',
  component: Community,
});
const searchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/en/search',
  component: () => null,
});
const routeTree = rootRoute.addChildren([communityRoute, searchRoute]);
let router: ReturnType<typeof makeRouter>;
function makeRouter(initialHref: string, site?: ProductSite) {
  return createRouter({
    routeTree,
    parseSearch,
    stringifySearch,
    rewrite: { output: ({ url }) => productLink(url, site) },
    history: createMemoryHistory({ initialEntries: [initialHref] }),
    defaultPendingMinMs: 0,
  });
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
function setBrowserLocale(locale: 'en' | 'de') {
  overwriteGetLocale(() => locale);
}
function render() {
  root!.render(
    <Context.Provider value={current}>
      <QueryClientProvider client={client}>
        <RecentSearchBinding>
          <RouterProvider router={router} />
        </RecentSearchBinding>
      </QueryClientProvider>
    </Context.Provider>,
  );
}
async function mount(
  value = page(),
  signedIn = false,
  initialHref = '/en/realms/by-address/reading',
  supplyCatalogue = false,
  site?: ProductSite,
) {
  setBrowserLocale('en');
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const session = signedIn ? actor : { state: 'signed-out' as const, subject: null, csrfToken: null };
  client.setQueryData(sessionQuery.queryKey, session);
  if (site) client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted: ['search', 'search_advanced'] });
  if (supplyCatalogue) {
    // Supply the embedded Search window independently of the publication shelf and results page.
    const params = realmCatalogueSearchLoaderDeps({}, value.realm.id);
    client.setQueryData(searchApplication.queryKey('en', params, searchSessionOwner(session) ?? undefined), {
      ...searchApplication.unavailablePage(params),
      recovery: { status: 'ready' },
    });
  }
  current = { page: value, locale: 'en', epoch: 1 };
  router = makeRouter(initialHref, site);
  await router.load();
  host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    render();
    await tick();
  });
}
async function replace(value: RealmPageData, locale: 'en' | 'de' = 'en') {
  setBrowserLocale(locale);
  current = { page: value, locale, epoch: current.epoch + 1 };
  await act(async () => {
    render();
    await tick();
  });
}
const region = () => host.querySelector<HTMLElement>('[data-slot="realm-catalogue-navigation"]')!;
const field = () => host.querySelector<HTMLInputElement>('[data-test-shared-search] input[name="q"]')!;
const form = () => host.querySelector<HTMLFormElement>('[data-test-shared-search] form')!;
const browse = () => region().querySelector<HTMLAnchorElement>('a')!;
async function query(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(field(), value);
    field().dispatchEvent(new window.Event('input', { bubbles: true }) as unknown as Event);
    await tick();
  });
}
function formRequest() {
  const search = Object.fromEntries(new window.FormData(form() as never));
  return searchLoaderDeps(search);
}
function cancelled(element: Element, type = 'click') {
  return !element.dispatchEvent(new window.Event(type, { bubbles: true, cancelable: true }) as unknown as Event);
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client?.clear();
  host?.remove();
  claimRead = undefined;
  currentPreset = undefined;
  window.localStorage.clear();
  setBrowserLocale('en');
});
afterAll(() => {
  overwriteGetLocale(originalGetLocale);
  mock.restore();
  window.happyDOM.abort();
  restoreDomGlobals();
});

test('the catalogue jump focuses the section and Browse opens Search scoped to this Realm', async () => {
  await mount();
  const jump = [...host.querySelectorAll<HTMLButtonElement>('[data-slot="community-section-navigation"] button')].find(
    (button) => button.textContent === m.realm_catalogue_heading(),
  )!;
  const catalogueHeading = region().querySelector('h2')!;
  expect(jump.getAttribute('aria-controls')).toBe(catalogueHeading.id);
  const visit = router.state.location.publicHref;
  await act(async () => jump.click());
  expect(window.document.activeElement).toBe(catalogueHeading);
  expect(router.state.location.publicHref).toBe(visit);
  expect(browse().textContent?.trim()).toBe(m.realm_catalogue_browse());
  const browseAddress = new URL(browse().href);
  expect(browseAddress.pathname).toBe('/en/search');
  expect(browseAddress.hash).toBe('');
  const browseState = searchLoaderDeps(parseSearch(browseAddress.search));
  expect(browseState.resourceScope).toEqual({ kind: 'realm', id: id(2) });
  expect(browseState.ratingPopulation).toBeUndefined();
  expect(host.querySelectorAll('[data-header-search]')).toHaveLength(1);
  expect(currentPreset?.scope).toMatchObject({ kind: 'Realm', id: id(2), name: 'Reading community' });
  expect(currentPreset?.isCurrent?.()).toBe(true);
  await query('  雪 & + ?  ');
  const submitted = formRequest();
  expect(submitted).toMatchObject({ query: '  雪 & + ?  ', resourceScope: { kind: 'realm', id: id(2) } });
  expect(submitted.ratingPopulation).toBeUndefined();
  expect(submitted.cursor).toBeUndefined();
  await act(async () => {
    expect(cancelled(form(), 'submit')).toBe(true);
    await tick();
  });
  expect(router.state.location.pathname).toBe('/en/search');
  expect(searchLoaderDeps(parseSearch(router.state.location.searchStr))).toMatchObject({
    query: submitted.query,
    resourceScope: submitted.resourceScope,
  });
  await act(async () => {
    router.history.back();
    await tick();
  });
  expect(browse().href).toContain(encodeURIComponent(id(2)));
  expect(currentPreset?.scope?.id).toBe(id(2));
  expect(router.state.location.publicHref).toBe(visit);
});

test('Browse and header Search keep shelf state on the Realm history entry only', async () => {
  const shared = '/en/realms/by-address/reading?node=publications&cursor=shelf%2Btwo#realm-catalogue-works';
  await mount(page(), false, shared);
  for (const source of ['browse', 'header']) {
    if (source === 'header') await query('Prince');
    await act(async () => {
      if (source === 'browse') browse().click();
      else expect(cancelled(form(), 'submit')).toBe(true);
      await tick();
    });
    const address = new URL(router.state.location.publicHref, 'https://site.test');
    expect(address.pathname).toBe('/en/search');
    expect(address.hash).toBe('');
    for (const key of ['view', 'node', 'cursor', 'searchCursor']) expect(address.searchParams.has(key)).toBe(false);
    expect(searchLoaderDeps(parseSearch(address.search))).toMatchObject({
      query: source === 'header' ? 'Prince' : '',
      resourceScope: { kind: 'realm', id: id(2) },
    });
    await act(async () => {
      router.history.back();
      await tick();
    });
    expect(router.state.location.publicHref).toBe(shared);
    expect(region()).not.toBeNull();
  }
});

test('a dedicated Realm keeps Browse and the shared GET form on the admitted catalogue and retires closed actions', async () => {
  const path = '/en/realms/by-address/reading';
  const shared = `${path}?view=catalogue&node=publications&cursor=shelf`;
  await mount(page(), false, shared, true, {
    entry: { origin: window.location.origin, mode: 'site', product: 'realms' },
    website: 'https://www.example.test',
  });
  const fresh = `${path}?view=catalogue#realm-catalogue-works`;
  expect(browse().getAttribute('href')).toBe(fresh);
  await act(async () => {
    browse().click();
    await tick();
  });
  expect(router.state.location.publicHref).toBe(fresh);
  await act(async () => {
    router.history.back();
    await tick();
  });
  expect(router.state.location.publicHref).toBe(shared);
  await query('雪 & Prince');
  expect(form().getAttribute('action')).toBe(path);
  expect(new window.FormData(form() as never).get('view')).toBe('catalogue');
  const submitted = formRequest();
  expect(submitted.resourceScope).toEqual({ kind: 'realm', id: id(2) });
  await act(async () => {
    expect(cancelled(form(), 'submit')).toBe(true);
    await tick();
  });
  expect(router.state.location.pathname).toBe(path);
  const search = parseSearch(router.state.location.searchStr);
  expect(search.view).toBe('catalogue');
  expect(search.cursor).toBeUndefined();
  expect(realmCatalogueSearchLoaderDeps(search, id(2))).toMatchObject({
    query: '雪 & Prince',
    resourceScope: submitted.resourceScope,
  });
  const previous = currentPreset!;
  await act(async () => {
    client.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted: ['search'] });
    await tick();
  });
  expect(previous.isCurrent?.()).toBe(false);
  expect(region().querySelector('a')).toBeNull();
  expect(region().textContent).toContain(m.realm_catalogue_unavailable());
  expect(currentPreset?.scope?.id).toBe(id(2));
  expect(currentPreset?.scope?.searchAction).toBeUndefined();
});

test('bounded navigation is independent of 1/6/12 supplied publications and does not start a read', async () => {
  const previousFetch = globalThis.fetch;
  const reads = mock(async () => {
    throw new Error('Catalogue navigation must not request data');
  });
  globalThis.fetch = Object.assign(reads, { preconnect: previousFetch.preconnect }) as typeof fetch;
  try {
    await mount(page(1), false, undefined, true);
    const href = browse().href;
    for (const size of [1, 6, 12]) {
      await replace(page(size));
      expect(host.querySelectorAll('a[href*="/subjects/"]')).toHaveLength(size);
      expect(browse().href).toBe(href);
      expect(host.textContent).toContain(m.realm_publications_more());
      expect(formRequest()).toMatchObject({ query: '', resourceScope: { kind: 'realm', id: id(2) } });
    }
    expect(reads).not.toHaveBeenCalled();
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('read, Realm, route and locale replacements retire the old scoped entry and preserve only the current destinations', async () => {
  await mount();
  for (const replacement of ['read', 'realm', 'route', 'locale'] as const) {
    const previous = currentPreset!;
    const oldLink = browse();
    expect(previous.isCurrent?.()).toBe(true);
    if (replacement === 'route')
      await act(async () => {
        await router.navigate({ to: '/en/realms/by-address/$address', params: { address: 'different' } });
        await tick();
      });
    else await replace(page(1, replacement === 'realm' ? id(3) : id(2)), replacement === 'locale' ? 'de' : 'en');
    expect(oldLink.isConnected).toBe(false);
    expect(previous.isCurrent?.()).toBe(false);
    expect(currentPreset?.isCurrent?.()).toBe(true);
    expect(formRequest().resourceScope).toEqual({ kind: 'realm', id: current.page.realm!.id });
  }
  expect(new URL(browse().href).pathname).toBe('/de/search');
  expect(new URL(form().action).pathname).toBe('/de/search');
});

test('closed, orphaned, denied, malformed and unconfigured Realms retire catalogue destinations', async () => {
  expect(realmCatalogueEntry(null, 'en')).toBeNull();
  await mount();
  for (const state of ['closed', 'orphaned', 'denied', 'unavailable', 'malformed', 'unconfigured'] as const) {
    await replace(page());
    const oldLink = browse();
    const previous = currentPreset!;
    if (state === 'malformed') await replace(page(1, 'space-address'));
    else if (state === 'unconfigured') {
      const social = page(0);
      social.realm.continuity = realmContinuity(social.realm.id, null);
      social.realm.publicationNext = null;
      await replace(social);
    } else {
      await act(async () => {
        if (state === 'orphaned') {
          claimRead!({
            kind: 'ready',
            admission: 'signed-out',
            snapshot: {
              ...realmContinuity(id(2), catalogueContext),
              headRevisionId: id(94),
              ownershipState: 'orphaned',
              governanceReadOnly: true,
              orphanedAt: '2026-09-01T00:00:00Z',
              claimEligibleAt: '2026-09-02T00:00:00Z',
            },
          });
        } else claimRead!({ kind: state });
        for (const event of ['click', 'auxclick', 'contextmenu']) expect(cancelled(oldLink, event)).toBe(true);
        await tick();
      });
    }
    if (state === 'unconfigured') expect(region()).toBeNull();
    else {
      expect(region().querySelector('a, form, input')).toBeNull();
      expect(region().textContent).toContain(m.realm_catalogue_unavailable());
      expect(region().textContent).not.toContain('Reading community');
    }
    expect(oldLink.isConnected).toBe(false);
    expect(previous.isCurrent?.()).toBe(false);
    expect(currentPreset).toBeUndefined();
    expect(formRequest().resourceScope).toBeUndefined();
  }
});

test('observed account, same-account credential, readiness and equal session replacements cannot revive private destinations', async () => {
  const privatePage = () => {
    const value = page();
    value.realm!.credentialMode = 'session';
    value.realm!.visibility = 'protected';
    return value;
  };
  await mount(privatePage(), true);
  for (const observation of [
    { ...actor, subject: id(9) },
    { ...actor, csrfToken: 'credential-two' },
    { state: 'unknown', subject: null, csrfToken: null },
    actor,
  ]) {
    if (!region()) {
      await act(async () => {
        client.setQueryData(sessionQuery.queryKey, actor);
      });
      await replace(privatePage());
    }
    const previous = currentPreset!;
    const oldLink = browse();
    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, observation);
      expect(cancelled(oldLink)).toBe(true);
      expect(previous.isCurrent?.()).toBe(false);
      expect(cancelled(form(), 'submit')).toBe(true);
      await tick();
    });
    expect(host.querySelector('[data-slot="realm-catalogue-navigation"]')).toBeNull();
    expect(oldLink.isConnected).toBe(false);
    expect(previous.isCurrent?.()).toBe(false);
    expect(currentPreset).toBeUndefined();
    expect(formRequest().resourceScope).toBeUndefined();
    expect(router.state.location.pathname).toBe('/en/realms/by-address/reading');
    await act(async () => {
      client.setQueryData(sessionQuery.queryKey, actor);
    });
    expect(host.querySelector('[data-slot="realm-catalogue-navigation"]')).toBeNull();
  }
});

test('a cached signed-in reader cannot put a protected community destination into server presentation', async () => {
  await mount();
  const protectedPage = page();
  protectedPage.realm!.credentialMode = 'session';
  protectedPage.realm!.visibility = 'protected';
  protectedPage.realm!.title = 'Previous reader protected community';
  await act(async () => client.setQueryData(sessionQuery.queryKey, actor));
  const serverRoute = createRootRoute({
    component: () => <RealmCatalogueCurrent page={protectedPage} headingId="realm-catalogue-test" available />,
  });
  const serverRouter = createRouter({
    routeTree: serverRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  await serverRouter.load();
  const html = renderToString(
    <QueryClientProvider client={client}>
      <RouterProvider router={serverRouter} />
    </QueryClientProvider>,
  );
  expect(html).toContain(m.realm_catalogue_unavailable());
  expect(html).not.toContain(protectedPage.realm!.title);
  expect(html).not.toContain(protectedPage.realm!.id);
  expect(html).not.toContain('/en/search?');
});

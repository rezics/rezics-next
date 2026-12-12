import { catalogueContext, realmContinuity } from './helpers/realm-continuity';
import { afterAll, afterEach, describe, expect, mock, test } from 'bun:test';
import { act, createElement, StrictMode, useState, type ReactNode } from 'react';
import type { QueryClient } from '@tanstack/react-query';
import type { Root } from 'react-dom/client';
import * as start from '../.storybook/react-start';
import { requireWebCheckCustody } from '../scripts/web-check-custody';
import type { RealmPageQueryResult } from '../src/community/realm-queries';
import type { RealmHome, RealmPageData, ShelfPage, PublishedSubject } from '../src/community/realm-page-model';
import type { RealmPageAdmission, RealmPageTarget } from '../src/community/realm-page-lifetime';

// This fixture mounts full routes in Happy DOM. A test-name filter still evaluates the entire module.
requireWebCheckCustody();

const traceMemory = process.env.REZICS_WEB_SPACE_FIXTURE_MEMORY_TRACE === '1';
function markMemory(stage: string, details: Record<string, string | number> = {}) {
  if (!traceMemory) return;
  const { rss, heapUsed } = process.memoryUsage();
  console.error(JSON.stringify({ fixture: 'space-page-lifetime', stage, rss, heapUsed, ...details }));
}

markMemory('fixture-entry', { bun: Bun.version, constrainedMemory: process.constrainedMemory() ?? 0 });
// Resolve Web's own declared dev dependency, not a different installation visible from Puck's package root.
const happyDomPath = Bun.resolveSync('happy-dom', import.meta.dir);
if (traceMemory) {
  let version = 'unknown';
  try {
    ({ version } = await Bun.file(new URL('../package.json', Bun.pathToFileURL(happyDomPath))).json());
  } catch {
    // The path remains diagnostic if the installed layout changes.
  }
  markMemory('happy-dom-resolved', { path: happyDomPath, version });
}
const { Window } = await import(happyDomPath);
markMemory('happy-dom-imported');
const window = new Window({ url: 'https://site.test/en/realms/by-address/atlas-member' });
const canonical = window.document.createElement('link');
canonical.rel = 'canonical';
canonical.href = window.location.href;
window.document.head.append(canonical);
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  location: window.location,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLFormElement: window.HTMLFormElement,
  Element: window.Element,
  Node: window.Node,
  Document: window.Document,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  matchMedia: window.matchMedia.bind(window),
  scrollTo: window.scrollTo.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previousGlobals = new Map(
  Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
);
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
markMemory('dom-ready');

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const address = 'atlas-member';
const realmId = id(2);
const reader = id(3);
const characterId = id(4);
const publishedId = id(5);
const title = 'Lifetime Realm';
const viewer = (csrfToken: string | null = 'csrf-one') => ({ state: 'signed-in' as const, subject: reader, csrfToken });
const signedOut = () => ({ state: 'signed-out' as const, subject: null, csrfToken: null });

const publication = (idValue = publishedId, name = 'Original publication'): PublishedSubject => ({
  id: idValue,
  publicationId: idValue.replace('0192f3a0', '0192f3a1'),
  labels: { en: name },
  label: name,
  types: ['schema:Book'],
  typeName: 'Book',
  cover: null,
});
const character = (idValue = characterId, name = 'Original character'): PublishedSubject => ({
  ...publication(idValue, name),
  types: ['wd:Q95074'],
  typeName: 'Character',
});
function realmHome(credentialMode: 'anonymous' | 'session' = 'anonymous'): RealmHome {
  return {
    id: realmId,
    title,
    continuity: realmContinuity(realmId, catalogueContext),
    summary: 'Lifetime test Realm',
    visibility: 'public',
    boards: [],
    published: [publication()],
    unavailablePublished: 0,
    publicationNext: 'publication-cursor-one',
    credentialMode,
    viewer: null,
  };
}
function pageFor(routeAddress: string | null, mode: 'anonymous' | 'session' = 'anonymous', name = title): RealmPageData {
  return { realm: { ...realmHome(mode), address: routeAddress, title: name } };
}

type ShelfInput = { realmId: string; category?: 'characters'; cursor?: string; credentialMode: 'anonymous' | 'session' };
type PageInput = { address: string; credentialMode: 'anonymous' | 'session' };
type RealmInput = { realmId: string; credentialMode: 'anonymous' | 'session' };

const calls = {
  pages: [] as PageInput[],
  realms: [] as RealmInput[],
  characters: [] as ShelfInput[],
  publications: [] as ShelfInput[],
};
let pageReader: (input: PageInput) => Promise<RealmPageData> = async (input) => pageFor(input.address, input.credentialMode);
let realmReader: (
  input: RealmInput,
) => Promise<{ kind: 'page'; page: RealmPageData } | { kind: 'redirect'; address: string }> = async () => ({
  kind: 'page',
  page: pageFor(null),
});
const initialCharacters = async (): Promise<ShelfPage<PublishedSubject>> => ({
  kind: 'page',
  items: [character()],
  next: 'character-cursor-one',
  unavailable: 0,
});
let characterReader: (input: ShelfInput) => Promise<ShelfPage<PublishedSubject>> = initialCharacters;
let publicationReader: (input: ShelfInput) => Promise<ShelfPage<PublishedSubject>> = async () => ({
  kind: 'page',
  items: [],
  next: null,
  unavailable: 0,
});
let showMembershipHarness = false;
let membershipCurrent = true;
let membershipFocusEligible = true;
let membershipResult: boolean | undefined;
let membershipButton: HTMLButtonElement | null = null;

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
// Keep this mock closed: loading the actual realm-actions module leaves the public hydrate empty.
mock.module('../src/community/realm-actions', () => ({
  readRealmPage: ({ data }: { data: PageInput }) => {
    calls.pages.push(structuredClone(data));
    return pageReader(data).then((page) => ({
      ...page,
      readerOrigin:
        data.credentialMode === 'anonymous'
          ? { kind: 'anonymous' as const }
          : { kind: 'signed-in' as const, subject: reader },
    }));
  },
  locateRealmPage: ({ data }: { data: RealmInput }) => {
    calls.realms.push(structuredClone(data));
    return realmReader(data).then((located) => ({
      ...located,
      readerOrigin:
        data.credentialMode === 'anonymous'
          ? { kind: 'anonymous' as const }
          : { kind: 'signed-in' as const, subject: reader },
    }));
  },
  readRealmPublications: ({ data }: { data: ShelfInput }) => {
    const category = data.category === 'characters';
    (category ? calls.characters : calls.publications).push(structuredClone(data));
    const read = category ? characterReader : publicationReader;
    return read(data).then((page) => ({
      ...page,
      ...(category && page.kind === 'page' ? { category: { key: 'characters', id: id(7) } } : {}),
      readerOrigin:
        data.credentialMode === 'anonymous'
          ? { kind: 'anonymous' as const }
          : { kind: 'signed-in' as const, subject: reader },
    }));
  },
  changeRealmPublication: async () => ({ kind: 'unavailable' }),
  changeRealmMembership: async () => ({ outcome: 'refused' }),
  readRealmSetup: async () => ({ kind: 'failure', reason: 'unavailable', status: 503 }),
  changeRealmSetup: async () => ({ kind: 'failure', reason: 'unavailable', status: 503 }),
  resolveRealmSetupChoice: async () => ({ kind: 'failure', reason: 'unavailable', status: 503 }),
  searchRealmSetupContexts: async () => ({ kind: 'failure', reason: 'unavailable', status: 503 }),
  readRealmPublicationPreparation: async () => ({ kind: 'unavailable' }),
}));
markMemory('before-product-imports');
const actualMembership = await import('../src/community/realm-membership');
const actualHeader = await import('../src/community/realm-home-header');
// Capture the component values before mock.module replaces their live exports.
const realMembership = actualMembership.RealmMembership;
const realHeader = actualHeader.RealmHomeHeader;
mock.module('../src/accounts/resource-access/link', () => ({ ResourceAccessLink: () => null }));
mock.module('../src/library/follow-target-control', () => ({
  FollowTargetControl: ({ renderAction }: import('../src/library/follow-control').FollowControlProps) =>
    renderAction?.({ following: false, entry: null }) ?? null,
}));
mock.module('../src/community/realm-membership', () => ({
  ...actualMembership,
  RealmMembership: (props: Parameters<typeof realMembership>[0]) => {
    if (!showMembershipHarness) return createElement(realMembership, props);
    return createElement(
      'button',
      {
        ref: (element: HTMLButtonElement | null) => {
          membershipButton = element;
        },
        type: 'button',
        onClick: () => {
          membershipResult =
            props.onCompleted?.({
              realmId: props.realm.id,
              action: 'join',
              membership: 'member',
              current: () => membershipCurrent,
              focusEligible: () => membershipFocusEligible,
            }) === true;
        },
      },
      'Membership completion',
    );
  },
}));
mock.module('../src/community/realm-bans-panel', () => ({ RealmBansPanel: () => null }));
mock.module('../src/community/realm-presentation-panel', () => ({ RealmAppearancePanel: () => null }));
mock.module('../src/community/realm-claim-panel', () => ({ RealmClaimPanel: () => null }));
mock.module('../src/community/container-lifecycle-controls', () => ({ ContainerLifecyclePanel: () => null }));
mock.module('../src/community/realm-home-header', () => ({
  ...actualHeader,
  RealmHomeHeader: (props: Parameters<typeof realHeader>[0]) =>
    showMembershipHarness ? createElement('header', null, props.participation) : createElement(realHeader, props),
}));

const { createRoot } = await import('react-dom/client');
const { renderToString } = await import('react-dom/server');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRootRouteWithContext, createRouter, Outlet, RouterProvider } =
  await import('@tanstack/react-router');
// Another focused file may have imported these static browser defaults during server rendering.
const queryDefaults = await import('../src/kernel/query');
mock.module('../src/kernel/query', () => ({
  ...queryDefaults,
  personalRead: { ...queryDefaults.personalRead, enabled: typeof window !== 'undefined' },
}));
const { sessionQuery } = await import('../src/session/query');
const { addressedRealmQuery, useShelfList } = await import('../src/community/realm-queries');
const { ShelfContinuation } = await import('../src/community/publication-controls-view');
const { captureRealmPageAdmission, RealmPageLifetimeHost, useRealmPageLifetime, releaseRealmPageSessionSource } =
  await import('../src/community/realm-page-lifetime');
const { releaseRealmMembershipLifetime } = await import('../src/community/realm-membership-lifetime');
const { releasePublicationSessionSource } = await import('../src/community/publication-controls-view');
const { RealmCharacters } = await import('../src/community/realm-community/characters');
const { RealmPage, useCommunityApplication } = await import('../src/session/community-application');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { Route: namedRealmRoute } = await import('../src/routes/realms/by-address/$address');
const { Route: realmRoute } = await import('../src/routes/realms/$id');
markMemory('product-imports-ready');

type RouteLoader = (input: {
  params: { address: string };
  context: { queryClient: QueryClient; credentialMode: 'anonymous' };
  abortController: AbortController;
}) => Promise<{ page: RealmPageData; admission: RealmPageAdmission }>;
const actualNamedRealmLoader = (namedRealmRoute.options as unknown as { loader: RouteLoader }).loader;

function fileRouteTree(route: unknown, path: string) {
  const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient; credentialMode: 'anonymous' | 'session' }>()({
    component: Outlet,
  });
  const registered = (route as { update: (options: never) => unknown }).update({
    id: path,
    path,
    getParentRoute: () => rootRoute,
  } as never);
  return rootRoute.addChildren([registered as never]);
}

async function mountFileRoute(
  tree: ReturnType<typeof fileRouteTree>,
  entry: string,
  queryClient: QueryClient,
  credentialMode: 'anonymous' | 'session' = 'anonymous',
) {
  markMemory('file-route-mount-entry');
  clients.add(queryClient);
  await close(queryClient);
  calls.pages.length = 0;
  calls.realms.length = 0;
  calls.characters.length = 0;
  calls.publications.length = 0;
  client = queryClient;
  const nextRouter = createRouter({
    routeTree: tree,
    history: createMemoryHistory({ initialEntries: [entry] }),
    // RouterProvider attaches to the route already loaded below. Invalidation still starts a fresh read.
    defaultStaleTime: Infinity,
    context: { queryClient, credentialMode },
  });
  router = nextRouter;
  await nextRouter.load();
  root = createRoot(host);
  await act(async () => {
    markMemory('before-file-route-render');
    root!.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={nextRouter} />
      </QueryClientProvider>,
    );
    await tick();
  });
  markMemory('file-route-mount-ready');
}

const host = window.document.createElement('main') as unknown as HTMLElement;
window.document.body.append(host);
const clients = new Set<QueryClient>();
function testClient() {
  // Admission owns the exact committed Query across the loader-to-mount handoff. close() clears each visit.
  const next = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.add(next);
  return next;
}
let root: Root | undefined;
let client: QueryClient | undefined;
let router: ReturnType<typeof createRouter> | undefined;
let view: ReactNode = null;
let strictMode = false;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function pageTarget(routeAddress = address): RealmPageTarget {
  return { kind: 'address', address: routeAddress };
}

// Mount both consumers under one admission to exercise concurrent continuations independently of tab routing.
function Characters({ realm }: RealmPageData) {
  const application = useCommunityApplication();
  return (
    <RealmCharacters
      application={application}
      realm={realm}
      returnTo={`/en/realms/by-address/${address}`}
      onReadingChange={() => {}}
    />
  );
}

function PageFrame({
  bothShelves = false,
  page,
  admission,
  target = pageTarget(),
  locale = 'en',
  credentialMode = 'anonymous',
}: {
  bothShelves?: boolean;
  page: RealmPageData;
  admission: RealmPageAdmission;
  target?: RealmPageTarget;
  locale?: string;
  credentialMode?: 'anonymous' | 'session';
}) {
  return (
    <RealmPageLifetimeHost
      page={page}
      admission={admission}
      target={target}
      locale={locale}
      credentialMode={credentialMode}
    >
      <RealmPage page={page} />
      {bothShelves ? <Characters realm={page.realm} /> : null}
    </RealmPageLifetimeHost>
  );
}

let latestShelfProbe: ReturnType<typeof useShelfList<PublishedSubject>> | undefined;

function ShelfProbe({
  initial,
  read,
}: {
  initial: { items: PublishedSubject[]; next: string | null; unavailable: number; credentialMode: 'anonymous' | 'session' };
  read: (input: { cursor?: string; credentialMode: 'anonymous' | 'session' }) => Promise<ShelfPage<PublishedSubject>>;
}) {
  const lifetime = useRealmPageLifetime();
  const shelf = useShelfList(initial, read, lifetime);
  latestShelfProbe = shelf;
  return (
    <>
      <output aria-label="Shelf probe">{shelf.items.map((item) => item.label).join(',')}</output>
      <ShelfContinuation {...shelf} label={m.inbox_load_more()} />
    </>
  );
}

async function loadNamedRealmRoute(
  queryClient: QueryClient,
  routeAddress = address,
): Promise<{ page: RealmPageData; admission: RealmPageAdmission }> {
  return actualNamedRealmLoader({
    params: { address: routeAddress },
    context: { queryClient, credentialMode: 'anonymous' },
    abortController: new AbortController(),
  });
}

function sameQueryKey(actual: readonly unknown[], expected: readonly unknown[]) {
  return actual.length === expected.length && actual.every((part, index) => part === expected[index]);
}

function retireObservedSession(client: QueryClient, transition: 'equal' | 'error' | 'remove' | 'aba') {
  if (transition === 'equal') client.setQueryData(sessionQuery.queryKey, viewer());
  if (transition === 'aba') {
    client.setQueryData(sessionQuery.queryKey, signedOut());
    client.setQueryData(sessionQuery.queryKey, viewer());
  }
  if (transition === 'remove') client.removeQueries({ queryKey: sessionQuery.queryKey, exact: true });
  if (transition === 'error') {
    const query = client.getQueryCache().find({ queryKey: sessionQuery.queryKey, exact: true });
    if (!query) throw new Error('Missing prepared session query');
    query.setState({
      ...query.state,
      status: 'error',
      error: new Error('session refresh failed'),
      errorUpdateCount: query.state.errorUpdateCount + 1,
    });
  }
}

async function loadSessionRealm(queryClient: QueryClient, routeAddress = address, locale = 'en') {
  const admission = captureRealmPageAdmission(queryClient, {
    target: pageTarget(routeAddress),
    locale,
    credentialMode: 'session',
  });
  const result = await queryClient.fetchQuery(addressedRealmQuery(routeAddress, locale, 'session', admission));
  return { page: result.page, admission: result.admission };
}

let replaceView: ((node: ReactNode) => void) | undefined;
function PageTestView() {
  const [rendered, setRendered] = useState(() => view);
  replaceView = (node) => setRendered(() => node);
  return rendered;
}
function makeRouter(queryClient: QueryClient) {
  const rootRoute = createRootRoute({ component: PageTestView });
  const nextRouter = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { queryClient, credentialMode: 'anonymous' },
  });
  router = nextRouter;
  return nextRouter;
}

async function mount(
  node: ReactNode,
  options: {
    strict?: boolean;
    session?: ReturnType<typeof viewer> | ReturnType<typeof signedOut> | null;
    queryClient?: QueryClient;
  } = {},
) {
  markMemory('mount-entry');
  const nextClient = options.queryClient ?? testClient();
  clients.add(nextClient);
  await close(nextClient);
  calls.pages.length = 0;
  calls.realms.length = 0;
  calls.characters.length = 0;
  calls.publications.length = 0;
  pageReader = async (input) => pageFor(input.address, input.credentialMode);
  realmReader = async () => ({ kind: 'page', page: pageFor(null) });
  characterReader = initialCharacters;
  publicationReader = async () => ({ kind: 'page', items: [], next: null, unavailable: 0 });
  client = nextClient;
  if (options.session && !options.queryClient) nextClient.setQueryData(sessionQuery.queryKey, options.session);
  view = node;
  strictMode = options.strict ?? false;
  const nextRouter = makeRouter(nextClient);
  await nextRouter.load();
  root = createRoot(host);
  const contents = strictMode ? (
    <StrictMode>
      <RouterProvider router={nextRouter} />
    </StrictMode>
  ) : (
    <RouterProvider router={nextRouter} />
  );
  await act(async () => {
    markMemory('before-react-render');
    root!.render(<QueryClientProvider client={nextClient}>{contents}</QueryClientProvider>);
    await tick();
  });
  markMemory('mount-ready');
}

async function repaint(node: ReactNode) {
  view = node;
  const contents = strictMode ? (
    <StrictMode>
      <RouterProvider router={router!} />
    </StrictMode>
  ) : (
    <RouterProvider router={router!} />
  );
  await act(async () => {
    replaceView?.(node);
    root!.render(<QueryClientProvider client={client!}>{contents}</QueryClientProvider>);
    await tick();
  });
}

async function close(keep?: QueryClient) {
  if (root) {
    await act(async () => {
      root!.unmount();
      await tick();
    });
    root = undefined;
  }
  for (const item of [...clients]) {
    if (item === keep) continue;
    item.cancelQueries();
    item.clear();
    releaseRealmPageSessionSource(item);
    releaseRealmMembershipLifetime(item);
    releasePublicationSessionSource(item);
    clients.delete(item);
  }
  client = keep;
  router = undefined;
  replaceView = undefined;
  strictMode = false;
  host.textContent = '';
  latestShelfProbe = undefined;
}

function click(label: string) {
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
  if (!button) throw new Error(`No button named ${label}`);
  button.click();
}

async function settle() {
  await act(async () => {
    await tick();
  });
}

afterEach(async () => {
  await close();
  setLocale('en', { reload: false });
  pageReader = async (input) => pageFor(input.address, input.credentialMode);
  realmReader = async () => ({ kind: 'page', page: pageFor(null) });
  characterReader = initialCharacters;
  publicationReader = async () => ({ kind: 'page', items: [], next: null, unavailable: 0 });
  calls.pages.length = 0;
  calls.realms.length = 0;
  calls.characters.length = 0;
  calls.publications.length = 0;
  showMembershipHarness = false;
  membershipCurrent = true;
  membershipFocusEligible = true;
  membershipResult = undefined;
  membershipButton = null;
});

afterAll(async () => {
  mock.restore();
  await close();
  host.remove();
  await window.happyDOM.close();
  for (const [key, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

describe('Complete Realm route/query/page/shelf caller lifetime', () => {
  test('the actual addressed Realm loader binds its anonymous read and the public page hydrates through initial session preparation', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const loaded = await loadNamedRealmRoute(nextClient);
    expect(loaded.admission).toMatchObject({
      credentialMode: 'anonymous',
      locale: 'en',
      target: { kind: 'address', address },
      sessionState: 'unknown',
      sessionDataUpdateCount: 0,
    });
    expect(calls.pages).toEqual([{ address, credentialMode: 'anonymous' }]);

    view = <PageFrame page={loaded.page} admission={loaded.admission} />;
    const nextRouter = makeRouter(nextClient);
    await nextRouter.load();
    const initial = (
      <QueryClientProvider client={nextClient}>
        <RouterProvider router={nextRouter} />
      </QueryClientProvider>
    );
    const serverHtml = renderToString(initial);
    expect(serverHtml).toContain(title);

    // The browser prepares its ordinary anonymous session after the loader snapshot exists.
    nextClient.setQueryData(sessionQuery.queryKey, signedOut());
    root = createRoot(host);
    await act(async () => {
      root!.render(initial);
      await tick();
    });
    expect(host.textContent).toContain(title);
    expect(calls.pages).toHaveLength(1);
  });

  test('the actual Realm loader binds its target and locale to the same page and shelf composition', async () => {
    setLocale('ja', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, signedOut());
    realmReader = async () => ({ kind: 'page', page: pageFor(null) });
    await mountFileRoute(fileRouteTree(realmRoute, '/realms/$id'), `/realms/${realmId}?view=publications`, nextClient);
    expect(calls.realms).toEqual([{ realmId, credentialMode: 'anonymous' }]);
    expect(host.textContent).toContain(title);
    expect(host.querySelector('#realm-published-heading')?.textContent).toBe(m.realm_published_heading());
    expect(host.querySelector('#realm-characters-heading')).toBeNull();
    expect(calls.characters).toEqual([]);
    expect(host.textContent).toContain('Original publication');
  });

  test('mounted route recovery refreshes one retired public visit without looping', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, signedOut());
    let reads = 0;
    pageReader = async (input) => {
      reads++;
      return pageFor(input.address, input.credentialMode, `Mounted public result ${reads}`);
    };
    await mountFileRoute(
      fileRouteTree(namedRealmRoute, '/realms/by-address/$address'),
      `/realms/by-address/${address}`,
      nextClient,
    );
    expect(host.textContent).toContain('Mounted public result 1');
    await act(async () => {
      nextClient.setQueryData(sessionQuery.queryKey, signedOut());
      await tick();
    });
    await settle();
    expect(host.textContent).toContain('Mounted public result 2');
    expect(reads).toBe(2);
    expect(calls.pages).toHaveLength(2);
  });

  test('the actual addressed Realm route composes its signed-in query and hides an obsolete ready result while the replacement is pending', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, viewer());
    const replacement = deferred<RealmPageData>();
    let privateReads = 0;
    pageReader = async (input) => {
      if (input.credentialMode === 'anonymous')
        return pageFor(input.address, input.credentialMode, 'Public route page');
      privateReads++;
      if (privateReads === 1)
        return pageFor(input.address, input.credentialMode, 'Original private route page');
      return replacement.promise;
    };

    await mountFileRoute(
      fileRouteTree(namedRealmRoute, '/realms/by-address/$address'),
      `/realms/by-address/${address}`,
      nextClient,
    );
    await settle();
    expect(host.textContent).toContain('Original private route page');
    expect(calls.pages).toEqual([
      { address, credentialMode: 'anonymous' },
      { address, credentialMode: 'session' },
    ]);

    await act(async () => {
      nextClient.setQueryData(sessionQuery.queryKey, viewer('csrf-replacement'));
      await tick();
    });
    expect(host.textContent).not.toContain('Original private route page');
    expect(calls.pages).toHaveLength(3);
    replacement.resolve(pageFor(address, 'session', 'Replacement private route page'));
    await settle();
    expect(host.textContent).toContain('Replacement private route page');
  });

  test('a same-key cached route success is refreshed before the loader can reuse it for a later visit', async () => {
    const nextClient = testClient();
    client = nextClient;
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const first = await loadNamedRealmRoute(nextClient);
    expect(first.page.realm.title).toBe(title);
    pageReader = async (input) => pageFor(input.address, input.credentialMode, 'Fresh route read');
    const second = await loadNamedRealmRoute(nextClient);
    expect(second.admission.readId).not.toBe(first.admission.readId);
    expect(second.page.realm.title).toBe('Fresh route read');
    expect(calls.pages).toHaveLength(2);
  });

  test('the actual loader recovers once when its committed Query success is retired before continuation', async () => {
    setLocale('en', { reload: false });
    for (const transition of ['equal', 'error', 'remove', 'aba'] as const) {
      calls.pages.length = 0;
      const nextClient = testClient();
      client = nextClient;
      nextClient.setQueryData(sessionQuery.queryKey, viewer());
      let reads = 0;
      pageReader = async (input) => {
        reads++;
        return pageFor(input.address, input.credentialMode, `${transition} read ${reads}`);
      };
      const queryKey = addressedRealmQuery(address, 'en', 'anonymous').queryKey;
      let retired = false;
      const stop = nextClient.getQueryCache().subscribe((event) => {
        if (
          !retired &&
          event.type === 'updated' &&
          'action' in event &&
          event.action.type === 'success' &&
          sameQueryKey(event.query.queryKey, queryKey)
        ) {
          retired = true;
          retireObservedSession(nextClient, transition);
        }
      });
      try {
        const recovered = await loadNamedRealmRoute(nextClient);
        expect(retired).toBe(true);
        expect(recovered.page.realm.title).toBe(`${transition} read 2`);
        expect(reads).toBe(2);
        expect(calls.pages).toHaveLength(2);
      } finally {
        stop();
      }
    }
  });

  test('a session Query setState notification retires the actual loader read', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, viewer());
    calls.pages.length = 0;
    let reads = 0;
    pageReader = async (input) => {
      reads++;
      return pageFor(input.address, input.credentialMode, `setState read ${reads}`);
    };
    const queryKey = addressedRealmQuery(address, 'en', 'anonymous').queryKey;
    let retired = false;
    const stop = nextClient.getQueryCache().subscribe((event) => {
      if (
        retired ||
        event.type !== 'updated' ||
        !('action' in event) ||
        event.action.type !== 'success' ||
        !sameQueryKey(event.query.queryKey, queryKey)
      )
        return;
      retired = true;
      const session = nextClient.getQueryCache().find({ queryKey: sessionQuery.queryKey, exact: true });
      if (!session) throw new Error('Missing prepared session query');
      session.setState({ ...session.state });
    });
    try {
      const recovered = await loadNamedRealmRoute(nextClient);
      expect(retired).toBe(true);
      expect(recovered.page.realm.title).toBe('setState read 2');
      expect(reads).toBe(2);
    } finally {
      stop();
    }
  });

  test('the actual loader stops after one fresh recovery when each committed result is retired', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, viewer());
    let reads = 0;
    pageReader = async (input) => {
      reads++;
      return pageFor(input.address, input.credentialMode, `Retired attempt ${reads}`);
    };
    const queryKey = addressedRealmQuery(address, 'en', 'anonymous').queryKey;
    const stop = nextClient.getQueryCache().subscribe((event) => {
      if (
        event.type === 'updated' &&
        'action' in event &&
        event.action.type === 'success' &&
        sameQueryKey(event.query.queryKey, queryKey)
      )
        nextClient.setQueryData(sessionQuery.queryKey, viewer());
    });
    try {
      await expect(loadNamedRealmRoute(nextClient)).rejects.toThrow('obsolete visit');
      expect(reads).toBe(2);
      expect(calls.pages).toHaveLength(2);
    } finally {
      stop();
    }
  });

  test('removing the exact original Query allows one fresh read when no successor owns its cache entry', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    let reads = 0;
    pageReader = async (input) => {
      reads++;
      return pageFor(input.address, input.credentialMode, `Fresh after removal ${reads}`);
    };
    const queryKey = addressedRealmQuery(address, 'en', 'anonymous').queryKey;
    let removed = false;
    const stop = nextClient.getQueryCache().subscribe((event) => {
      if (
        !removed &&
        event.type === 'updated' &&
        'action' in event &&
        event.action.type === 'success' &&
        sameQueryKey(event.query.queryKey, queryKey)
      ) {
        removed = true;
        nextClient.removeQueries({ queryKey, exact: true });
      }
    });
    try {
      const recovered = await loadNamedRealmRoute(nextClient);
      expect(removed).toBe(true);
      expect(recovered.page.realm.title).toBe('Fresh after removal 2');
      expect(reads).toBe(2);
    } finally {
      stop();
    }
  });

  test('a replaced result or recreated healthy Query stays owned by its successor', async () => {
    setLocale('en', { reload: false });
    for (const replacement of ['result', 'query'] as const) {
      calls.pages.length = 0;
      const nextClient = testClient();
      client = nextClient;
      let reads = 0;
      pageReader = async (input) => {
        reads++;
        return pageFor(input.address, input.credentialMode, `Predecessor ${reads}`);
      };
      const queryKey = addressedRealmQuery(address, 'en', 'anonymous').queryKey;
      let replaced = false;
      let originalQuery: unknown;
      const stop = nextClient.getQueryCache().subscribe((event) => {
        if (
          !replaced &&
          event.type === 'updated' &&
          'action' in event &&
          event.action.type === 'success' &&
          sameQueryKey(event.query.queryKey, queryKey)
        ) {
          replaced = true;
          originalQuery = event.query;
          const current = nextClient.getQueryData<RealmPageQueryResult>(queryKey);
          if (!current) throw new Error('Missing committed page result');
          if (replacement === 'query') nextClient.removeQueries({ queryKey, exact: true });
          nextClient.setQueryData<RealmPageQueryResult>(queryKey, {
            ...current,
            page: {
              ...current.page,
              realm: { ...current.page.realm, title: `Healthy ${replacement} successor` },
            },
          });
        }
      });
      try {
        await expect(loadNamedRealmRoute(nextClient)).rejects.toThrow('obsolete visit');
        const successor = nextClient.getQueryData<RealmPageQueryResult>(queryKey);
        expect(replaced).toBe(true);
        expect(successor?.page.realm.title).toBe(`Healthy ${replacement} successor`);
        expect(reads).toBe(1);
        expect(calls.pages).toHaveLength(1);
        if (replacement === 'query')
          expect(nextClient.getQueryCache().find({ queryKey, exact: true })).not.toBe(originalQuery);
      } finally {
        stop();
      }
    }
  });

  test('an equal manual page success retires the loader and keeps the committed successor data', async () => {
    setLocale('en', { reload: false });
    const nextClient = testClient();
    client = nextClient;
    let reads = 0;
    pageReader = async (input) => {
      reads++;
      return pageFor(input.address, input.credentialMode, `Predecessor ${reads}`);
    };
    const queryKey = addressedRealmQuery(address, 'en', 'anonymous').queryKey;
    let originalQuery: unknown;
    let replaced = false;
    const stop = nextClient.getQueryCache().subscribe((event) => {
      if (
        replaced ||
        event.type !== 'updated' ||
        !('action' in event) ||
        event.action.type !== 'success' ||
        !sameQueryKey(event.query.queryKey, queryKey)
      )
        return;
      replaced = true;
      originalQuery = event.query;
      const committed = nextClient.getQueryData<RealmPageQueryResult>(queryKey);
      if (!committed) throw new Error('Missing committed page result');
      nextClient.setQueryData<RealmPageQueryResult>(queryKey, committed);
    });
    try {
      await expect(loadNamedRealmRoute(nextClient)).rejects.toThrow('obsolete visit');
      const successor = nextClient.getQueryData<RealmPageQueryResult>(queryKey);
      const successorQuery = nextClient.getQueryCache().find({ queryKey, exact: true });
      expect(replaced).toBe(true);
      expect(successor?.page.realm.title).toBe('Predecessor 1');
      expect(successorQuery).toBe(originalQuery);
      expect(successorQuery?.state.dataUpdateCount).toBe(2);
      expect(reads).toBe(1);
    } finally {
      stop();
    }
  });

  test('a same-account credential replacement rejects an in-flight private page result before QueryClient caches success', async () => {
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, viewer());
    const read = deferred<RealmPageData>();
    pageReader = async () => read.promise;
    const admission = captureRealmPageAdmission(nextClient, {
      target: pageTarget(),
      locale: 'en',
      credentialMode: 'session',
    });
    const query = nextClient.fetchQuery(addressedRealmQuery(address, 'en', 'session', admission));
    await tick();
    expect(calls.pages).toHaveLength(1);
    nextClient.setQueryData(sessionQuery.queryKey, viewer('csrf-two'));
    // Resolve the deferred server response before awaiting its obsolete query completion.
    read.resolve(pageFor(address, 'session'));
    await expect(query).rejects.toThrow('obsolete visit');
    expect(nextClient.getQueryData(addressedRealmQuery(address, 'en', 'session').queryKey)).toBeUndefined();
  });

  test('current signed-in page results render under their exact session observation and ordinary rerenders preserve them', async () => {
    const loaded = await (async () => {
      // The route holds an exact Query result across an async loader-to-render handoff.
      const nextClient = testClient();
      client = nextClient;
      nextClient.setQueryData(sessionQuery.queryKey, viewer());
      pageReader = async (input) => pageFor(input.address, input.credentialMode);
      return { client: nextClient, result: await loadSessionRealm(nextClient) };
    })();
    await mount(<PageFrame page={loaded.result.page} admission={loaded.result.admission} credentialMode="session" />, {
      queryClient: loaded.client,
    });
    expect(host.textContent).toContain(title);
    const before = calls.pages.length;
    await repaint(<PageFrame page={loaded.result.page} admission={loaded.result.admission} credentialMode="session" />);
    expect(host.textContent).toContain(title);
    expect(calls.pages).toHaveLength(before);
  });

  test('hydration with a replacement session tuple has no fallback authority for private loader rows', async () => {
    const serverClient = testClient();
    serverClient.setQueryData(sessionQuery.queryKey, viewer());
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const loaded = await loadSessionRealm(serverClient);
    const browserClient = testClient();
    browserClient.setQueryData(sessionQuery.queryKey, viewer('csrf-replaced'), {
      updatedAt: loaded.admission.sessionDataUpdatedAt,
    });
    await mount(
      <PageFrame page={loaded.page} admission={structuredClone(loaded.admission)} credentialMode="session" />,
      {
        queryClient: browserClient,
      },
    );
    expect(host.textContent).not.toContain(title);
  });

  test('serialized public admission bridges only an exact hydrated session tuple and update count', async () => {
    const serverClient = testClient();
    serverClient.setQueryData(sessionQuery.queryKey, signedOut());
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const loaded = await loadNamedRealmRoute(serverClient);
    const admission = structuredClone(loaded.admission);
    const browserClient = testClient();
    browserClient.setQueryData(sessionQuery.queryKey, signedOut(), {
      updatedAt: admission.sessionDataUpdatedAt,
    });
    await mount(<PageFrame page={loaded.page} admission={admission} />, { queryClient: browserClient });
    expect(host.textContent).toContain(title);
    await act(async () => {
      browserClient.setQueryData(sessionQuery.queryKey, signedOut());
      await tick();
    });
    expect(host.textContent).not.toContain(title);
  });

  test('same-account token/readiness changes, signed-out changes and batched away/back retire rendered private rows', async () => {
    for (const transition of ['token', 'readiness', 'sign-out', 'away-back'] as const) {
      const nextClient = testClient();
      client = nextClient;
      nextClient.setQueryData(sessionQuery.queryKey, viewer());
      pageReader = async (input) => pageFor(input.address, input.credentialMode);
      const loaded = await loadSessionRealm(nextClient);
      await mount(<PageFrame page={loaded.page} admission={loaded.admission} credentialMode="session" />, {
        queryClient: nextClient,
      });
      expect(host.textContent).toContain(title);
      await act(async () => {
        if (transition === 'token') nextClient.setQueryData(sessionQuery.queryKey, viewer('csrf-two'));
        if (transition === 'readiness') {
          nextClient.setQueryData(sessionQuery.queryKey, {
            state: 'unavailable' as const,
            subject: reader,
            csrfToken: null,
          });
          nextClient.setQueryData(sessionQuery.queryKey, viewer('csrf-one'));
        }
        if (transition === 'sign-out') nextClient.setQueryData(sessionQuery.queryKey, signedOut());
        if (transition === 'away-back') {
          nextClient.setQueryData(sessionQuery.queryKey, viewer('csrf-away'));
          nextClient.setQueryData(sessionQuery.queryKey, viewer());
        }
        await tick();
      });
      expect(host.textContent).not.toContain(title);
      await close();
    }
  });

  test('two shelf reads retire independently before and after their deferred responses settle', async () => {
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, viewer());
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const loaded = await loadSessionRealm(nextClient);
    const characterResponse = deferred<ShelfPage<PublishedSubject>>();
    const publicationResponse = deferred<ShelfPage<PublishedSubject>>();
    await mount(<PageFrame bothShelves page={loaded.page} admission={loaded.admission} credentialMode="session" />, {
      queryClient: nextClient,
      strict: true,
    });
    await settle();
    characterReader = async () => characterResponse.promise;
    publicationReader = async () => publicationResponse.promise;
    expect(host.textContent).toContain('Original character');
    expect(host.textContent).toContain('Original publication');
    await act(async () => {
      click(m.inbox_load_more());
      click(m.realm_publications_more());
    });
    expect(calls.characters).toEqual([
      { realmId, category: 'characters', credentialMode: 'session' },
      { realmId, category: 'characters', cursor: 'character-cursor-one', credentialMode: 'session' },
    ]);
    expect(calls.publications).toEqual([{ realmId, cursor: 'publication-cursor-one', credentialMode: 'session' }]);

    await act(async () => {
      client!.setQueryData(sessionQuery.queryKey, viewer('csrf-two'));
      await tick();
    });
    characterResponse.resolve({
      kind: 'page',
      items: [character(id(40), 'Obsolete character')],
      next: null,
      unavailable: 0,
    });
    publicationResponse.resolve({
      kind: 'page',
      items: [publication(id(41), 'Obsolete publication')],
      next: null,
      unavailable: 0,
    });
    await settle();
    expect(host.textContent).not.toContain('Original character');
    expect(host.textContent).not.toContain('Original publication');
    expect(host.textContent).not.toContain('Obsolete character');
    expect(host.textContent).not.toContain('Obsolete publication');
    expect(calls.characters).toHaveLength(2);
    expect(calls.publications).toHaveLength(1);
  });

  test('current explicit next and retry preserve independent cursors, bounded reads and merge behavior', async () => {
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, signedOut());
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const route = await loadNamedRealmRoute(nextClient);
    await mount(<PageFrame bothShelves page={route.page} admission={route.admission} />, { queryClient: nextClient });
    await settle();
    let characterCall = 0;
    characterReader = async () => {
      characterCall++;
      return characterCall === 1
        ? { kind: 'unavailable' }
        : { kind: 'page', items: [character(id(50), 'Restart character')], next: 'character-cursor-two', unavailable: 1 };
    };
    publicationReader = async () => ({
      kind: 'page',
      items: [publication(id(51), 'Next publication')],
      next: null,
      unavailable: 0,
    });
    await act(async () => {
      click(m.inbox_load_more());
      click(m.realm_publications_more());
    });
    await settle();
    expect(host.textContent).toContain(m.realm_shelf_unavailable());
    expect(host.textContent).toContain('Next publication');
    await act(async () => click(m.realm_shelf_retry()));
    await settle();
    expect(calls.characters).toEqual([
      { realmId, category: 'characters', credentialMode: 'anonymous' },
      { realmId, category: 'characters', cursor: 'character-cursor-one', credentialMode: 'anonymous' },
      { realmId, category: 'characters', cursor: 'character-cursor-one', credentialMode: 'anonymous' },
    ]);
    expect(host.textContent).toContain('Original character');
    expect(host.textContent).toContain('Restart character');
    expect(calls.publications).toEqual([{ realmId, cursor: 'publication-cursor-one', credentialMode: 'anonymous' }]);
  });

  test('failed fresh reads retain their window and retry the first page even after exhaustion', async () => {
    for (const next of [null, 'retained-cursor']) {
      const initial = { items: [character()], next, unavailable: 2, credentialMode: 'anonymous' as const };
      const fresh = deferred<ShelfPage<PublishedSubject>>();
      const replacement = { ...initial, items: [character(id(52), 'Fresh character')], next: null, unavailable: 1 };
      const requests: { cursor?: string; credentialMode: 'anonymous' | 'session' }[] = [];
      await mount(
        <ShelfProbe
          initial={initial}
          read={async (input) => {
            requests.push(input);
            if (requests.length === 1) throw new Error('Transient transport failure');
            return requests.length === 2 ? fresh.promise : { kind: 'denied' };
          }}
        />,
      );
      await act(() => latestShelfProbe!.load(true));
      expect(latestShelfProbe).toMatchObject({ ...initial, failure: 'unavailable' });
      await act(() => click(m.realm_shelf_retry()));
      expect(latestShelfProbe).toMatchObject({ ...initial, busy: true });
      expect(host.querySelector('button')?.disabled).toBe(true);
      await act(() => fresh.resolve({ ...replacement, kind: 'page' }));
      expect(requests).toEqual([{ credentialMode: 'anonymous' }, { credentialMode: 'anonymous' }]);
      expect(latestShelfProbe).toMatchObject({ ...replacement, failure: null });
      expect(host.querySelector('button')).toBeNull();
      await act(() => latestShelfProbe!.load(true));
      expect(latestShelfProbe).toMatchObject({ items: [], unavailable: 0, failure: 'denied' });
    }
  });

  test('saved update and continuation callbacks cannot change a new target, locale or remounted visit', async () => {
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, signedOut());
    const admission = captureRealmPageAdmission(nextClient, {
      target: pageTarget(),
      locale: 'en',
      credentialMode: 'anonymous',
    });
    const bound = await nextClient.fetchQuery(addressedRealmQuery(address, 'en', 'anonymous', admission));
    const routePage = bound.page;
    const pageAdmission = bound.admission;
    const initial = { items: [character()], next: 'old-cursor', unavailable: 0, credentialMode: 'anonymous' as const };
    const read = async (input: { cursor?: string; credentialMode: 'anonymous' | 'session' }) => {
      calls.characters.push({ realmId, ...input });
      return { kind: 'page' as const, items: [], next: null, unavailable: 0 };
    };
    await mount(
      <RealmPageLifetimeHost
        page={routePage}
        admission={pageAdmission}
        target={pageTarget()}
        locale="en"
        credentialMode="anonymous"
      >
        <ShelfProbe initial={initial} read={read} />
      </RealmPageLifetimeHost>,
      { queryClient: nextClient },
    );
    const saved = latestShelfProbe!;
    await act(async () => {
      saved.update((previous) => ({ ...previous, items: [character(id(61), 'Current update')] }));
      await tick();
    });
    expect(host.textContent).toContain('Current update');
    await repaint(
      <RealmPageLifetimeHost
        page={routePage}
        admission={pageAdmission}
        target={pageTarget('another-realm')}
        locale="en"
        credentialMode="anonymous"
      >
        <ShelfProbe initial={initial} read={read} />
      </RealmPageLifetimeHost>,
    );
    await act(async () => {
      await saved.load();
      saved.update((previous) => ({ ...previous, items: [character(id(60), 'Stale update')] }));
      await tick();
    });
    expect(calls.characters).toHaveLength(0);
    expect(host.textContent).not.toContain('Stale update');

    // The same admission cannot be rebound after a real unmount/remount; a new route read is required.
    await mount(
      <RealmPageLifetimeHost
        page={routePage}
        admission={pageAdmission}
        target={pageTarget()}
        locale="en"
        credentialMode="anonymous"
      >
        <ShelfProbe initial={initial} read={read} />
      </RealmPageLifetimeHost>,
      { queryClient: nextClient },
    );
    expect(host.textContent).not.toContain('Original character');
    expect(host.textContent).not.toContain(title);
    await act(async () => {
      await saved.load(true);
      await tick();
    });
    expect(calls.characters).toHaveLength(0);

    const localeClient = testClient();
    localeClient.setQueryData(sessionQuery.queryKey, signedOut());
    const localeAdmission = captureRealmPageAdmission(localeClient, {
      target: pageTarget(),
      locale: 'en',
      credentialMode: 'anonymous',
    });
    const localeRead = await localeClient.fetchQuery(addressedRealmQuery(address, 'en', 'anonymous', localeAdmission));
    const localePage = localeRead.page;
    const boundLocaleAdmission = localeRead.admission;
    await mount(
      <RealmPageLifetimeHost
        page={localePage}
        admission={boundLocaleAdmission}
        target={pageTarget()}
        locale="en"
        credentialMode="anonymous"
      >
        <ShelfProbe initial={initial} read={read} />
      </RealmPageLifetimeHost>,
      { queryClient: localeClient },
    );
    const localeSaved = latestShelfProbe!;
    await repaint(
      <RealmPageLifetimeHost
        page={localePage}
        admission={boundLocaleAdmission}
        target={pageTarget()}
        locale="fr"
        credentialMode="anonymous"
      >
        <ShelfProbe initial={initial} read={read} />
      </RealmPageLifetimeHost>,
    );
    expect(host.textContent).not.toContain(title);
    await act(async () => {
      await localeSaved.load();
      localeSaved.update((previous) => ({ ...previous, items: [character(id(62), 'Stale locale update')] }));
      await tick();
    });
    expect(calls.characters).toHaveLength(0);
    expect(host.textContent).not.toContain('Stale locale update');
  });

  test('StrictMode effect reconnection keeps one healthy visit able to continue both shelves', async () => {
    const nextClient = testClient();
    client = nextClient;
    nextClient.setQueryData(sessionQuery.queryKey, signedOut());
    pageReader = async (input) => pageFor(input.address, input.credentialMode);
    const loaded = await loadNamedRealmRoute(nextClient);
    await mount(<PageFrame bothShelves page={loaded.page} admission={loaded.admission} />, {
      queryClient: nextClient,
      strict: true,
    });
    await settle();
    characterReader = async () => ({
      kind: 'page',
      items: [character(id(70), 'Current character')],
      next: null,
      unavailable: 0,
    });
    publicationReader = async () => ({
      kind: 'page',
      items: [publication(id(71), 'Current publication')],
      next: null,
      unavailable: 0,
    });
    await act(async () => {
      click(m.inbox_load_more());
      click(m.realm_publications_more());
    });
    await settle();
    expect(host.textContent).toContain('Current character');
    expect(host.textContent).toContain('Current publication');
    expect(calls.characters).toHaveLength(2);
    expect(calls.publications).toHaveLength(1);
  });
});

test.each(['header', 'characters'])('the admitted Realm keeps membership focus with its current %s target', async (target) => {
  showMembershipHarness = true;
  pageReader = async (input) => pageFor(input.address, input.credentialMode);
  characterReader = async () => ({ kind: 'page', items: [character()], next: null, unavailable: 0 });
  const nextClient = testClient();
  nextClient.setQueryData(sessionQuery.queryKey, viewer());
  await mountFileRoute(
    fileRouteTree(namedRealmRoute, '/realms/by-address/$address'),
    target === 'characters'
      ? `/realms/by-address/${address}?node=characters&cursor=original%2Fwindow#realm-character-${characterId}`
      : `/realms/by-address/${address}?view=publications`,
    nextClient,
    'session',
  );
  await settle();
  expect(calls.characters).toEqual(
    target === 'characters'
      ? [{ realmId, category: 'characters', cursor: 'original/window', credentialMode: 'session' }]
      : [],
  );
  const action = membershipButton;
  if (!action) throw new Error('The admitted membership control was not mounted');
  action.focus();
  await act(async () => action.click());
  if (target === 'characters') {
    expect(membershipResult).toBe(true);
    expect(window.document.activeElement?.id).toBe(`realm-character-${characterId}`);
  } else {
    expect(host.querySelector('#realm-published-heading')).not.toBeNull();
    expect(membershipResult).toBe(false);
    expect(window.document.activeElement).toBe(action);
  }

  const other = window.document.createElement('button');
  host.append(other);
  membershipFocusEligible = false;
  other.focus();
  await act(async () => action.click());
  expect(membershipResult).toBe(false);
  expect(window.document.activeElement).toBe(other);

  membershipFocusEligible = true;
  membershipCurrent = false;
  action.focus();
  await act(async () => action.click());
  expect(membershipResult).toBe(false);
  expect(window.document.activeElement).toBe(action);
});

test('the mounted Realm return reads only its selected native window and keeps publication continuation independent', async () => {
  setLocale('en', { reload: false });
  const nextClient = testClient();
  nextClient.setQueryData(sessionQuery.queryKey, signedOut());
  const selectedId = id(71);
  realmReader = async () => ({ kind: 'page', page: pageFor(null) });
  characterReader = async () => ({
    kind: 'page',
    items: [character(selectedId, 'Selected character window')],
    next: 'next-character',
    unavailable: 0,
  });
  publicationReader = async () => ({
    kind: 'page',
    items: [publication(id(72), 'Independent publication window')],
    next: null,
    unavailable: 0,
  });
  await mountFileRoute(
    fileRouteTree(realmRoute, '/realms/$id'),
    `/realms/${realmId}?node=characters&cursor=original%2Fwindow#realm-character-${selectedId}`,
    nextClient,
  );
  await settle();
  expect(calls.characters).toEqual([
    { realmId, category: 'characters', cursor: 'original/window', credentialMode: 'anonymous' },
  ]);
  expect(calls.publications).toEqual([]);
  expect(host.textContent).toContain('Selected character window');
  expect(host.textContent).not.toContain('Original character');
  expect(window.document.activeElement?.id).toBe(`realm-character-${selectedId}`);
  const link = host.querySelector<HTMLAnchorElement>(`#realm-character-${selectedId} a`)!;
  expect(new URL(link.href).searchParams.get('via')).toBe(
    `/en/realms/${realmId}?node=characters&cursor=original%2Fwindow#realm-character-${selectedId}`,
  );
  expect(new URL(link.href).pathname.endsWith('/discussion')).toBe(true);
  expect(host.querySelector('#realm-published-heading')).toBeNull();
  await act(async () => {
    await router!.navigate({ href: `/realms/${realmId}?view=publications` });
  });
  await settle();
  expect(link.isConnected).toBe(false);
  expect(host.querySelector('#realm-characters-heading')).toBeNull();
  expect(host.textContent).toContain('Original publication');
  await act(async () => click(m.realm_publications_more()));
  await settle();
  expect(calls.publications).toEqual([{ realmId, cursor: 'publication-cursor-one', credentialMode: 'anonymous' }]);
  expect(calls.characters).toHaveLength(1);
  expect(host.textContent).not.toContain('Selected character window');
  expect(host.textContent).toContain('Independent publication window');
  expect(
    new URL(host.querySelector<HTMLAnchorElement>(`#realm-publication-${id(72)} a`)!.href).searchParams.get('via'),
  ).toBe(`/en/realms/${realmId}?node=publications&cursor=publication-cursor-one#realm-publication-${id(72)}`);
});

test('a discussion-only Realm replacement retires pending shelf returns and detaches old links', async () => {
  const original = pageFor(address);
  await mount(<RealmPage page={original} />, { session: signedOut() });
  const pending = deferred<ShelfPage<PublishedSubject>>();
  publicationReader = async () => pending.promise;
  const detached = host.querySelector<HTMLAnchorElement>(`#realm-publication-${publishedId} a`)!;
  await act(async () => click(m.realm_publications_more()));
  expect(calls.publications).toEqual([{ realmId, cursor: 'publication-cursor-one', credentialMode: 'anonymous' }]);
  const replacementId = id(74);
  const replacement = {
    ...realmHome(),
    id: replacementId,
    title: 'Discussion only',
    continuity: realmContinuity(replacementId, null),
    published: [],
    publicationNext: null,
  };
  await repaint(<RealmPage page={{ realm: replacement }} />);
  expect(host.textContent).toContain(replacement.title);
  expect(detached.isConnected).toBe(false);
  expect(host.querySelector(`a[href*="${publishedId}"]`)).toBeNull();
  await act(async () =>
    pending.resolve({ kind: 'page', items: [publication(id(73), 'Retired return')], next: null, unavailable: 0 }),
  );
  expect(host.textContent).not.toContain('Retired return');
  expect(host.querySelector('#realm-published-heading')).toBeNull();
  await repaint(<RealmPage page={pageFor(address)} />);
  expect(host.textContent).toContain('Original publication');
  expect(host.textContent).not.toContain('Retired return');
});

test('the Community visit consumes supplied reading and navigation capabilities without constructing producer adapters', async () => {
  const { RealmShelf: CapabilityShelf } = await import('../src/community/realm-page');
  type Application = import('../src/community/contract/visit').CommunityVisitApplication;
  const supplied: Array<{ shelf: string; cursor?: string }> = [];
  const handedOff: string[] = [];
  const application: Application = {
    session: signedOut(),
    locale: 'en',
    href: `/en/realms/by-address/${address}`,
    operationsIdentity: undefined,
    reading: () => ({
      requireReaderOrigin: false,
      transport: {
        publications: async ({ category, cursor }) => {
          supplied.push({ shelf: category ?? 'publications', ...(cursor ? { cursor } : {}) });
          if (category)
            return {
              kind: 'page',
              category: { key: category, id: id(7) },
              items: cursor ? [] : [character()],
              next: cursor ? 'sparse-next' : 'character-cursor-one',
              unavailable: 0,
            };
          return {
            kind: 'page',
            items: [publication(id(91), 'First supplied work'), publication(id(90), 'Second supplied work')],
            next: null,
            unavailable: 0,
          };
        },
        change: async () => ({ kind: 'denied' }),
        prepare: async () => ({ kind: 'unavailable' }),
      },
    }),
    publicationHref: (subject, realm, returnTo) => {
      handedOff.push(returnTo);
      return `/supplied/${subject.id}?realm=${realm}`;
    },
    coverSrc: () => '',
    Heading: ({ children }) => <h1>{children}</h1>,
    Follow: () => null,
    ResourceAccess: () => null,
    Departure: ({ children }) => children,
  };
  const realm = pageFor(address).realm;
  await mount(
    <>
      <RealmCharacters application={application} realm={realm} returnTo={application.href} onReadingChange={() => {}} />
      <CapabilityShelf application={application} realm={realm} returnTo={application.href} />
    </>,
    { session: signedOut() },
  );
  await settle();
  expect(supplied).toEqual([{ shelf: 'characters' }]);
  await act(async () => click(m.inbox_load_more()));
  await settle();
  expect(supplied).toEqual([{ shelf: 'characters' }, { shelf: 'characters', cursor: 'character-cursor-one' }]);
  expect(handedOff).toContain(`/en/realms/by-address/${address}?node=characters#realm-character-${characterId}`);
  expect(host.textContent).toContain('Original character');
  expect(host.querySelector('#realm-published-heading')).not.toBeNull();
  await act(async () => click(m.realm_publications_more()));
  await settle();
  expect(supplied).toEqual([
    { shelf: 'characters' },
    { shelf: 'characters', cursor: 'character-cursor-one' },
    { shelf: 'publications', cursor: 'publication-cursor-one' },
  ]);
  expect(calls.characters).toEqual([]);
  expect(calls.publications).toEqual([]);
  const works = [...host.querySelectorAll<HTMLElement>('[id^="realm-publication-"]')];
  expect(works.map((node) => node.id)).toEqual([
    `realm-publication-${publishedId}`,
    `realm-publication-${id(91)}`,
    `realm-publication-${id(90)}`,
  ]);
  expect(works[1]!.querySelector('a')?.getAttribute('href')).toBe(`/supplied/${id(91)}?realm=${realmId}`);
  expect(handedOff).toContain(
    `/en/realms/by-address/${address}?node=publications&cursor=publication-cursor-one#realm-publication-${id(91)}`,
  );
});

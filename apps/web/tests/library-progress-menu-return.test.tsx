import { afterAll, afterEach, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, type MouseEvent } from 'react';
import recording from '../src/kernel/recorded/library-progress-session.json';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/library', width: 1280, height: 900 });
const document = window.document as unknown as Document;
const globals = {
  window,
  document,
  location: window.location,
  navigator: window.navigator,
  ...Object.fromEntries(
    [
      'HTMLElement',
      'HTMLButtonElement',
      'HTMLAnchorElement',
      'HTMLFormElement',
      'HTMLInputElement',
      'Element',
      'Node',
      'NodeFilter',
      'Document',
      'DocumentFragment',
      'ShadowRoot',
      'MutationObserver',
      'ResizeObserver',
      'Event',
      'MouseEvent',
      'FocusEvent',
      'PointerEvent',
      'KeyboardEvent',
    ].map((key) => [key, Reflect.get(window, key)]),
  ),
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => import('../.storybook/react-start'));
mock.module('@tanstack/react-start/server', () => import('../.storybook/react-start'));
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useLocation,
  useRouter,
} = await import('@tanstack/react-router');
const { default: userEvent } = await import('@testing-library/user-event');
const { within, waitFor } = await import('@testing-library/dom');
const { createKernelClient } = await import('@rezics/client');
const { createStoryRecordedKernelFetch } = await import('../src/kernel/fake');
const { setLibraryProgressStoryMode } = await import('../src/kernel/fake/library-progress-story');
const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { CurrentLibraryNavigation } = await import('../src/library/library-nav');
const { LibraryApplicationContext } = await import('../src/library/application');
const { libraryApplication } = await import('../src/session/library-application');
const { loadProgressIndex, loadProgressSession } = await import('../src/library/progress-reads');
const { CurrentViewerProgressIndexPage } = await import('../src/library/progress-page');
const { ProgressSessionPage } = await import('../src/library/progress-session');
const server = await import('../src/library/progress-server');
const unexpectedIndexRead = () => {
  throw new Error('Unexpected second source of owner progress data');
};
const indexRead = spyOn(server, 'readCurrentViewerProgressIndex').mockImplementation(unexpectedIndexRead);
const plainIndexRead = spyOn(server, 'readProgressIndex').mockImplementation(unexpectedIndexRead);
const { progressIndexReturnSelectionFromLocationState, progressReturnContextFromLocationState } =
  await import('../src/library/progress-start-draft-navigation');
const { getLocale, setLocale, localizeUrl, deLocalizeUrl } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const oldLocale = getLocale();
const host = document.createElement('main');
document.body.append(host);
const session = recording.progressSession;
const indexHref = '/en/library/progress';
const exactHref = indexHref + '/' + session.id;
const discovery = '/v1/progressSessionDiscovery';

let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => {
  await cleanup?.();
  setLibraryProgressStoryMode('recorded');
  expect(indexRead).not.toHaveBeenCalled();
  expect(plainIndexRead).not.toHaveBeenCalled();
});
afterAll(async () => {
  host.remove();
  setLocale(oldLocale, { reload: false });
  mock.restore();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  await window.happyDOM.abort();
});

// A memory history needs the ordinary same-tab document links delivered to its router.
let documentNavigation: Promise<void> | undefined;
function TestDocument() {
  const router = useRouter();
  function navigate(event: MouseEvent<HTMLElement>) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
    if (!link || link.target || link.origin !== window.location.origin) return;
    event.preventDefault();
    documentNavigation = router.navigate({ href: link.pathname + link.search + link.hash });
  }
  return (
    <div onClick={navigate}>
      <Outlet />
    </div>
  );
}

async function mount(width: number, viewer: 'read-only' | 'denied' | 'signed-out') {
  documentNavigation = undefined;
  indexRead.mockClear();
  plainIndexRead.mockClear();
  window.happyDOM.setWindowSize({ width, height: 900 });
  setLocale('en', { reload: false });
  setLibraryProgressStoryMode('owner-discovery');
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const signedIn = viewer !== 'signed-out';
  const subject = signedIn ? 'owner' : null;
  cache.setQueryData(['session'], { state: signedIn ? 'signed-in' : 'signed-out', subject, csrfToken: null });
  // Anonymous feature exposure alone never grants an account-wide destination.
  cache.setQueryData(['exposure', 'anonymous'], { state: 'ready', admitted: ['reading_progress'] });
  const lifetime = viewerExposureLifetime(cache);
  const release = lifetime.subscribe(() => {});
  const observed = lifetime.getSnapshot();
  if (signedIn) {
    if (observed.state !== 'signed-in') throw new Error('Missing viewer observation');
    cache.setQueryData(viewerExposureQuery(observed.observation).queryKey, {
      subject,
      admitted: viewer === 'read-only' ? ['personal_library', 'reading_progress'] : ['personal_library'],
    });
  }
  const reads: URL[] = [];
  const recorded = createStoryRecordedKernelFetch();
  const kernel = createKernelClient('https://kernel.test', {
    fetch: (input, init) => {
      const request = new Request(input, init);
      reads.push(new URL(request.url));
      return recorded(request);
    },
  });
  const request = (href: string) =>
    new Request(new URL(href, window.location.origin), {
      headers: signedIn ? { authorization: 'Bearer fixture-owner' } : {},
    });
  const rootRoute = createRootRoute({ component: TestDocument });
  const library = createRoute({
    getParentRoute: () => rootRoute,
    path: '/library',
    component: () => (
      <CurrentLibraryNavigation
        current="tracked"
        pins={{ state: 'loaded', revision: 1, pins: [], next: null }}
        collections={[]}
        locale="en"
      />
    ),
  });
  const index = createRoute({
    getParentRoute: () => rootRoute,
    path: '/library/progress',
    shouldReload: true,
    loader: async () => ({
      page: await loadProgressIndex(kernel, request(indexHref), {}, {}),
      viewer: subject,
      locale: 'en',
      requested: { subjectId: '', cursor: null },
    }),
    component: () => (
      <CurrentViewerProgressIndexPage
        loader={index.useLoaderData()}
        requested={{}}
        returnSelection={progressIndexReturnSelectionFromLocationState(useLocation().state, 'en')}
      />
    ),
  });
  const detail = createRoute({
    getParentRoute: () => rootRoute,
    path: '/library/progress/$id',
    loader: ({ params }) => loadProgressSession(kernel, request(indexHref + '/' + params.id), {}, { id: params.id }),
    component: () => (
      <ProgressSessionPage
        page={detail.useLoaderData()}
        returnContext={progressReturnContextFromLocationState(useLocation().state, detail.useParams().id, 'en')}
      />
    ),
  });
  const history = createMemoryHistory({ initialEntries: ['/en/library'] });
  const router = createRouter({
    routeTree: rootRoute.addChildren([library, index, detail]),
    history,
    rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
  });
  const root = createRoot(host);
  cleanup = async () => {
    await act(async () => root.unmount());
    release();
    cache.clear();
  };
  await router.load();
  await act(async () =>
    root.render(
      <QueryClientProvider client={cache}>
        <LibraryApplicationContext value={libraryApplication}>
          <RouterProvider router={router} />
        </LibraryApplicationContext>
      </QueryClientProvider>,
    ),
  );
  return { router, history, reads, user: userEvent.setup({ document }) };
}

async function pressEnter(user: ReturnType<typeof userEvent.setup>) {
  await act(async () => {
    await user.keyboard('{Enter}');
    await documentNavigation;
  });
}

async function enter(user: ReturnType<typeof userEvent.setup>, target: HTMLElement) {
  target.focus();
  expect(document.activeElement).toBe(target);
  await pressEnter(user);
}
async function destinations(user: ReturnType<typeof userEvent.setup>) {
  await enter(user, within(host).getByRole('button', { name: new RegExp(m.library_nav_selector()) }));
  return within(document.body).findByRole('dialog', { name: m.library_nav_selector() });
}

test.each([390, 1280])(
  'Library keyboard journey reaches the exact record and returns through both links at %ipx',
  async (width) => {
    const { history, reads, user } = await mount(width, 'read-only');
    const menu = await destinations(user);
    expect(Boolean(menu.querySelector('[data-slot="bottom-sheet-body"]'))).toBe(width === 390);
    const entry = within(menu).getByRole('link', { name: m.library_progress_heading() });
    expect(entry.getAttribute('href')).toBe(indexHref);
    expect(reads).toEqual([]);
    const links = within(menu).getAllByRole('link');
    links[0]!.focus();
    for (let step = 0; step < links.length && document.activeElement !== entry; step++) {
      await act(async () => user.tab());
    }
    expect(document.activeElement).toBe(entry);
    await pressEnter(user);
    const row = await within(host).findByRole('link', { name: session.subject.label, exact: true });
    expect(history.location.href).toBe(indexHref);
    expect(row.getAttribute('href')).toBe(exactHref);
    expect(reads.map((url) => url.pathname)).toEqual([discovery]);
    expect(reads[0]!.searchParams.has('subjectId')).toBe(false);
    await enter(user, row);
    const back = await within(host).findByRole('link', { name: m.library_progress_return_to_progress() });
    expect(history.location.href).toBe(exactHref);
    expect(back.getAttribute('href')).toBe(indexHref);
    const prefix = '/v1/progressSessions/' + session.id;
    expect(
      reads
        .slice(1)
        .map((url) => url.pathname)
        .sort(),
    ).toEqual([prefix, prefix + '/changes', prefix + '/completedUnits'].sort());
    await enter(user, back);
    const library = await within(host).findByRole('link', { name: m.library_export_return_library() });
    expect(history.location.href).toBe(indexHref);
    expect(library.getAttribute('href')).toBe('/en/library');
    await waitFor(() => expect(document.activeElement?.getAttribute('data-progress-session-id')).toBe(session.id));
    expect(reads.filter((url) => url.pathname === discovery)).toHaveLength(2);
    await enter(user, library);
    await waitFor(() => expect(history.location.href).toBe('/en/library'));
    await destinations(user);
    expect(reads).toHaveLength(5);
  },
);

test.each(['denied', 'signed-out'] as const)(
  '%s Library omits private progress and makes no progress requests on landing',
  async (viewer) => {
    const { router, reads, user } = await mount(390, viewer);
    const menu = await destinations(user);
    expect(within(menu).queryByRole('link', { name: m.library_progress_heading() })).toBeNull();
    expect(document.querySelector('a[href="/en/library/progress"]')).toBeNull();
    expect(reads).toEqual([]);
    if (viewer === 'signed-out') {
      await act(async () => router.navigate({ href: indexHref }));
      await within(host).findByRole('heading', { name: m.library_progress_heading() });
      expect(reads).toEqual([]);
      expect(within(host).queryByRole('link', { name: session.subject.label })).toBeNull();
    }
  },
);

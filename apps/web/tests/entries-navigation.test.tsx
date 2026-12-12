import { chooseSelect, selectValue } from './support/select';
import { renderedDocument } from './support/rendered-document';
import { within } from '@testing-library/dom';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { dirname } from 'node:path';
import { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { shelfDisplay, shelfSort, validateShelfSearch } from '../src/library/shelf-params';
import type { PersonalLibraryView } from '../src/library/entries-read';
import { m } from '../src/paraglide/messages.js';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { shelfApplication } = await import('./helpers/shelf-application');
const { shelfContextExamples } = await import('../src/library/shelf-work-context/examples');
const { PersonalLibraryPage } = await import('../src/library/entries-page');
afterAll(() => mock.restore());
const initial = {
  type: 'schema:Book',
  state: 'planned',
  cursor: 'page:2',
  orderBy: 'createdAt',
  direction: 'asc',
  layout: 'grid',
  size: 'l',
  columns: 'title',
} as const;

function fixture(populated = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-in', subject: 'owner', csrfToken: 'csrf' });
  const application = shelfApplication(client, ['personal_library', 'reading_progress']);
  const entries = populated
    ? shelfContextExamples('en')
        .filter((entry) => entry.subject?.type === initial.type)
        .map((entry) => ({ ...entry, state: initial.state, stateLabel: m.library_state_planned() }))
    : [];
  let response: Partial<Extract<PersonalLibraryView, { signedIn: true }>> = {};
  const root = createRootRoute();
  const library = createRoute({
    getParentRoute: () => root,
    path: '/library',
    validateSearch: validateShelfSearch,
    loader: () => response,
    component: () => {
      const search = library.useSearch();
      return (
        <PersonalLibraryPage
          page={{
            signedIn: true,
            entries,
            next: null,
            ...search,
            sort: shelfSort(search),
            sortExplicit: true,
            ...library.useLoaderData(),
          }}
          cursor={search.cursor}
          locale="en"
          display={shelfDisplay(search)}
          acceptedNavigation={{ pins: { state: 'closed' }, collections: [], collectionsState: 'loaded' }}
          continueState={{ state: 'loaded', entries: [], next: null }}
        />
      );
    },
  });
  const subject = createRoute({ getParentRoute: () => root, path: '/subjects/item', component: () => <p>Item</p> });
  const router = createRouter({
    routeTree: root.addChildren([library, subject]),
    history: createMemoryHistory({ initialEntries: [`/library?${new URLSearchParams(initial)}`] }),
  });
  return {
    client,
    router,
    release: application.release,
    element: application.render(<RouterProvider router={router} />),
    respond: (value: typeof response) => {
      response = value;
      return router.invalidate();
    },
  };
}

function query(href: string) {
  return Object.fromEntries(new URL(href, 'https://site.test').searchParams);
}

test('empty windows and failed reads keep a first-page link with the original filters and display', async () => {
  const f = fixture();
  await f.router.load();
  try {
    const page = () => renderedDocument(renderToStaticMarkup(f.element));
    const { cursor, ...firstPage } = initial;
    const firstLink = (document: Document) =>
      [...document.querySelectorAll('a')].find((link) => link.textContent === m.library_entries_first_page())!;
    const later = page();
    expect(later.body.textContent).toContain(m.library_entries_page_empty());
    expect(later.body.textContent).not.toContain(m.library_empty_title());
    expect(query(firstLink(later).getAttribute('href')!)).toEqual(firstPage);
    const clear = [...later.querySelectorAll('a')].find((link) => link.textContent === m.library_clear_state())!;
    const { state, ...withoutState } = firstPage;
    expect(query(clear.getAttribute('href')!)).toEqual(withoutState);

    await f.respond({ readState: 'unavailable' });
    const failed = page();
    expect(failed.querySelector('[role="alert"]')).not.toBeNull();
    expect(failed.body.textContent).not.toContain(m.library_entries_page_empty());
    expect(query(firstLink(failed).getAttribute('href')!)).toEqual(firstPage);

    await f.respond({ cursorReset: true });
    const reset = page();
    expect(reset.body.textContent).toContain(m.library_sort_restarted());
    expect(reset.body.textContent).not.toContain(m.library_entries_page_empty());
    const links = [...reset.querySelectorAll('a[href]')].map((link) => query(link.getAttribute('href')!));
    expect(links.some((link) => link.cursor === cursor)).toBe(false);
    expect(links.some((link) => link.state === state)).toBe(true);
  } finally {
    f.release();
    f.client.clear();
  }
});

test('sort and display navigate complete queries; history restores the controls and expired cursors stay retired', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/library' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    ShadowRoot: window.ShadowRoot,
    Element: window.Element,
    Node: window.Node,
    NodeFilter: window.NodeFilter,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    ResizeObserver: window.ResizeObserver,
    PointerEvent: window.PointerEvent,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
    Event: window.Event,
    FocusEvent: window.FocusEvent,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    scrollTo: window.scrollTo.bind(window),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import('react-dom/client');
  const exposure = spyOn(await import('../src/kernel/viewer-exposure'), 'readViewerExposure').mockResolvedValue({
    subject: 'owner',
    admitted: ['personal_library', 'reading_progress'],
  });
  const f = fixture(true);
  await f.router.load();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const run = async (work: () => unknown) =>
    act(async () => {
      await work();
      await new Promise((done) => setTimeout(done, 0));
    });
  const sortForm = () => host.querySelector<HTMLFormElement>('[data-shelf-sort] form')!;
  const openSort = async () => {
    const details = sortForm().closest('details')!;
    if (!details.open) await run(() => details.querySelector('summary')!.click());
  };
  const order = () => within(sortForm()).getByRole('combobox', { name: m.library_sort_by() });
  const direction = () => within(sortForm()).getByRole('combobox', { name: m.library_sort_direction() });
  const chooseLayout = (name: string) => run(() => within(host).getByRole('button', { name }).click());
  const search = () => validateShelfSearch(f.router.state.location.search);
  try {
    await run(() => root.render(f.element));
    await chooseLayout(m.library_layout_list());
    expect(search()).toEqual({ ...initial, layout: 'list' });
    await openSort();
    await chooseSelect(order(), m.library_sort_finished());
    await chooseSelect(direction(), m.library_sort_newest());
    const form = sortForm();
    expect(form.method).toBe('get');
    expect(form.getAttribute('action')).toBe('/en/library');
    const nativeQuery = validateShelfSearch(Object.fromEntries(new window.FormData(form as never)));
    expect(nativeQuery).toEqual({
      type: initial.type,
      state: initial.state,
      orderBy: 'finishedAt',
      direction: 'desc',
      layout: 'list',
      size: initial.size,
      columns: initial.columns,
    });
    await run(() => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    expect(search()).toEqual(nativeQuery);
    expect(search()).not.toHaveProperty('cursor');
    await run(() => f.router.history.back());
    expect(search()).toEqual({ ...initial, layout: 'list' });
    await openSort();
    expect(selectValue(order())).toBe('createdAt');
    expect(selectValue(direction())).toBe('asc');
    await run(() => f.router.history.forward());
    await openSort();
    expect(selectValue(order())).toBe('finishedAt');
    await run(() => f.router.navigate({ to: '/subjects/item' }));
    await run(() => f.router.history.back());
    expect(search()).toEqual(nativeQuery);
    await openSort();
    expect(selectValue(order())).toBe('finishedAt');
    await run(() => f.router.history.back());
    await run(() => f.respond({ cursorReset: true }));
    await chooseLayout(m.library_layout_grid());
    expect(search()).not.toHaveProperty('cursor');
    expect(search().state).toBe('planned');
    expect(search().type).toBe(initial.type);
  } finally {
    await act(async () => root.unmount());
    exposure.mockRestore();
    f.release();
    f.client.clear();
    host.remove();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    await window.happyDOM.close();
  }
});

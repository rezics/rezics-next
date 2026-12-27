import './support/ensure-document.ts';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { renderedDocument } from './support/rendered-document';
import { within } from '@testing-library/dom';
import { afterAll, expect, mock, spyOn, test } from 'bun:test';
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
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/library' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    ShadowRoot: window.ShadowRoot,
    NodeFilter: window.NodeFilter,
    PointerEvent: window.PointerEvent,
    MouseEvent: window.MouseEvent,
    KeyboardEvent: window.KeyboardEvent,
    Event: window.Event,
    FocusEvent: window.FocusEvent,
    FormData: window.FormData,
    scrollTo: window.scrollTo.bind(window),
  });
  const { createRoot } = await import('react-dom/client');
  const exposure = spyOn(await import('../src/kernel/viewer-exposure'), 'readViewerExposure').mockResolvedValue({
    subject: 'owner',
    admitted: ['personal_library', 'reading_progress', 'library_continue.list'],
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
  const order = () => within(host).getByRole('button', { name: (name) => name.startsWith(m.library_sort_by()) });
  const orderName = (field: string, direction: string) => [m.library_sort_by(), field, direction].join(' ');
  const choose = async (name: string) => {
    await run(() => order().click());
    const choice = await within(document.body).findByRole('menuitemradio', { name });
    await run(() => choice.click());
  };
  const chooseLayout = async (name: string) => {
    await run(() => within(host).getByRole('button', { name: m.library_shelf_tools() }).click());
    const view = within(document.body).getByRole('dialog', { name: m.library_shelf_tools() });
    await run(() => within(view).getByRole('button', { name }).click());
    await run(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
  };
  const search = () => validateShelfSearch(f.router.state.location.search);
  try {
    await run(() => root.render(f.element));
    await chooseLayout(m.library_layout_list());
    expect(search()).toEqual({ ...initial, layout: 'list' });
    const native = renderedDocument(renderToStaticMarkup(f.element));
    const finished = [...native.querySelectorAll('[data-shelf-sort] a')].find(
      (link) => link.textContent === m.library_sort_finished(),
    )!;
    const nativeQuery = validateShelfSearch(query(finished.getAttribute('href')!));
    expect(nativeQuery).toEqual({
      type: initial.type,
      state: initial.state,
      orderBy: 'finishedAt',
      direction: 'desc',
      layout: 'list',
      size: initial.size,
      columns: initial.columns,
    });
    await choose(m.library_sort_finished());
    expect(search()).toEqual(nativeQuery);
    expect(search()).not.toHaveProperty('cursor');
    await run(() => f.router.history.back());
    expect(search()).toEqual({ ...initial, layout: 'list' });
    expect(order().getAttribute('aria-label')).toBe(orderName(m.library_sort_created(), m.library_sort_oldest()));
    await run(() => f.router.history.forward());
    expect(order().getAttribute('aria-label')).toBe(orderName(m.library_sort_finished(), m.library_sort_newest()));
    await run(() => f.router.navigate({ to: '/subjects/item' }));
    await run(() => f.router.history.back());
    expect(search()).toEqual(nativeQuery);
    expect(order().getAttribute('aria-label')).toBe(orderName(m.library_sort_finished(), m.library_sort_newest()));
    await choose(m.library_rich_entry_priority());
    expect(search()).toMatchObject({ orderBy: 'priority', direction: 'asc' });
    expect(order().getAttribute('aria-label')).toBe(
      orderName(m.library_rich_entry_priority(), m.library_priority_ascending()),
    );
    await choose(m.library_priority_descending());
    expect(search()).toMatchObject({ orderBy: 'priority', direction: 'desc' });
    await run(() => f.router.history.back());
    await run(() => f.router.history.back());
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
    restoreDomGlobals();
    await window.happyDOM.close();
  }
});

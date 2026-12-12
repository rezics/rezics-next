import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { renderedDocument } from './support/rendered-document';
import { getLocale, locales, overwriteGetLocale } from '../src/paraglide/runtime.js';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { PersonalLibraryPage } = await import('../src/library/entries-page');
const { DisplayControls } = await import('../src/library/entries-current');
const { LibraryApplicationBoundary } = await import('../src/session/library-application');

test('the empty filtered shelf names its state and offers a localized way back to all entries', async () => {
  const previous = getLocale;
  try {
    for (const locale of locales) {
      overwriteGetLocale(() => locale);
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const status = m.library_state_in_progress({}, { locale });
      const route = createRootRoute({
        component: () =>
          createElement(PersonalLibraryPage, {
            page: { signedIn: true, state: 'in_progress', stateLabel: status, entries: [], next: null },
            locale,
            display: { layout: 'grid', size: 'm' },
          }),
      });
      const router = createRouter({
        routeTree: route,
        history: createMemoryHistory({ initialEntries: [`/${locale}/library?state=in_progress`] }),
      });
      await router.load();
      const markup = renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: queryClient },
          createElement(LibraryApplicationBoundary, null, createElement(RouterProvider, { router })),
        ),
      );
      const document = renderedDocument(markup);
      expect(document.querySelector('h1')?.textContent).toBe(m.library_heading({}, { locale }));
      expect(document.body.textContent).toContain(m.library_filter_empty_title({ status }, { locale }));
      const clear = [...document.querySelectorAll('a')].find(
        (link) => link.textContent === m.library_clear_state({}, { locale }),
      );
      expect(clear?.getAttribute('href')).toBe(`/${locale}/library`);
      queryClient.clear();
    }
  } finally {
    overwriteGetLocale(previous);
  }
});

test('layout and size links keep the shelf window and identify selected choices without scripts', async () => {
  const route = createRootRoute({
    component: () =>
      createElement(DisplayControls, {
        locale: 'en',
        state: 'planned',
        cursor: 'opaque+/==',
        display: { layout: 'grid', size: 'm' },
      }),
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/en/library'] }) });
  await router.load();
  const document = renderedDocument(renderToStaticMarkup(createElement(RouterProvider, { router })));
  for (const [label, field, value, selected] of [
    [m.library_layout_grid(), 'layout', 'grid', true],
    [m.library_layout_list(), 'layout', 'list', false],
    [m.library_layout_table(), 'layout', 'table', false],
    [m.library_size_small(), 'size', 's', false],
    [m.library_size_medium(), 'size', 'm', true],
    [m.library_size_large(), 'size', 'l', false],
  ] as const) {
    const link = [...document.querySelectorAll('a')].find((link) => link.textContent === label)!;
    expect(link.getAttribute('aria-current')).toBe(selected ? 'page' : null);
    const url = new URL(link.getAttribute('href')!, 'https://site.test');
    expect(url.pathname).toBe('/en/library');
    expect(Object.fromEntries(url.searchParams)).toEqual({ state: 'planned', cursor: 'opaque+/==', [field]: value });
  }
});

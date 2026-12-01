import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { PersonalLibraryPage } = await import('../src/library/entries-page');
const { DisplayControls } = await import('../src/library/entries-current');
const { LibraryApplicationBoundary } = await import('../src/session/library-application');

const labels = [
  ['en', 'Labels'],
  ['zh-Hant', '標籤'],
  ['zh-Hans', '标签'],
  ['ja', 'ラベル'],
  ['ko', '라벨'],
  ['de', 'Schlagwörter'],
  ['fr', 'Étiquettes'],
  ['es', 'Etiquetas'],
] as const;

test('the Personal Library navigation renders with its real localized labels message in every supported locale', async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const route = createRootRoute({
    component: () =>
      createElement(PersonalLibraryPage, {
        page: { signedIn: true, state: 'in_progress', entries: [], next: null },
        locale: 'en',
        display: { layout: 'grid', size: 'm' },
      }),
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/en/library'] }) });
  await router.load();
  const markup = renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(LibraryApplicationBoundary, null, createElement(RouterProvider, { router })),
    ),
  );

  expect(markup).toContain('<h1');
  expect(markup).toContain('Library');
  for (const [locale, expected] of labels) {
    expect(m.library_nav_labels({}, { locale })).toBe(expected);
  }
});

test('the server-rendered Library layout and size links have phone-sized touch targets', async () => {
  const route = createRootRoute({
    component: () => createElement(DisplayControls, { locale: 'en', display: { layout: 'grid', size: 'm' } }),
  });
  const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/en/library'] }) });
  await router.load();
  const markup = renderToStaticMarkup(createElement(RouterProvider, { router }));
  const attributes = new Map(
    Array.from(markup.matchAll(/<a\b([^>]*)>([^<]+)<\/a>/g), ([, attrs, label]) => [label, attrs]),
  );
  for (const label of [
    m.library_layout_grid(),
    m.library_layout_list(),
    m.library_layout_table(),
    m.library_size_small(),
    m.library_size_medium(),
    m.library_size_large(),
  ]) {
    expect(attributes.get(label)).toContain('min-h-11 min-w-11');
  }
  expect(attributes.get(m.library_layout_table())).toContain('max-sm:hidden');
});

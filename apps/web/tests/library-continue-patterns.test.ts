import { afterAll, expect, mock, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createElement } from 'react';
import * as start from '../.storybook/react-start';
import { m } from '../src/paraglide/messages.js';

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://site.test/en/library/continue', width: 1280, height: 900 });
const globals = {
  window,
  document: window.document,
  navigator: window.navigator,
  HTMLElement: window.HTMLElement,
  HTMLButtonElement: window.HTMLButtonElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLAnchorElement: window.HTMLAnchorElement,
  Document: window.Document,
  Element: window.Element,
  Event: window.Event,
  MouseEvent: window.MouseEvent,
  PointerEvent: window.PointerEvent,
  KeyboardEvent: window.KeyboardEvent,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  scrollTo: window.scrollTo.bind(window),
  Node: window.Node,
  DocumentFragment: window.DocumentFragment,
  MutationObserver: window.MutationObserver,
  ResizeObserver: window.ResizeObserver,
  getComputedStyle: window.getComputedStyle.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
afterAll(async () => {
  mock.restore();
  await window.happyDOM.close();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);

const { sessionQuery } = await import('../src/session/query');
const { browserObservation } = await import('../src/session/observation');
const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
const { within } = await import('@testing-library/dom');
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { RecentSearchBinding } = await import('../src/session/recent-search-binding');
const { performanceAmbientTree } = await import('./performance-ambient');
const { AppShell } = await import('../src/shell/shell');
const { ContinueExample, continueExamples } = await import('../src/stories/library-continue/example');
const { setLocale } = await import('../src/paraglide/runtime.js');
setLocale('en', { reload: false });

async function mount(navigation = false, state: Parameters<typeof ContinueExample>[0]['state']) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  cache.setQueryData(sessionQuery.queryKey, {
    state: 'signed-in',
    subject: 'mira',
    csrfToken: 'story-csrf-token-1234567890',
  });
  const observation = browserObservation(cache);
  const release = observation.subscribe(() => {});
  const viewer = observation.getSnapshot();
  if (viewer.state !== 'signed-in') throw new Error('Missing Continue viewer');
  cache.setQueryData(viewerExposureQuery(viewer.observation).queryKey, {
    subject: viewer.observation.subject,
    admitted: ['personal_library', 'reading_progress'],
  });
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => createElement(AppShell, null, createElement(ContinueExample, { state, navigation })),
    }),
    history: createMemoryHistory({ initialEntries: ['/en/library/continue'] }),
  });
  await router.load();
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client: cache },
        performanceAmbientTree(createElement(RecentSearchBinding, null, createElement(RouterProvider, { router }))),
      ),
    );
  });
  return {
    host,
    cache,
    async close() {
      await act(async () => root.unmount());
      host.remove();
      release();
      cache.clear();
    },
  };
}

test('supplied Continue retry stays inside the shared shell main and does not empty the region', async () => {
  const frame = await mount(false, { state: 'unavailable', status: 503 });
  try {
    const mains = frame.host.querySelectorAll('main');
    expect(mains).toHaveLength(1);
    const main = mains[0]!;
    expect(main.id).toBe('main-content');
    expect(main.textContent).toContain(m.library_continue_unavailable());
    const retry = within(main).getByRole('button', { name: m.library_follow_retry() });
    await act(async () => retry.click());
    const title = m.home_continue_label({ title: continueExamples[0]!.label });
    expect(within(main).getByRole('link', { name: title }).getAttribute('href')).toBe(
      `/en/library/progress/${encodeURIComponent(continueExamples[0]!.progress!.sessionId)}`,
    );
    expect(main.textContent).not.toContain(m.library_continue_empty());
  } finally {
    await frame.close();
  }
});

test('Library navigation appears once in the desktop rail and the shell does not add a page heading', async () => {
  const frame = await mount(true, { state: 'unavailable', reason: 'missing-binding' });
  try {
    const main = frame.host.querySelector('main')!;
    expect(frame.host.querySelectorAll('[data-library-navigation]')).toHaveLength(1);
    expect(main.querySelector('[data-library-navigation]')).toBeNull();
    expect(
      frame.host.querySelector('[data-shell-context-navigation] a[aria-current="page"]')?.getAttribute('href'),
    ).toBe('/en/library/continue');
    expect([...main.querySelectorAll('h1')].some((node) => node.textContent === m.library_continue())).toBe(false);
    expect(main.textContent).toContain(m.library_continue_unavailable());
  } finally {
    await frame.close();
  }
});

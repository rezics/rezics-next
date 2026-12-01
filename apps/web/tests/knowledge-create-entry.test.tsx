import { afterAll, expect, mock, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import { installPostReadingDom } from './post-reading-dom';
import type { KnowledgeNavigationResult } from '../src/knowledge/navigation-read';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const dom = installPostReadingDom();
const { createRoot } = await import('react-dom/client');
const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
const { createRootRoute, createRoute, createRouter, createMemoryHistory, RouterProvider, Outlet } =
  await import('@tanstack/react-router');
const privateServer = await import('../src/knowledge/private-server');
mock.module('../src/knowledge/private-server', () => ({
  ...privateServer,
  readKnowledgeNavigationVisit: async (): Promise<KnowledgeNavigationResult> => ({
    state: 'ready',
    page: { kind: 'owned', notebooks: [], next: null },
  }),
}));
const { KnowledgeNavigationRoute } = await import('../src/knowledge/navigation-route');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { sessionQuery } = await import('../src/session/query');
const { viewerExposureLifetime, viewerExposureQuery } = await import('../src/kernel/viewer-exposure');

const scrollTo = Object.getOwnPropertyDescriptor(globalThis, 'scrollTo');
Object.defineProperty(globalThis, 'scrollTo', { configurable: true, value: dom.window.scrollTo });
afterAll(async () => {
  if (scrollTo) Object.defineProperty(globalThis, 'scrollTo', scrollTo);
  else Reflect.deleteProperty(globalThis, 'scrollTo');
  await dom.restore();
  mock.restore();
});

test.each([true, false])('empty Knowledge home presents the new-document entry with admission %s', async (admitted) => {
  setLocale('en', { reload: false });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const viewer = '0192f3a0-6c1e-7b2a-9d4e-000000000090';
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: viewer, csrfToken: 'knowledge-csrf' });
  const lifetime = viewerExposureLifetime(client);
  const stop = lifetime.subscribe(() => {});
  const observation = lifetime.getSnapshot();
  if (observation.state !== 'signed-in') throw new Error('Expected a signed-in viewer observation');
  const exposure = viewerExposureQuery(observation.observation).queryKey;
  client.setQueryData(exposure, {
    state: 'ready',
    subject: viewer,
    admitted: [
      'knowledge_notebook.owned_list',
      ...(admitted
        ? ['knowledge_notebook.create', 'knowledge_document.create', 'knowledge_document.private_read']
        : []),
    ],
  });

  const parent = createRootRoute({ component: Outlet });
  const home = createRoute({ getParentRoute: () => parent, path: '/knowledge', component: KnowledgeNavigationRoute });
  const newDocument = createRoute({ getParentRoute: () => parent, path: '/knowledge/new' });
  const router = createRouter({
    routeTree: parent.addChildren([home, newDocument]),
    history: createMemoryHistory({ initialEntries: ['/knowledge'] }),
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      ),
    );
    expect(host.textContent).toContain('You have no owned notebooks yet.');
    const link = host.querySelector<HTMLAnchorElement>('a[href="/knowledge/new"]');
    if (admitted) {
      expect(link?.textContent).toBe('Create a private document');
      await act(async () => {
        link!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }));
      });
      expect(router.state.location.pathname).toBe('/knowledge/new');
      expect(router.state.location.search).toEqual({});
    } else {
      expect(link).toBeNull();
    }
  } finally {
    await act(async () => root.unmount());
    stop();
    client.clear();
    host.remove();
  }
});

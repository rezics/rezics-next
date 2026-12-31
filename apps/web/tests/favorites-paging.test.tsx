import './support/ensure-document.ts';
import { expect, mock, test } from 'bun:test';
import { Window } from 'happy-dom';
import { act } from 'react';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { favoriteAddress } from '../src/favorites/address';
import { type FavoriteListRead } from '../src/favorites/contract';

test('a local miss waits for Next and Back rechecks just the addressed save with its private filter', async () => {
  const window = new Window({ url: 'https://site.test/favorites' });
  const restore = installLayoutGlobals(window, {
    scrollTo: window.scrollTo.bind(window),
    ShadowRoot: window.ShadowRoot,
    NodeFilter: window.NodeFilter,
    HTMLInputElement: window.HTMLInputElement,
    HTMLButtonElement: window.HTMLButtonElement,
  });
  const reader = { id: 1, subject: 'owner', csrfToken: 'csrf', current: () => true, snapshot: {} };
  const reads: FavoriteListRead[] = [];
  let delay: Promise<void> | undefined;
  let withdrawn = false;
  mock.module('../src/kernel/exposure', () => ({ useOperationAdmission: () => 'denied' }));
  mock.module('../src/favorites/reader', () => ({ useFavoritesReader: () => ({ reader }) }));
  mock.module('../src/favorites/current', () => ({
    favoritesKey: ['favorites'],
    useFavoriteAdmission: (op: string) => (op === 'list' ? 'available' : 'denied'),
    lastSavedFavorite: () => undefined,
    useFavoriteCommand: () => ({ busy: false, batch: null, failed: false }),
    readCurrentFavorites: async (_: unknown, input: FavoriteListRead) => {
      reads.push(input);
      await delay;
      const last = input.cursor === 'later';
      const stamp = '2026-12-02T00:00:00Z';
      return {
        kind: 'list',
        page: {
          nextCursor: last ? null : 'later',
          entries: [
            {
              id: last ? 'b' : 'a',
              addedAt: stamp,
              updatedAt: stamp,
              audience: 'private',
              note: last ? 'translation' : 'earlier',
              target: withdrawn ? null : { family: 'thread', id: last ? 'b' : 'a', title: last ? 'Second' : 'First' },
            },
          ],
        },
      };
    },
  }));
  const { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, Outlet } =
    await import('@tanstack/react-router');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { createRoot } = await import('react-dom/client');
  const { FavoritesPage } = await import('../src/favorites/page');
  const { m } = await import('../src/paraglide/messages.js');
  const queryClient = new QueryClient();
  const app = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <Outlet />
      </QueryClientProvider>
    ),
  });
  const list = createRoute({
    getParentRoute: () => app,
    path: '/favorites',
    validateSearch: favoriteAddress,
    component: function Page() {
      const address = list.useSearch();
      // Admission can remount the list on a private route replacement.
      return <FavoritesPage key={address.cursor} address={address} />;
    },
  });
  const source = createRoute({ getParentRoute: () => app, path: '/$', component: () => <p>Source</p> });
  const history = createMemoryHistory({ initialEntries: ['/favorites'] });
  const router = createRouter({ routeTree: app.addChildren([list, source]), history });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const filter = () => host.querySelector<HTMLInputElement>('input[type="search"]')!;
  const button = (name: string) =>
    Array.from(host.querySelectorAll('button')).find((button) => button.getAttribute('aria-label') === name)!;
  async function settle(until: () => boolean) {
    for (let i = 0; i < 30 && !until(); i++)
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
    expect(until()).toBe(true);
  }
  try {
    await router.load();
    await act(async () => root.render(<RouterProvider router={router} />));
    await settle(() => button(m.library_window_number({ page: 2 }))?.disabled === false);
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(filter(), 'translation');
      filter().dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    expect(host.querySelector('li[data-favorite-id]')).toBeNull();
    expect(reads).toHaveLength(1);
    button(m.library_window_number({ page: 2 })).focus();
    await act(async () => button(m.library_window_number({ page: 2 })).click());
    await settle(() => !!host.querySelector('[data-favorite-id="b"]'));
    expect(button(m.library_window_number({ page: 1 })).closest('nav')?.querySelector('[aria-current=page]')?.getAttribute('aria-label')).toBe(
      m.library_window_number({ page: 2 }),
    );
    expect(document.activeElement).toBe(host.querySelector('[data-favorite-id="b"]'));
    expect(filter().value).toBe('translation');
    expect(history.location.href).toContain('cursor=later');
    expect(JSON.stringify(history.location)).not.toContain('translation');
    const [key, page] = queryClient.getQueriesData({ queryKey: ['favorites'], type: 'active' })[0]!;
    await act(async () => host.querySelector<HTMLAnchorElement>('a[data-saved-source]')!.click());
    await settle(() => host.textContent === 'Source');
    // Reproduce a fast Back before eviction without depending on the zero-delay GC timer.
    queryClient.removeQueries({ queryKey: key, exact: true });
    queryClient.setQueryData(key, page);
    const returning = Promise.withResolvers<void>();
    delay = returning.promise;
    await act(async () => history.back());
    await settle(() => reads.length === 3 && button(m.library_window_number({ page: 1 }))?.disabled === true);
    expect(host.querySelector('a[data-saved-source]')).toBeNull();
    expect(host.textContent).not.toContain('Second');
    returning.resolve();
    await settle(() => button(m.library_window_number({ page: 1 }))?.disabled === false);
    expect(document.activeElement).toBe(host.querySelector('a[data-saved-source]'));
    expect(filter().value).toBe('translation');
    expect(reads.map(({ cursor }) => cursor)).toEqual([undefined, 'later', 'later']);
    expect(JSON.stringify(reads)).not.toContain('translation');
    button(m.library_window_number({ page: 1 })).focus();
    await act(async () => button(m.library_window_number({ page: 1 })).click());
    await settle(() => button(m.library_window_number({ page: 2 }))?.disabled === false);
    expect(reads.at(-1)?.cursor).toBeUndefined();
    expect(filter().value).toBe('translation');
    expect(document.activeElement?.textContent).toBe(m.favorites_filter_none({ total: 1 }));
    const pending = Promise.withResolvers<void>();
    delay = pending.promise;
    button(m.library_window_number({ page: 2 })).focus();
    await act(async () => button(m.library_window_number({ page: 2 })).click());
    await settle(() => reads.length === 5);
    const manage = host.querySelector<HTMLAnchorElement>('a')!;
    manage.focus();
    pending.resolve();
    await settle(() => button(m.library_window_number({ page: 1 }))?.disabled === false);
    expect(document.activeElement).toBe(manage);
    // An in-place refresh keeps its link, but a paused read must still block same-tab navigation.
    window.dispatchEvent(new window.Event('offline'));
    try {
      await act(async () => queryClient.invalidateQueries({ queryKey: key }));
      await settle(() => button(m.library_window_number({ page: 1 }))?.disabled === true);
      expect(reads).toHaveLength(5);
      await act(async () => host.querySelector<HTMLAnchorElement>('a[data-saved-source]')!.click());
      expect(history.location.href).toContain('cursor=later');
      withdrawn = true;
    } finally {
      await act(async () => {
        window.dispatchEvent(new window.Event('online'));
      });
    }
    await settle(() => button(m.library_window_number({ page: 1 }))?.disabled === false);
    expect(reads).toHaveLength(6);
    expect(reads.at(-1)?.cursor).toBe('later');
    expect(host.querySelector('a[data-saved-source]')).toBeNull();
    expect(host.textContent).not.toContain('Second');
    expect(host.querySelector('[data-favorite-id="b"]')?.textContent).toContain('translation');
    expect(filter().value).toBe('translation');
    expect(document.activeElement).toBe(manage);
  } finally {
    await act(async () => root.unmount());
    queryClient.clear();
    host.remove();
    restore();
  }
});

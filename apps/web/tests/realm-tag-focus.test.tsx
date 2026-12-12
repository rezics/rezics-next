import { expect, test } from 'bun:test';
import { dirname } from 'node:path';
import { act, createContext, useContext } from 'react';

test('a tag activation follows only its own reader and history entry through a Realm remount', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const browser = new Window({ url: 'https://web.test/?view=tags' });
  const globals = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    location: browser.location,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    scrollTo: browser.scrollTo.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  try {
    const { createRoot } = await import('react-dom/client');
    const { createMemoryHistory, createRootRoute, createRouter, RouterProvider, useLocation } =
      await import('@tanstack/react-router');
    const { useDiscoveryNavigation } = await import('../src/community/realm-community/discovery-navigation');
    const href = '/?view=tags&tag=notes';
    const State = createContext({ owner: 'reader', ready: false, denied: false });
    function Panel({ results }: { results: boolean }) {
      const { owner, ready, denied } = useContext(State);
      const navigation = useDiscoveryNavigation(owner, () => true, !results || ready, 'tags');
      if (denied) return <p>Access changed</p>;
      if (results && !ready) return <p>Loading</p>;
      return (
        <div ref={navigation.root} onClick={navigation.visit}>
          {results ? (
            <h2 tabIndex={-1} data-discovery-heading="results">
              Notes
            </h2>
          ) : (
            <a data-history-return-key="notes" data-discovery-focus="results" href={href}>
              Notes
            </a>
          )}
        </div>
      );
    }
    function Realm() {
      const location = useLocation();
      return <Panel key={location.state.__TSR_key} results={location.publicHref === href} />;
    }
    for (const scenario of ['activate', 'refresh', 'new-entry', 'move', 'replace', 'redirect', 'deny']) {
      const host = document.createElement('div');
      const other = document.createElement('button');
      document.body.append(host, other);
      const root = createRoot(host);
      const router = createRouter({
        routeTree: createRootRoute({ component: Realm }),
        history: createMemoryHistory({ initialEntries: ['/?view=tags'] }),
        isServer: false,
      });
      try {
        await router.load();
        await act(async () =>
          root.render(
            <State.Provider value={{ owner: 'reader', ready: false, denied: false }}>
              <RouterProvider router={router} />
            </State.Provider>,
          ),
        );
        const opener = host.querySelector('a')!;
        opener.focus();
        await act(async () => opener.click());
        expect(router.state.location.publicHref).toBe(href);
        expect(opener.isConnected).toBe(false);
        const entry = router.state.location.state.__TSR_key;
        if (scenario === 'refresh') {
          // The Realm refreshes its supporting page while the new tag read is pending.
          await act(async () => {
            await router.invalidate();
          });
          expect(router.state.location.state.__TSR_key).toBe(entry);
        }
        if (scenario === 'new-entry') {
          await act(async () => {
            router.history.push(href);
          });
          expect(router.state.location.publicHref).toBe(href);
          expect(router.state.location.state.__TSR_key).not.toBe(entry);
        }
        if (scenario === 'move') other.focus();
        if (scenario === 'redirect') {
          await act(async () => {
            await router.navigate({ href: '/?view=tags' });
          });
          await act(async () => {
            await router.navigate({ href });
          });
        }
        if (scenario === 'deny') {
          await act(async () =>
            root.render(
              <State.Provider value={{ owner: 'reader', ready: true, denied: true }}>
                <RouterProvider router={router} />
              </State.Provider>,
            ),
          );
          expect(host.textContent).toBe('Access changed');
        }
        const owner = scenario === 'replace' ? 'successor' : 'reader';
        await act(async () =>
          root.render(
            <State.Provider value={{ owner, ready: true, denied: false }}>
              <RouterProvider router={router} />
            </State.Provider>,
          ),
        );
        const heading = host.querySelector('h2');
        expect(heading).not.toBeNull();
        expect(document.activeElement).toBe(
          scenario === 'activate' || scenario === 'refresh' ? heading : scenario === 'move' ? other : document.body,
        );
      } finally {
        await act(async () => root.unmount());
        router.history.destroy();
        other.remove();
        host.remove();
      }
    }
  } finally {
    await browser.happyDOM.close();
    for (const [key, descriptor] of previous)
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
  }
});

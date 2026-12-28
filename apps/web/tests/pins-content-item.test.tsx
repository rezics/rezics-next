import './support/ensure-document.ts';
import { installLayoutGlobals } from './support/dom-globals.ts';

import { afterAll, expect, mock, spyOn, test } from 'bun:test';
import { act } from 'react';
import * as start from '../.storybook/react-start';
import type { LibraryPinsRead } from '../src/library/workspace/pins-read';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
afterAll(() => mock.restore());

test('Pinned Collection items distinguish a namesake while preserving unavailable targets and independent controls', async () => {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.test/zh-Hant/library/collections', width: 1280 });
  window.document.documentElement.lang = 'zh-Hant';
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    Event: window.Event,
    KeyboardEvent: window.KeyboardEvent,
    FocusEvent: window.FocusEvent,
    MouseEvent: window.MouseEvent,
    PointerEvent: window.PointerEvent,
    CSS: window.CSS,
  });

  const { createRoot } = await import('react-dom/client');
  const { QueryClient } = await import('@tanstack/react-query');
  const { createMemoryHistory, createRootRoute, createRouter, RouterContextProvider } =
    await import('@tanstack/react-router');
  const { LibraryQueryProvider } = await import('./helpers/library-query');
  const { sessionQuery } = await import('../src/session/query');
  const { MineCollectionsPageView } = await import('../src/library/collections/directory/mine-collections-page');
  const actions = await import('../src/library/workspace/pins-actions');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale, overwriteGetLocale } = await import('../src/paraglide/runtime.js');
  const previousLocale = getLocale;
  overwriteGetLocale(() => 'zh-Hant');
  const collectionId = 'reading /?#%';
  const unavailableId = '01a17a3b-70ea-712a-9ff7-81fc6a9381b5';
  const otherId = '01a17a3b-70ea-712a-9ff7-82fc6a9381b5';
  const pins: LibraryPinsRead = {
    origin: { sessionSubject: 'owner', credentialAgrees: true, requestedLimit: 100 },
    state: 'loaded',
    canRemove: true,
    revision: 7,
    next: null,
    pins: [
      { collectionId, target: { id: collectionId, title: 'Pinned stories' } },
      {
        collectionId: 'state-collection',
        target: { id: 'state-collection', builtinKind: 'state', builtinLabels: { 'zh-Hant': '想讀' } },
      },
      { collectionId: unavailableId, target: null },
      { collectionId: otherId, target: null },
    ],
  };
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'owner', csrfToken: 'current-csrf' });
  const { viewerExposureQuery } = await import('../src/kernel/viewer-exposure');
  const { browserObservation } = await import('../src/reader/lifetime/index');
  const lifetime = browserObservation(client);
  const stop = lifetime.subscribe(() => {});
  const current = lifetime.getSnapshot();
  if (current.state !== 'signed-in') throw new Error('Expected owner');
  client.setQueryData(viewerExposureQuery(current.observation).queryKey, {
    subject: 'owner',
    admitted: ['personal_library', 'collections'],
  });
  const router = createRouter({
    routeTree: createRootRoute(),
    history: createMemoryHistory({ initialEntries: ['/library/collections'] }),
  });
  const invalidate = spyOn(router, 'invalidate').mockResolvedValue(undefined);
  const unpin = spyOn(actions, 'unpinCollection').mockResolvedValue({ ok: true, revision: 8 });
  const { default: userEvent } = await import('@testing-library/user-event');
  const user = userEvent.setup({ document: window.document });
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host as unknown as HTMLElement);
  const destinations: string[] = [];
  host.addEventListener('click', (event) => {
    const anchor = (event.target as HTMLElement).closest('a');
    if (anchor) {
      destinations.push(anchor.getAttribute('href')!);
      event.preventDefault();
    }
  });

  try {
    await router.load();
    await act(async () => {
      root.render(
        <LibraryQueryProvider client={client}>
          <RouterContextProvider router={router}>
            <MineCollectionsPageView
              page={{
                signedIn: true,
                collections: [
                  { id: collectionId, title: 'Pinned stories', curator: null },
                  { id: unavailableId, title: '想讀', curator: null, visibility: 'public' },
                ],
                next: null,
              }}
              pins={pins}
              viewerId="owner"
              pinsOrigin={{ lifetime: {}, isCurrent: () => true }}
            />
          </RouterContextProvider>
        </LibraryQueryProvider>,
      );
    });
    const manager = host.querySelector('[data-library-pin-manager]')!;
    await act(async () => user.click(manager.querySelector('summary')!));
    const rows = [...manager.querySelectorAll('ul > li')];
    expect(rows.map((row) => row.querySelector('h3')?.textContent)).toEqual([
      'Pinned stories',
      '想讀',
      m.library_pin_unavailable(),
      m.library_pin_unavailable(),
    ]);
    const heading = rows[0]!.querySelector('h3')!;
    expect(heading.closest('[hidden], [aria-hidden="true"], .sr-only')).toBeNull();
    const primary = rows[0]!.querySelector('a')!;
    expect(primary.getAttribute('aria-labelledby')).toBe(heading.id);
    expect([...rows[0]!.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
      '/zh-Hant/collections/reading%20%2F%3F%23%25',
    ]);
    // The localized state title ties with the public directory row. Only the latter disclosed its audience.
    const label = '想讀 · state-collection';
    expect(rows[1]!.querySelector('a')?.getAttribute('aria-label')).toBe(label);
    expect(rows[1]!.querySelector('button')?.getAttribute('aria-label')).toBe(m.library_pin_actions() + ' · ' + label);
    // Neither the common ending nor the directory's separate title identifies the pin.
    for (const [index, digit] of ['1', '2'].entries()) {
      const row = rows[index + 2]!;
      const detail = '01a1…' + digit + '…9381b5';
      expect(row.querySelector('a')).toBeNull();
      expect(row.textContent).toContain(detail);
      expect(row.textContent).not.toContain('想讀');
      expect(row.querySelector('button')?.getAttribute('aria-label')).toBe(
        [m.library_pin_actions(), m.library_pin_unavailable(), detail].join(' · '),
      );
    }

    const trigger = rows[0]!.querySelector('button')!;
    expect(trigger.closest('[data-slot="list-row-control"]')).not.toBeNull();
    expect(trigger.closest('a')).toBeNull();
    trigger.focus();
    await act(async () => user.keyboard('{Enter}'));
    const remove = [...window.document.querySelectorAll('[role="menuitem"]')].find(
      (item) => item.textContent === m.library_pin_unpin(),
    )!;
    await act(async () => user.click(remove));
    await act(async () => user.click(rows[2]!.querySelector('button')!));
    const removeUnavailable = [...window.document.querySelectorAll('[role="menuitem"]')].find(
      (item) => item.textContent === m.library_pin_unpin(),
    )!;
    await act(async () => user.click(removeUnavailable));
    expect(unpin.mock.calls.map(([input]) => [input.data.collectionId, input.data.revision])).toEqual([
      [collectionId, pins.revision],
      [unavailableId, pins.revision],
    ]);
    expect(destinations).toEqual([]);
    expect(router.state.location.href).toBe('/library/collections');
  } finally {
    await act(async () => root.unmount());
    stop();
    client.clear();
    unpin.mockRestore();
    invalidate.mockRestore();
    host.remove();
    overwriteGetLocale(previousLocale);
    await window.happyDOM.close();
    restoreDomGlobals();
  }
});

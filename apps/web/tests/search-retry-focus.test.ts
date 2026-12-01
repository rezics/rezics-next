import { afterAll, afterEach, expect, mock, test } from 'bun:test';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { act, createElement, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import type { SearchPageData } from '../src/search/search';
import type { DiscoveryState } from '../src/search/discovery';
import type { SearchRecoveryState } from '../src/search/search-recovery';

mock.module('cloudflare:workers', () => ({ env: {} }));

const { Window } = await import(
  Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
);
const window = new Window({ url: 'https://search.test/en/search?q=Mira' });
const globals = {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  Element: window.Element,
  Node: window.Node,
  requestAnimationFrame: window.requestAnimationFrame.bind(window),
  cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
  IS_REACT_ACT_ENVIRONMENT: true,
};
const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
for (const [key, value] of Object.entries(globals))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

const { createRoot } = await import('react-dom/client');
const queryClient = new QueryClient();
const withQueryClient = (child: ReactNode) => createElement(QueryClientProvider, { client: queryClient }, child);
const { SearchPage } = await import('../src/search/search');
const { searchRetryFocusTarget, searchRetryOwnerCurrent } = await import('../src/search/search-retry-focus');
const { setLocale } = await import('../src/paraglide/runtime.js');
const { m } = await import('../src/paraglide/messages.js');
const require = createRequire(import.meta.url);
const storybook = createRequire(require.resolve('storybook/test'));
const { default: userEvent } = await import(storybook.resolve('@testing-library/user-event'));
const user = userEvent.setup({ document: window.document });
const host = document.createElement('main');
document.body.append(host);
let root: ReturnType<typeof createRoot>;
const emptyDiscovery: DiscoveryState = {
  status: 'ready',
  page: { hits: [], kinds: { values: [], next: null }, next: null, as_of: discoveryExample.as_of },
};
const readyDiscovery: DiscoveryState = { status: 'ready', page: discoveryExample };

function page(recovery: SearchRecoveryState, discovery?: DiscoveryState, query = 'Mira'): SearchPageData {
  return {
    queryState: { query, facets: {} },
    recovery,
    ...(discovery ? { discovery } : {}),
    hitTypes: {},
    yearProperties: [],
    typeChoices: [],
    groups: [],
    selectedFacets: {},
    selectedFacetLabels: {},
    facetsAvailable: false,
    facetRetry: false,
    facetIndexNotReady: false,
    staleCursorRestarted: false,
    sort: 'relevance',
  };
}

async function show(
  data: SearchPageData,
  extra?: {
    query?: string;
    session?: string | null;
    readerOwner?: string;
    kindControls?: boolean;
    onRetry?: () => PromiseLike<unknown> | void;
  },
) {
  root ??= createRoot(host);
  const query = extra?.query ?? data.queryState?.query ?? 'Mira';
  await act(async () =>
    root.render(
      withQueryClient(
        createElement(
          'div',
          null,
          createElement('button', { type: 'button', 'data-move-focus': true }, 'Other control'),
          createElement(SearchPage, {
            query,
            data,
            onRetry: extra?.onRetry ?? (() => {}),
            session: extra?.session ?? null,
            readerOwner: extra?.readerOwner,
            ...(extra?.kindControls ? { filtersOnly: true, initiallyOpen: true, overlay: true } : {}),
          }),
        ),
      ),
    ),
  );
}

function retry() {
  return [...host.querySelectorAll('button')].find((button) => button.textContent === m.search_facet_retry());
}

function region() {
  return host.querySelector<HTMLElement>('[data-search-results]')!;
}

function emptyRecoveryPage(status: 'preparing' | 'unavailable' | 'ready', query = 'Mira'): SearchPageData {
  return page(
    { status: 'ready' },
    {
      status: 'ready',
      page: {
        ...emptyDiscovery.page,
        emptyRecovery: { status, alternatives: [], actions: [{ kind: 'edit-query' }] },
      },
    },
    query,
  );
}

async function activate(value: HTMLButtonElement) {
  value.focus();
  expect(document.activeElement === value).toBe(true);
  await act(async () => user.keyboard('{Enter}'));
}

afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = undefined!;
  host.replaceChildren();
  setLocale('en', { reload: false });
});

afterAll(() => {
  window.happyDOM.abort();
  for (const [key, descriptor] of previous) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

test('Discovery replaces its kind directory with the admitted result page', async () => {
  const admitted = { ...discoveryExample, kinds: { ...discoveryExample.kinds, next: 'exact-kind-cursor' } };
  const ready = (pageValue: typeof admitted) => page({ status: 'ready' }, { status: 'ready', page: pageValue });
  const more = () => [...host.querySelectorAll('button')].find((button) => button.textContent === 'More types');
  const controls = { kindControls: true };
  await show(ready(admitted), controls);
  const first = more();
  expect(first).toBeDefined();

  await show(ready(structuredClone(admitted)), controls);
  expect(more() === first).toBe(true);

  // A new result page can carry the same directory window and native checkpoint.
  await show(ready({ ...admitted, hits: admitted.hits.slice(1) }), controls);
  expect(more()).toBeDefined();
  expect(first?.isConnected).toBe(false);
  expect(more() === first).toBe(false);
});

test('keyboard result Retry restores the current region or surviving action without stealing focus', async () => {
  setLocale('en', { reload: false });
  await show(page({ status: 'unavailable' }));
  await activate(retry()!);
  await show(page({ status: 'loading' }));
  expect(host.querySelector('[data-search-recovery="loading"]')).not.toBeNull();
  expect(retry()).toBeUndefined();
  await show(page({ status: 'ready' }, readyDiscovery));
  expect(document.activeElement === region()).toBe(true);
  expect(host.querySelector('[data-slot="discovery-results"]')).not.toBeNull();

  await show(page({ status: 'unavailable' }));
  await activate(retry()!);
  await show(page({ status: 'loading' }));
  await show(page({ status: 'ready' }, emptyDiscovery));
  expect(region().getAttribute('aria-label')).toBe(m.search_results());
  expect(document.activeElement === region()).toBe(true);
  expect(host.textContent).toContain(m.search_no_results());

  await show(page({ status: 'unavailable' }));
  await activate(retry()!);
  await show(page({ status: 'loading' }));
  await show(page({ status: 'unavailable' }));
  expect(document.activeElement === retry()).toBe(true);

  await activate(retry()!);
  await show(page({ status: 'loading' }));
  const elsewhere = host.querySelector<HTMLButtonElement>('[data-move-focus]')!;
  elsewhere.focus();
  await show(page({ status: 'ready' }, readyDiscovery));
  expect(document.activeElement === elsewhere).toBe(true);
});

test('native empty Retry focuses the current recovery action after its exact request settles', async () => {
  setLocale('en', { reload: false });
  let retries = 0;
  await show(emptyRecoveryPage('unavailable'), {
    onRetry: () => {
      retries++;
      return Promise.resolve();
    },
  });
  await activate(retry()!);
  expect(retries).toBe(1);
  const elsewhere = host.querySelector<HTMLButtonElement>('[data-move-focus]')!;
  elsewhere.focus();
  await show(emptyRecoveryPage('unavailable'));
  expect(document.activeElement === elsewhere).toBe(true);

  await activate(retry()!);
  await show(page({ status: 'loading' }));
  await show(emptyRecoveryPage('unavailable'));
  expect(document.activeElement === retry()).toBe(true);

  await activate(retry()!);
  await show(page({ status: 'loading' }));
  await show(emptyRecoveryPage('unavailable', 'Later'), { query: 'Later' });
  expect(document.activeElement === retry()).toBe(false);
});

test('retired query, session, reader and unmounted retries do not move focus', async () => {
  setLocale('en', { reload: false });
  await show(page({ status: 'unavailable' }), { session: 'one' });
  await activate(retry()!);
  await show(page({ status: 'loading' }), { session: 'one' });
  await show(page({ status: 'ready' }, readyDiscovery, 'Later'), { query: 'Later', session: 'one' });
  expect(document.activeElement === region()).toBe(false);

  await show(page({ status: 'unavailable' }), { session: 'one' });
  await activate(retry()!);
  await show(page({ status: 'loading' }), { session: 'one' });
  await show(page({ status: 'ready' }, readyDiscovery), { session: 'two' });
  expect(document.activeElement === region()).toBe(false);

  await show(page({ status: 'unavailable' }), { readerOwner: 'reader-one' });
  await activate(retry()!);
  await show(page({ status: 'loading' }), { readerOwner: 'reader-one' });
  await show(page({ status: 'ready' }, readyDiscovery), { readerOwner: 'reader-two' });
  expect(document.activeElement === region()).toBe(false);

  await show(page({ status: 'unavailable' }));
  await activate(retry()!);
  await act(async () => root.unmount());
  root = undefined!;
  expect(host.querySelector('[data-search-results]')).toBeNull();
});

test('a settled retry restores only the same owner while the reader stayed', () => {
  const source = document.createElement('button');
  const retryButton = document.createElement('button');
  const results = document.createElement('section');
  document.body.append(source, retryButton, results);
  const owner = { scope: JSON.stringify({ query: 'Mira', facets: {} }), locale: 'en', session: 'one' };
  const pending = { owner, source, moved: false, retrying: false };
  const args = { pending, current: owner, settled: true, active: source, retry: retryButton, region: results };
  expect(searchRetryFocusTarget(args) === retryButton).toBe(true);
  expect(searchRetryFocusTarget({ ...args, current: { ...owner, locale: 'zh-Hans' } })).toBeNull();
  expect(searchRetryFocusTarget({ ...args, current: { ...owner, session: 'two' } })).toBeNull();
  expect(searchRetryOwnerCurrent(owner, { ...owner, checkpoint: 'new-page' })).toBe(false);
  expect(searchRetryFocusTarget({ ...args, current: { ...owner, observation: {} } })).toBeNull();
  expect(searchRetryFocusTarget({ ...args, current: { ...owner, reader: 'replacement-reader' } })).toBeNull();
  expect(searchRetryFocusTarget({ ...args, pending: { ...pending, moved: true } })).toBeNull();
  expect(searchRetryFocusTarget({ ...args, active: results })).toBeNull();
  retryButton.remove();
  expect(searchRetryFocusTarget({ ...args, retry: retryButton }) === results).toBe(true);
  source.remove();
  results.remove();
});

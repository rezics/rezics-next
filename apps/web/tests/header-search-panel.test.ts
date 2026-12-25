import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HeaderSearch, HeaderSearchView } from '../src/search/header-search/header-search';
import { RecentSearchBinding } from '../src/session/recent-search-binding';
import { headerSearchAction, removesSearchChip } from '../src/search/header-search/authority';
import {
  initialHeaderSearchState,
  reduceHeaderSearchState,
  type HeaderSearchState,
} from '../src/search/header-search/state';
import {
  HEADER_SUGGESTION_LIMIT,
  loadGlobalHeaderSuggestions,
  readHeaderSuggestions,
} from '../src/search/header-search/suggestions';
import type { SearchScope } from '../src/search/header-search/types';
import type { SuggestionResult } from '../src/search/suggestions';
import { searchFormFields } from '../src/search/search-params';
import { m } from '../src/paraglide/messages.js';
import { getLocale, locales, setLocale } from '../src/paraglide/runtime.js';
import { renderedDocument } from './support/rendered-document';

const scope: SearchScope = { kind: 'Collection', id: '019f0000-0000-7000-8000-734100000002', name: 'Reading list' };
const result: SuggestionResult = {
  as_of: '2026-10-27T11:31:57.344Z',
  subjects: [
    {
      id: '01a17dfd-5dbf-738a-9405-9dfa9a8ec069',
      type: 'schema:Book',
      labels: { en: 'The Little Prince', 'zh-Hans': '小王子' },
      summary: null,
    },
  ],
  types: { 'schema:Book': { en: 'Book', 'zh-Hans': '图书' } },
};
function present(state: HeaderSearchState, extra: Partial<Parameters<typeof HeaderSearchView>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(HeaderSearchView, { id: 'header', state, locale: 'en', region: null, ...extra }),
  );
}
function inputCount(markup: string) {
  return (markup.match(/<input\b[^>]*role="combobox"/g) ?? []).length;
}

test('the localized phone trigger names its visible query or scope and exposes shortcut help', () => {
  const previousLocale = getLocale();
  try {
    for (const locale of locales) {
      setLocale(locale, { reload: false });
      let state = initialHeaderSearchState();
      const check = (label: string, keyboardShortcut = true) => {
        const document = renderedDocument(present(state, { locale, keyboardShortcut }));
        const trigger = document.querySelector('button[aria-controls][aria-expanded]')!;
        expect(trigger.querySelector('span')?.textContent).toBe(label);
        expect(trigger.getAttribute('aria-label')).toBe(label);
        expect(trigger.hasAttribute('aria-labelledby')).toBe(false);
        expect(trigger.getAttribute('aria-keyshortcuts')).toBe(keyboardShortcut ? 'Control+k Meta+k' : null);
        if (keyboardShortcut) {
          const help = trigger.getAttribute('aria-describedby')!;
          expect(document.getElementById(help)?.textContent).toBe(m.header_search_keyboard_help());
        } else {
          expect(trigger.hasAttribute('aria-describedby')).toBe(false);
        }
      };

      check(m.header_search_global(), false);
      check(m.header_search_global());
      state = reduceHeaderSearchState(state, { type: 'sync-scope', scope });
      check(m.header_search_in_scope({ scope: scope.name }));
      state = reduceHeaderSearchState(state, { type: 'open-phone' });
      const query = `Prince "the fox" & reader's book`;
      state = reduceHeaderSearchState(state, { type: 'query', query });
      check(`${scope.name} · ${query}`);
      state = reduceHeaderSearchState(state, { type: 'escape' });
      check(`${scope.name} · ${query}`, false);
      state = reduceHeaderSearchState(state, { type: 'query', query: '' });
      check(m.header_search_in_scope({ scope: scope.name }));
      state = reduceHeaderSearchState(state, { type: 'remove-scope' });
      check(m.header_search_global());
    }
  } finally {
    setLocale(previousLocale, { reload: false });
  }
});

test('the single input keeps its search purpose name and associates shortcut help and expanded status descriptions', () => {
  function check(state: HeaderSearchState, placeholder: string, status?: string) {
    const document = renderedDocument(present(state, { keyboardShortcut: true }));
    const inputs = document.querySelectorAll<HTMLInputElement>('input[role="combobox"]');
    expect(inputs).toHaveLength(1);
    const input = inputs[0]!;
    expect(input.getAttribute('aria-label')).toBe(m.search_label());
    expect(input.placeholder).toBe(placeholder);
    const descriptions = input
      .getAttribute('aria-describedby')!
      .split(/\s+/u)
      .map((id) => document.getElementById(id));
    expect(descriptions.map((node) => node?.textContent)).toContain(m.header_search_keyboard_help());
    expect(descriptions.find((node) => node?.getAttribute('role') === 'status')?.textContent).toBe(status);
  }

  check(initialHeaderSearchState(), m.header_search_global());
  const loading = reduceHeaderSearchState(initialHeaderSearchState(undefined, 'Prince'), { type: 'focus' });
  check(
    reduceHeaderSearchState(loading, { type: 'suggestions', state: 'loading' }),
    m.header_search_global(),
    m.header_search_loading(),
  );
  const scoped = reduceHeaderSearchState(initialHeaderSearchState(scope, 'Prince & fox'), { type: 'focus' });
  const placeholder = m.header_search_in_scope({ scope: scope.name });
  check(scoped, placeholder, m.header_search_scope_unavailable());
  check(reduceHeaderSearchState(scoped, { type: 'escape' }), placeholder);
  check(
    reduceHeaderSearchState(initialHeaderSearchState(undefined, 'Prince'), { type: 'open-phone' }),
    m.header_search_global(),
  );
});

test('one actual query surface renders and transitions through scoped expanded and failure states without a duplicate input or authority widening', async () => {
  let state = initialHeaderSearchState(scope);
  expect(inputCount(present(state))).toBe(1);
  expect(headerSearchAction('en', state.scope)).toBeUndefined();
  state = reduceHeaderSearchState(state, { type: 'focus' });
  expect(state.expanded).toBe(true);
  expect(present(state)).toContain(m.header_search_scope_unavailable());
  state = reduceHeaderSearchState(state, { type: 'query', query: 'Prince' });
  const scopedMarkup = present(state);
  expect(inputCount(scopedMarkup)).toBe(1);
  expect(scopedMarkup).not.toContain('name="q"');
  expect(headerSearchAction('en', state.scope)).toBeUndefined();
  // Backspace with text cannot widen authority.
  expect(removesSearchChip('Backspace', state.query, Boolean(state.scope))).toBe(false);
  state = reduceHeaderSearchState(state, { type: 'query', query: '' });
  expect(removesSearchChip('Backspace', state.query, Boolean(state.scope))).toBe(true);
  state = reduceHeaderSearchState(state, { type: 'remove-scope' });
  expect(headerSearchAction('en', state.scope)).toBe('/en/search');
  state = reduceHeaderSearchState(state, { type: 'query', query: 'Prince' });
  expect(state.suggestions).toBe('loading');
  expect(present(state)).toContain(m.header_search_loading());
  const error = new Error('Suggestion service unavailable');
  try {
    await readHeaderSuggestions(
      async () => {
        throw error;
      },
      state.query,
      'en',
      new AbortController().signal,
    );
  } catch (caught) {
    expect(caught).toBe(error);
    state = reduceHeaderSearchState(state, { type: 'suggestions', state: 'error' });
  }
  const failed = present(state);
  expect(inputCount(failed)).toBe(1);
  expect(failed).toContain(m.search_suggestions_failed());
  expect(failed).toContain('value="Prince"');
  expect(failed).toContain('action="/en/search"');
  expect(failed).not.toContain('role="option"');
  state = reduceHeaderSearchState(state, { type: 'escape' });
  expect(state.expanded).toBe(false);
  expect(state.query).toBe('Prince');
  expect(inputCount(present(state))).toBe(1);
});

describe('bounded suggestion boundary', () => {
  test('keeps the original eight-item cap without per-item operations', async () => {
    let calls = 0;
    const oversized = {
      ...result,
      subjects: Array.from({ length: 10 }, (_, index) => ({
        ...result.subjects[0]!,
        id: `00000000-0000-7000-8000-${String(index).padStart(12, '0')}`,
      })),
    };
    const limited = await readHeaderSuggestions(
      async (query, locale, signal) => {
        calls++;
        expect(query).toBe('Prince');
        expect(locale).toBe('zh-Hans');
        expect(signal.aborted).toBe(false);
        return oversized;
      },
      'Prince',
      'zh-Hans',
      new AbortController().signal,
    );
    expect(limited.subjects).toHaveLength(HEADER_SUGGESTION_LIMIT);
    expect(calls).toBe(1);
    expect(oversized.subjects).toHaveLength(10);
    let state = reduceHeaderSearchState(initialHeaderSearchState(), {
      type: 'suggestions',
      state: 'ready',
      result: limited,
    });
    for (const event of [{ type: 'focus' }, { type: 'outside' }, { type: 'open-phone' }, { type: 'escape' }] as const)
      state = reduceHeaderSearchState(state, event);
    expect(calls).toBe(1);
    expect(state.result?.subjects).toHaveLength(8);
  });
  test('rejects a late response even when its producer ignores abort', async () => {
    const controller = new AbortController();
    let finish!: (value: SuggestionResult) => void;
    const late = readHeaderSuggestions(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
      'old',
      'en',
      controller.signal,
    );
    controller.abort();
    finish(result);
    await expect(late).rejects.toHaveProperty('name', 'AbortError');
    const current = await readHeaderSuggestions(async () => result, 'new', 'en', new AbortController().signal);
    expect(current.subjects).toEqual(result.subjects);
  });
  test('never sends a scoped query to the global suggestion operation', async () => {
    const original = globalThis.fetch;
    let calls = 0;
    const requests: { url: string; signal: AbortSignal | null | undefined }[] = [];
    globalThis.fetch = (async (url, options) => {
      requests.push({ url: String(url), signal: options?.signal });
      calls++;
      return Response.json(result);
    }) as typeof fetch;
    try {
      await expect(loadGlobalHeaderSuggestions('Prince', 'en', new AbortController().signal, scope)).rejects.toThrow(
        'Scoped suggestions are unavailable',
      );
      expect(calls).toBe(0);
      const controller = new AbortController();
      await readHeaderSuggestions(loadGlobalHeaderSuggestions, 'Prince & fox', 'zh-Hans', controller.signal);
      expect(calls).toBe(1);
      expect(requests).toEqual([
        { url: '/api/search/suggestions?q=Prince%20%26%20fox&locale=zh-Hans', signal: controller.signal },
      ]);
    } finally {
      globalThis.fetch = original;
    }
  });
});

test('retains named facet values and sort, while dropping the cursor on a changed query', () => {
  const fields = searchFormFields({
    q: 'old',
    type: 'schema:Book',
    sort: 'rating',
    cursor: 'old-page',
    'f.schema:genre': ['fable', 'novel'],
    unsupported: 'ignored',
  });
  expect(fields).toEqual([
    ['type', 'schema:Book'],
    ['sort', 'rating'],
    ['f.schema:genre', 'fable'],
    ['f.schema:genre', 'novel'],
  ]);
  const markup = present(initialHeaderSearchState(undefined, 'Prince'), { fields, locale: 'zh-Hans' });
  expect(markup).toContain('method="get"');
  expect(markup).toContain('action="/zh-Hans/search"');
  expect(markup).toContain('name="f.schema:genre" value="fable"');
  expect(markup).not.toContain('name="cursor"');
  expect(markup).not.toContain('name="unsupported"');
});

test('the default and pre-hydration controllers expose one enabled, localized GET field', () => {
  for (const [locale, nativeEntry] of [
    ['en', false],
    ['zh-Hant', true],
  ] as const) {
    const document = renderedDocument(
      renderToStaticMarkup(
        createElement(
          QueryClientProvider,
          { client: new QueryClient() },
          createElement(
            RecentSearchBinding,
            null,
            createElement(HeaderSearch, { locale, nativeEntry, slots: { ask: null } }),
          ),
        ),
      ),
    );
    const inputs = document.querySelectorAll<HTMLInputElement>('input[role="combobox"]');
    expect(inputs).toHaveLength(1);
    const field = inputs[0]!;
    expect(field.name).toBe('q');
    expect(field.disabled).toBe(false);
    expect(field.form?.method).toBe('get');
    expect(field.form?.getAttribute('action')).toBe(`/${locale}/search`);
    expect(field.hasAttribute('data-native-search')).toBe(nativeEntry);
    expect(field.closest('[hidden], [inert]')).toBeNull();
    expect(document.querySelector('[aria-label="Ask"]')).toBeNull();
  }
});

test('ready suggestions keep localized canonical targets and each member type frame', () => {
  const mixed: SuggestionResult = {
    ...result,
    subjects: [...result.subjects, { id: 'person', type: 'schema:Person', labels: { en: 'Reader' }, summary: null }],
  };
  let state = reduceHeaderSearchState(initialHeaderSearchState(), { type: 'focus' });
  state = reduceHeaderSearchState(state, { type: 'suggestions', state: 'ready', result: mixed });
  state = reduceHeaderSearchState(state, { type: 'active', index: 0 });
  const markup = present(state, { locale: 'zh-Hans' });
  expect(inputCount(markup)).toBe(1);
  expect(markup).toContain('/zh-Hans/subjects/01a17dfd-5dbf-738a-9405-9dfa9a8ec069/');
  expect(markup).toContain('lang="zh-Hans"');
  expect(markup).toContain('aria-activedescendant="header-option-0"');
  expect(markup).toContain('aria-selected="true"');
  expect(markup).toContain('data-ratio="5:7"');
  expect(markup).toContain('data-ratio="3:4"');
});

test('phone sheet and unavailable filters preserve the same input and query', () => {
  let state = initialHeaderSearchState(undefined, 'Prince');
  state = reduceHeaderSearchState(state, { type: 'open-phone' });
  const markup = present(state);
  expect(inputCount(markup)).toBe(1);
  expect(markup).toContain('role="dialog" aria-modal="true"');
  expect(markup).toContain(m.header_search_filters_unavailable());
  state = reduceHeaderSearchState(state, { type: 'outside' });
  expect(state.phoneSheet).toBe(false);
  expect(state.query).toBe('Prince');
});

test('recent history is bounded and isolated per account and guest, rejects corrupt scopes and preserves native scoped authority', async () => {
  const {
    recentBucket,
    readRecentHistory,
    rememberRecent,
    writeRecentHistory,
    recentHistoryKey,
    RECENT_HISTORY_LIMIT,
  } = await import('../src/search/recent-history');
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const alice = recentBucket('signed-in', 'alice')!;
  const bob = recentBucket('signed-in', 'bob')!;
  const guest = recentBucket('signed-out')!;
  expect(recentBucket('unknown', 'alice')).toBeNull();
  expect(recentBucket('unavailable', 'alice')).toBeNull();
  expect(recentBucket('signed-in')).toBeNull();
  const disclosed = { ...scope, searchAction: `/en/collections/${scope.id}`, image: '/private.webp' };
  let entries = rememberRecent([], 'Private query', disclosed, 1);
  writeRecentHistory(storage, alice, entries);
  const persisted = storage.getItem(recentHistoryKey(alice));
  expect(persisted).not.toContain(scope.name);
  expect(persisted).not.toContain(disclosed.searchAction);
  expect(persisted).not.toContain(disclosed.image);
  expect(readRecentHistory(storage, bob)).toEqual([]);
  expect(readRecentHistory(storage, guest)).toEqual([]);
  expect(readRecentHistory(storage, alice)[0]?.scope).toEqual({ kind: scope.kind, id: scope.id, name: '' });
  // A remembered name never creates search authority.
  expect(headerSearchAction('en', readRecentHistory(storage, alice)[0]?.scope)).toBeUndefined();
  for (let i = 0; i < 50; i++) entries = rememberRecent(entries, `query ${i}`, undefined, i + 2);
  expect(entries).toHaveLength(RECENT_HISTORY_LIMIT);
  entries = rememberRecent(entries, 'query 49');
  expect(entries).toHaveLength(RECENT_HISTORY_LIMIT);
  const removed = entries[0]!.id;
  writeRecentHistory(
    storage,
    alice,
    entries.filter((entry) => entry.id !== removed),
  );
  expect(readRecentHistory(storage, alice).some((entry) => entry.id === removed)).toBe(false);
  const key = recentHistoryKey(alice);
  values.set(
    key,
    JSON.stringify([{ query: 'hidden', visitedAt: 1, scope: { kind: 'unsupported', name: 'Old scope' } }]),
  );
  expect(readRecentHistory(storage, alice)).toEqual([]);
});

test('phone composer keeps shared failure recovery and never points at a missing suggestion', () => {
  let state = reduceHeaderSearchState(initialHeaderSearchState(undefined, 'Prince'), { type: 'open-phone' });
  state = reduceHeaderSearchState(state, { type: 'suggestions', state: 'ready', result });
  state = reduceHeaderSearchState(state, { type: 'active', index: 0 });
  expect(present(state)).toContain('aria-activedescendant="header-option-0"');
  state = reduceHeaderSearchState(state, { type: 'suggestions', state: 'unavailable' });
  const failed = present(state, { onRetry() {} });
  expect(inputCount(failed)).toBe(1);
  expect(failed).toContain(m.search_suggestions_unavailable());
  expect(failed).toContain(m.search_facet_retry());
  expect(failed).not.toContain('aria-activedescendant=');
  expect(failed).not.toContain('role="option"');
  expect(failed).toContain('value="Prince"');
});

test('recent history round-trips native query text without trimming its meaning', async () => {
  const { rememberRecent, readRecentHistory, writeRecentHistory } = await import('../src/search/recent-history');
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const query = '  Prince  ';
  let entries = rememberRecent([], query);
  entries = rememberRecent(entries, 'Prince');
  expect(entries).toHaveLength(2);
  writeRecentHistory(storage, 'account:reader', entries);
  expect(readRecentHistory(storage, 'account:reader').map((entry) => entry.query)).toEqual(['Prince', query]);
  expect(rememberRecent([], '   ')).toEqual([]);
});

test('global empty search loads one Realm section and requests only explicit pages', async () => {
  const { createSearchRealmDiscoveryPage } = await import('../src/search/realm-discovery-section');
  type State = import('../src/search/realm-discovery-section').RealmDiscoveryState;
  type Request = import('../src/search/realm-discovery-section').SearchRealmDiscoveryRequest;
  type Page = Exclude<State, { kind: 'loading' }>;
  const requests: Request[] = [];
  const completions: ((state: Page) => void)[] = [];
  const states: State[] = [];
  const load = (input: Request) => {
    requests.push(input);
    return new Promise<Page>((resolve) => completions.push(resolve));
  };
  const page = createSearchRealmDiscoveryPage(load, 'zh-Hans', (state) => states.push(state));
  // Let the lazy Recent panel resolve before inspecting the server response.
  async function panel(state: HeaderSearchState) {
    const stream = await renderToReadableStream(
      createElement(
        QueryClientProvider,
        { client: new QueryClient() },
        createElement(HeaderSearchView, {
          id: 'header',
          state,
          locale: 'zh-Hans',
          region: { activeCount: 2, open() {} },
          loadRealmDiscovery: load,
          discovery: { popularRealms: [{ id: 'legacy', name: 'Legacy card', description: '', href: '/invented' }] },
        }),
      ),
    );
    await stream.allReady;
    return renderedDocument(await new Response(stream).text());
  }
  const expanded = reduceHeaderSearchState(initialHeaderSearchState(), { type: 'open-phone' });
  const visible = await panel(expanded);
  const options = { locale: 'zh-Hans' as const };
  expect(visible.querySelectorAll('[data-slot="realm-discovery"]')).toHaveLength(1);
  expect(visible.querySelectorAll('[role="combobox"]')).toHaveLength(1);
  expect(visible.querySelector(`section[aria-label="${m.header_search_recent({}, options)}"]`)).not.toBeNull();
  expect(
    visible.querySelector(`section[aria-label="${m.header_search_trending_searches({}, options)}"]`),
  ).not.toBeNull();
  const filters = [...visible.querySelectorAll('button')].find((button) =>
    button.textContent?.includes(m.search_filters({}, options)),
  );
  expect(filters?.disabled).toBe(false);
  expect(visible.querySelector('a[href="/invented"]')).toBeNull();
  expect(visible.body.textContent).not.toContain('Legacy card');
  for (const hidden of [
    initialHeaderSearchState(),
    reduceHeaderSearchState(expanded, { type: 'escape' }),
    reduceHeaderSearchState(expanded, { type: 'query', query: 'Prince' }),
    reduceHeaderSearchState(expanded, { type: 'sync-scope', scope }),
  ]) {
    const document = await panel(hidden);
    expect(document.querySelector('[data-search-realm-discovery]')).toBeNull();
  }
  expect(requests).toEqual([]);

  const first = page.start();
  void page.start();
  void page.next();
  void page.retry();
  expect(requests).toEqual([{ locale: 'zh-Hans', sort: 'trending', limit: 20 }]);
  const card = {
    realmId: '01a1a000-0000-7000-8000-000000000002',
    address: null,
    name: 'Native',
    description: '',
    avatar: null,
  };
  const cursor = 'opaque/native+cursor?sort=trending';
  completions[0]!({ kind: 'ready', realms: [card], next: cursor });
  await first;
  expect(states.at(-1)).toEqual({ kind: 'ready', realms: [card], next: cursor });
  expect(requests).toHaveLength(1);

  const second = page.next();
  void page.next();
  expect(states.at(-1)).toEqual({ kind: 'ready', realms: [card], next: cursor });
  expect(requests[1]).toEqual({ locale: 'zh-Hans', sort: 'trending', cursor, limit: 20 });
  completions[1]!({ kind: 'unavailable' });
  await second;
  expect(states.at(-1)).toEqual({ kind: 'ready', realms: [card], next: cursor });
  const retry = page.retry();
  void page.retry();
  expect(requests[2]).toEqual(requests[1]);
  completions[2]!({ kind: 'ready', realms: [], next: 'empty-with-next' });
  await retry;
  expect(states.at(-1)).toEqual({ kind: 'ready', realms: [card], next: 'empty-with-next' });
  // A sparse page retains its exact continuation and the accumulated public cards.
  await Promise.resolve();
  expect(requests).toHaveLength(3);
  const last = page.next();
  expect(requests[3]).toEqual({ locale: 'zh-Hans', sort: 'trending', cursor: 'empty-with-next', limit: 20 });
  completions[3]!({ kind: 'ready', realms: [], next: null });
  await last;
  void page.next();
  expect(states.at(-1)).toEqual({ kind: 'ready', realms: [card], next: null });
  expect(requests).toHaveLength(4);
  page.dispose();
});

test('Realm discovery disposal fences late success and failure across dismissal, scope, query, navigation and locale changes', async () => {
  const { createSearchRealmDiscoveryPage } = await import('../src/search/realm-discovery-section');
  type State = import('../src/search/realm-discovery-section').RealmDiscoveryState;
  type Page = Exclude<State, { kind: 'loading' }>;
  for (const change of ['dismiss', 'scope', 'query', 'navigate', 'locale']) {
    for (const failure of [false, true]) {
      const states: State[] = [];
      const deferred = Promise.withResolvers<Page>();
      let calls = 0;
      const page = createSearchRealmDiscoveryPage(
        async () => {
          calls++;
          return deferred.promise;
        },
        'en',
        (state) => states.push(state),
      );
      const request = page.start();
      page.dispose();
      if (failure) deferred.reject(new Error(change));
      else deferred.resolve({ kind: 'ready', realms: [], next: 'stale' });
      await request;
      void page.start();
      void page.next();
      void page.retry();
      expect(calls).toBe(1);
      expect(states).toEqual([{ kind: 'loading' }]);
    }
  }
  const closed: State[] = [];
  const page = createSearchRealmDiscoveryPage(
    async () => ({ kind: 'closed' }),
    'en',
    (state) => closed.push(state),
  );
  await page.start();
  void page.retry();
  expect(closed).toEqual([{ kind: 'loading' }, { kind: 'closed' }]);
});

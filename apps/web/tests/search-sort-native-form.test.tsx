import { chooseSelect, selectTrigger } from './support/select';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, spyOn, test } from 'bun:test';
import { act, createElement, Fragment, StrictMode } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { searchLoaderDeps } from '../src/search/search-params';
import { GetChoiceField } from '../src/search/get-choice-field';
import { SearchSort, searchSortHref } from '../src/search/sort';
import { m } from '../src/paraglide/messages.js';

const props = {
  locale: 'en',
  query: 'Reader',
  type: undefined,
  facets: {},
  state: { query: 'Reader', type: undefined, facets: {}, cursor: 'old', sort: undefined },
};

test('native sort submission uses a supported value and independently labeled selectors', () => {
  const html = renderToStaticMarkup(
    createElement(
      Fragment,
      null,
      createElement(SearchSort, { ...props, sort: 'relevance' }),
      createElement(SearchSort, { ...props, sort: 'rating' }),
    ),
  );
  const selects = [...html.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select>/g)];
  expect(selects).toHaveLength(4);
  const ids = selects.map(([, attributes]) => attributes!.match(/\bid="([^"]+)"/)![1]!);
  expect(new Set(ids).size).toBe(4);
  ids.forEach((id) => expect(html).toContain(`for="${id}"`));
  const sorts = selects.filter(([, attributes]) => attributes!.includes('name="sort"'));
  expect(sorts).toHaveLength(2);
  expect(sorts[0]![1]).toContain('name="sort"');
  expect(sorts[0]![2]).toMatch(/<option\b[^>]*value="" selected=""/);
  expect(sorts[1]![2]).toMatch(/<option\b[^>]*value="rating" selected=""/);
  expect(html).toContain('type="submit"');
  expect(searchLoaderDeps({ sort: '' }).sort).toBeUndefined();
});

test('disabled sorting cannot submit a new order', () => {
  const html = renderToStaticMarkup(createElement(SearchSort, { ...props, sort: 'rating', disabled: true }));
  const select = html.match(/<select\b[^>]*>/)![0];
  expect(select).toContain('disabled=""');
  expect(select).not.toContain('name="sort"');
  expect(html).toMatch(/<button\b[^>]*disabled=""/);
  expect(html).toContain('type="hidden" name="sort" value="rating"');
});

test('coexisting page locales label and describe the retained Realm choice without changing membership', () => {
  const population = 'c7a2a3f2-537c-4e72-b12d-8253fb240832';
  const filter = JSON.stringify({ realm: { id: '31476787-efeb-4264-a0e4-4184443d15ee' } });
  for (const locale of ['zh-Hant', 'ja'] as const) {
    const options = { locale };
    const state = { ...props.state, query: 'Steins;Gate', filter, ratingPopulation: population };
    const html = renderToStaticMarkup(
      createElement(SearchSort, {
        ...props,
        locale,
        query: state.query,
        state,
        sort: 'rating',
        ratingPopulation: population,
        ratingReadiness: { status: 'unavailable' },
      }),
    );
    expect(html).toContain(m.search_population_label({}, options));
    expect(html).toContain(m.search_population_global({}, options));
    expect(html).toContain(m.search_population_unavailable({}, options));
    expect(html).toContain(m.search_population_retry({}, options));
    const control = html.match(/<select[^>]*name="ratingPopulation"[^>]*>/)![0];
    const description = control.match(/aria-describedby="([^"]+)"/)![1];
    expect(html).toContain(`id="${description}"`);
    expect(html).toContain(m.search_population_help({}, options));
    expect(html).toContain(`value="${population}" selected=""`);
    const next = new URL(searchSortHref(locale, state, 'rating', population), 'https://search.test');
    expect(next.searchParams.get('filter')).toBe(filter);
    expect(next.searchParams.get('q')).toBe(state.query);
    expect(next.searchParams.get('cursor')).toBeNull();
  }
});

async function serverForm() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://search.test/en/search' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    HTMLInputElement: window.HTMLInputElement,
    ShadowRoot: window.ShadowRoot,
    NodeFilter: window.NodeFilter,
  });
  const { hydrateRoot } = await import('react-dom/client');
  const host = window.document.createElement('div');
  const mount = host as unknown as HTMLDivElement;
  window.document.body.append(host);
  const restore = async () => {
    await window.happyDOM.abort();
    restoreDomGlobals();
  };
  return { window, host, mount, hydrateRoot, restore };
}

test('an immediate directory choice made before hydration navigates once when effects replay', async () => {
  const { mount, hydrateRoot, restore } = await serverForm();
  const changes: string[] = [];
  const field = (
    <StrictMode>
      <GetChoiceField
        id="language"
        name="primaryLanguage"
        defaultValue=""
        items={[
          { value: '', label: 'All languages' },
          { value: 'ja', label: 'Japanese' },
        ]}
        fallbackForm={(control) => <form method="get">{control}</form>}
        onValueChange={(value) => changes.push(value)}
      />
    </StrictMode>
  );
  let root: ReturnType<typeof hydrateRoot>;
  try {
    mount.innerHTML = renderToString(field);
    mount.querySelector('select')!.value = 'ja';
    await act(async () => {
      root = hydrateRoot(mount, field);
    });
    expect(changes).toEqual(['ja']);
  } finally {
    await act(async () => root?.unmount());
    await restore();
  }
});

test('pre-hydration rating edits survive enhancement until the executed observation changes', async () => {
  const { window, host, mount, hydrateRoot, restore } = await serverForm();
  let root: ReturnType<typeof hydrateRoot>;
  const population = 'c7a2a3f2-537c-4e72-b12d-8253fb240832';
  const render = async (
    status: 'preparing' | 'unavailable' | 'refused' | 'generation-change',
    listed = true,
    locale = 'en',
    disabled = false,
  ) => {
    await act(async () =>
      root.render(
        createElement(SearchSort, {
          ...props,
          locale,
          sort: 'rating',
          ratingPopulation: population,
          disabled,
          ratingPopulations: listed ? [{ id: population, label: 'Native Realm' }] : [],
          ratingReadiness: { status },
        }),
      ),
    );
  };
  const pair = () =>
    [...new window.FormData(host.querySelector('form')!)].filter(([name]) =>
      ['sort', 'ratingPopulation'].includes(name),
    );
  const consoleError = spyOn(console, 'error');
  const initial = createElement(SearchSort, {
    ...props,
    sort: 'relevance',
    formAction: '/en/search?scope=first&scope=second',
    state: { ...props.state, languages: ['en', 'en'] },
    facets: { 'schema:inLanguage': ['ja', 'ja'] },
    ratingPopulations: [{ id: population, label: 'Native Realm' }],
  });
  try {
    host.innerHTML = renderToString(initial);
    const realm = mount.querySelector<HTMLSelectElement>('select[name="ratingPopulation"]')!;
    realm.value = population;
    mount.querySelector<HTMLSelectElement>('select[name="sort"]')!.value = 'rating';
    realm.focus();
    await act(async () => {
      root = hydrateRoot(mount, initial);
    });
    expect(window.document.activeElement).toBe(selectTrigger(mount, 1));
    const fields = new window.FormData(host.querySelector('form')!);
    expect(fields.getAll('scope')).toEqual(['first', 'second']);
    expect(fields.getAll('language')).toEqual(['en', 'en']);
    expect(fields.getAll('f.schema:inLanguage')).toEqual(['ja', 'ja']);
    expect(
      consoleError.mock.calls.filter(([message]) =>
        String(message).includes('Encountered two children with the same key'),
      ),
    ).toEqual([]);
    expect(pair()).toEqual([
      ['sort', 'rating'],
      ['ratingPopulation', population],
    ]);
    expect(host.querySelector('form')!.method).toBe('get');
    expect(host.querySelector('input[name="cursor"]')).toBeNull();
    await render('preparing');
    await chooseSelect(selectTrigger(mount, 1), '');
    await chooseSelect(selectTrigger(mount), '');
    expect(pair()).toEqual([
      ['sort', ''],
      ['ratingPopulation', ''],
    ]);
    expect(window.location.href).toBe('https://search.test/en/search');
    await render('unavailable', false);
    expect(pair()).toEqual([
      ['sort', 'rating'],
      ['ratingPopulation', population],
    ]);
    const retry = new URL(host.querySelector('a')!.href);
    expect(retry.searchParams.get('ratingPopulation')).toBe(population);
    expect(retry.searchParams.get('cursor')).toBeNull();
    await render('refused', false, 'ja');
    expect(host.querySelector('[role="alert"]')!.textContent).toContain(
      m.search_population_refused({}, { locale: 'ja' }),
    );
    expect(host.querySelector('a')).toBeNull();
    await render('generation-change', false);
    expect(host.querySelector('a')!.textContent).toContain(m.search_population_restart({}, { locale: 'en' }));
    await render('preparing'); // A/B/A cannot restore the original edited DOM.
    expect(pair()).toEqual([
      ['sort', 'rating'],
      ['ratingPopulation', population],
    ]);
    await render('preparing', true, 'en', true);
    expect(pair()).toEqual([
      ['ratingPopulation', population],
      ['sort', 'rating'],
    ]);
  } finally {
    consoleError.mockRestore();
    await act(async () => root?.unmount());
    await restore();
  }
});

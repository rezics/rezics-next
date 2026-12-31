import { renderedDocument } from './support/rendered-document';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, spyOn, test } from 'bun:test';
import { act, createElement, StrictMode } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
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

test('a radius offers Distance with the same coordinates. Disabled sorting offers no destinations', () => {
  const geo = { window: { kind: 'radius' as const, center: [139.76, 35.68] as [number, number], radiusMeters: 1500 } };
  const state = { ...props.state, geo };
  const document = renderedDocument(renderToStaticMarkup(<SearchSort {...props} state={state} sort="relevance" />));
  const distance = document.querySelector('a[href*="sort=distance"]')!;
  const next = new URL(distance.getAttribute('href')!, 'https://search.test');
  expect(JSON.parse(next.searchParams.get('geo')!)).toEqual(geo);
  expect(next.searchParams.has('cursor')).toBe(false);
  expect(document.querySelector('a[href*="sort=rating"], form')).toBeNull();
  const disabled = renderedDocument(renderToStaticMarkup(<SearchSort {...props} sort="rating" disabled />));
  expect(disabled.querySelector('button[disabled]')).not.toBeNull();
  expect(disabled.querySelector('a, form')).toBeNull();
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
    realm.focus();
    await act(async () => {
      root = hydrateRoot(mount, initial);
    });
    const form = window.document.querySelector('form')!;
    const fields = new window.FormData(form);
    expect(fields.get('sort')).toBe('rating');
    expect(fields.get('ratingPopulation')).toBe(population);
    expect(fields.getAll('scope')).toEqual(['first', 'second']);
    expect(fields.getAll('language')).toEqual(['en', 'en']);
    expect(fields.getAll('f.schema:inLanguage')).toEqual(['ja', 'ja']);
    expect(
      consoleError.mock.calls.filter(([message]) =>
        String(message).includes('Encountered two children with the same key'),
      ),
    ).toEqual([]);
    expect(form.getAttribute('method')).toBe('get');
    expect(fields.has('cursor')).toBe(false);
    expect(window.location.href).toBe('https://search.test/en/search');
    await act(async () => root.render(<SearchSort {...props} sort="relevance" ratingPopulations={[]} />));
    expect(form.isConnected).toBe(false);
    await act(async () => root.render(initial));
    expect(window.document.querySelector('form[data-search-order-form]')).toBeNull();
  } finally {
    consoleError.mockRestore();
    await act(async () => root?.unmount());
    await restore();
  }
});

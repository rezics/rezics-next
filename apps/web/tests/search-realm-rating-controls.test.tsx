import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'bun:test';
import type { SearchLoaderDeps } from '../src/search/search-params';
import { m } from '../src/paraglide/messages.js';
import { searchOverlayAt, searchOverlayHrefForState } from '../src/search/search-overlay-address';
import { renderedDocument } from './support/rendered-document';
import { searchSortHref, SearchSort } from '../src/search/sort';

const realmId = 'c7a2a3f2-537c-4e72-b12d-8253fb240832';
const membershipRealmId = '31476787-efeb-4264-a0e4-4184443d15ee';
const filter = JSON.stringify({ realm: { id: membershipRealmId } });
const state: SearchLoaderDeps = {
  query: 'maps',
  type: undefined,
  facets: {},
  cursor: 'generation-bound+/opaque',
  sort: undefined,
  filter,
  resourceScope: undefined,
};

describe('Realm rating controls', () => {
  test('retains the population separately from membership and drops a cursor when order changes', () => {
    const href = searchSortHref('en', state, 'rating', realmId);
    const url = new URL(href, 'https://rezics.invalid');

    expect(url.searchParams.get('q')).toBe('maps');
    expect(url.searchParams.get('ratingPopulation')).toBe(realmId);
    expect(url.searchParams.get('filter')).toBe(filter);
    expect(url.searchParams.get('cursor')).toBeNull();

    const relevance = searchSortHref('en', { ...state, sort: 'rating', ratingPopulation: realmId }, 'relevance');
    const restored = new URL(relevance, 'https://rezics.invalid');
    expect(restored.searchParams.get('ratingPopulation')).toBe(realmId);
    expect(restored.searchParams.get('sort')).toBeNull();
    expect(restored.searchParams.get('filter')).toBe(filter);
  });

  const options = { locale: 'en' } as const;
  const sort = {
    ...options,
    sort: 'rating' as const,
    query: state.query,
    facets: state.facets,
    state,
    ratingPopulation: realmId,
    ratingPopulations: [{ id: realmId, label: 'Atlas Realm' }],
    hrefForState: (next: SearchLoaderDeps) => searchOverlayHrefForState('/en?cursor=host', next),
  };

  test('the selected ranking population has its own help, separate from membership', () => {
    const document = renderedDocument(
      renderToStaticMarkup(
        createElement(SearchSort, {
          ...sort,
          ratingReadiness: { status: 'ready', question: 'standard', partition: 17 },
        }),
      ),
    );
    const control = document.querySelector<HTMLSelectElement>('select[name="ratingPopulation"]')!;
    expect(control.value).toBe(realmId);
    expect(control.querySelector('option[selected]')?.textContent).toBe('Atlas Realm');
    expect(control.querySelector('option[value=""]')?.textContent).toBe(m.search_population_global({}, options));
    const help = document.getElementById(control.getAttribute('aria-describedby')!)!;
    expect(help.textContent).toContain(m.search_population_help({}, options));
    expect(help.closest('details')?.textContent).toContain(m.search_population_order_help({}, options));
    expect(document.querySelector('[role="status"]')?.textContent).toContain(m.search_population_ready({}, options));
    expect(document.querySelector<HTMLInputElement>('input[name="filter"]')?.value).toBe(filter);
    expect(document.querySelector('input[name="cursor"]')).toBeNull();
    expect(document.body.textContent).not.toMatch(/candidate count|Realm mean|Realm score:|total votes/i);
  });

  test('only recoverable rankings offer the same population and membership from the first window', () => {
    for (const [status, role, message, action] of [
      ['preparing', 'status', m.search_population_preparing, m.search_population_check_again],
      ['unavailable', 'alert', m.search_population_unavailable, m.search_population_retry],
      ['refused', 'alert', m.search_population_refused, undefined],
      ['generation-change', 'status', m.search_population_generation_change, m.search_population_restart],
    ] as const) {
      const document = renderedDocument(
        renderToStaticMarkup(createElement(SearchSort, { ...sort, ratingReadiness: { status } })),
      );
      const notice = document.querySelector(`[role="${role}"]`)!;
      expect(notice.textContent).toContain(message({}, options));
      const link = notice.querySelector('a');
      if (!action) {
        expect(link).toBeNull();
        continue;
      }
      expect(link!.textContent).toBe(action({}, options));
      const href = link!.getAttribute('href')!;
      expect(href).toStartWith('/en?cursor=host#search?');
      const params = new URLSearchParams(searchOverlayAt(href)!.search);
      expect(params.get('ratingPopulation')).toBe(realmId);
      expect(params.get('filter')).toBe(filter);
      expect(params.get('q')).toBe(state.query);
      expect(params.get('sort')).toBe('rating');
      expect(params.has('cursor')).toBe(false);
    }
  });
});

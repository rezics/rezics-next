import { chooseSelect } from './support/select';
import { expect, test } from 'bun:test';
import { mountDiscovery } from './support/discovery-dom';
import { act, useState, type ComponentProps } from 'react';
import type { FilterDocument } from '@rezics/filter';
import type { CollectionFacetRequest } from '../src/library/collections/reader/collection-facet-values';
import { readCollectionFilterParams } from '../src/library/collections/reader/collection-filter-params';
import type { FacetState, RequestedFacet } from '../src/search/refinement/request';
import { refinementProperties } from '../src/search/refinement/model';
import { m } from '../src/paraglide/messages.js';

const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { Refinement } = await import('../src/search/refinement/refinement');
const { collectionFacetRequest } = await import('../src/library/collections/reader/collection-facet-values');
const { setLocale } = await import('../src/paraglide/runtime.js');

test('Collection readers keep exact facet scope, page count-free values, retain selections, and retire late pages', async () => {
  const release = {
    types: { 'fixture:Book': { bases: [], facets: Array.from({ length: 10 }, (_, i) => `fixture:property:${i}`) } },
    properties: Object.fromEntries(
      Array.from({ length: 10 }, (_, index) => [
        `fixture:property:${index}`,
        { labels: { en: `Released ${index}` }, datatype: 'wikibase-item', targets: ['fixture:Target'] },
      ]),
    ),
  };
  const properties = refinementProperties(release, 'fixture:Book').filter((entry) => entry.property !== 'type');
  const kept = ['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
  const offPage = '00000000-0000-4000-8000-000000000021';
  const offWindow = '00000000-0000-4000-8000-000000000022';
  const appliedParams = new URLSearchParams();
  for (const value of kept) appliedParams.append(`f.${properties[0]!.property}`, value);
  appliedParams.append(`f.${properties[8]!.property}`, offPage);
  appliedParams.append(`f.${properties[9]!.property}`, offWindow);
  const filter = readCollectionFilterParams(appliedParams, release, 'fixture:Book').document!;
  const beyondWindow = readCollectionFilterParams(
    new URLSearchParams(`f.${properties[9]!.property}=00000000-0000-4000-8000-000000000009`),
    release,
    'fixture:Book',
  );
  expect(beyondWindow.selected[properties[9]!.property]).toEqual(['00000000-0000-4000-8000-000000000009']);
  expect(filter).toEqual({
    and: [
      { statement: { property: properties[0]!.property, in: kept } },
      { statement: { property: properties[8]!.property, in: [offPage] } },
      { statement: { property: properties[9]!.property, in: [offWindow] } },
    ],
  });
  const admitted: FilterDocument = filter;
  const common = {
    type: 'fixture:Book',
    locale: 'en',
    release: 'release-7',
    filter: admitted,
    languages: ['zh-Hant', 'en'],
  };
  const reads: CollectionFacetRequest[] = [];
  const pending: { resolve: (state: FacetState) => void }[] = [];
  let outcome: 'ready' | 'refused' | 'unavailable' | 'preparing' | 'empty' = 'ready';
  const page = (facet: RequestedFacet, offset: number, empty = false): FacetState => ({
    status: 'ready',
    page: {
      as_of: new Date(0).toISOString(),
      facets: [
        {
          property: facet.property,
          values: empty
            ? []
            : Array.from({ length: 10 }, (_, index) => ({
                value: `value-${offset + index + 1}`,
                labels: { en: `Value ${offset + index + 1}` },
              })),
          next: offset ? null : 'opaque-next',
        },
      ],
    },
  });
  const contexts = [
    { ...common, resource: { kind: 'collection' as const, id: 'public-curated' } },
    { ...common, resource: { kind: 'collection' as const, id: 'builtin-owner' } },
  ];
  let reader = 0;
  const load = async (facets: RequestedFacet[]) => {
    const request = collectionFacetRequest(contexts[reader]!, facets);
    reads.push(request);
    if (reader === 0) return await new Promise<FacetState>((resolve) => pending.push({ resolve }));
    if (outcome === 'preparing') return { status: outcome, code: 'semantic_not_ready' };
    if (outcome === 'refused' || outcome === 'unavailable') return { status: outcome, code: `collection_${outcome}` };
    if (outcome === 'empty') return page(facets[0]!, 0, true);
    return page(facets[0]!, facets[0]!.cursor ? 10 : 0);
  };
  let props: ComponentProps<typeof Refinement> = {
    data: { key: 'curated:anonymous:release-7', properties },
    conditions: {
      facetValues: {
        [properties[0]!.property]: kept,
        [properties[8]!.property]: [offPage],
        [properties[9]!.property]: [offWindow],
      },
    },
    query: '',
    locale: 'en',
    perPropertyState: true,
    onConditionsChange: () => {},
    load,
  };
  let refresh: () => void = () => {};
  function Screen() {
    const [, setVersion] = useState(0);
    refresh = () => setVersion((version) => version + 1);
    return <Refinement {...props} />;
  }
  const { host, root, close } = await mountDiscovery('/en/search');
  try {
    setLocale('en', { reload: false });
    const route = createRootRoute({ component: Screen });
    const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/en/search'] }) });
    await router.load();
    await act(async () => root.render(<RouterProvider router={router} />));
    expect(host.querySelector('fieldset')).not.toBeNull();
    expect(
      [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].map((input) => input.value),
    ).toContain(kept[0]);

    const choose = (index: number) =>
      chooseSelect(host.querySelector('button[id$="-property"]'), properties[index]!.labels.en!);
    await choose(9);
    expect(reads[0]).toEqual({ ...contexts[0], facets: [{ property: properties[9]!.property, size: 10 }] });
    reader = 1;
    props = { ...props, data: { ...props.data, key: 'builtin:owner:release-7' } };
    await act(async () => refresh());
    await choose(8);
    expect(host.querySelector('input[value="value-1"]')).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>(`input[type="checkbox"][value="${kept[0]}"]`)?.checked).toBe(true);
    expect(host.querySelector<HTMLInputElement>(`input[type="checkbox"][value="${offPage}"]`)?.checked).toBe(true);
    expect(
      host.querySelector<HTMLInputElement>(`input[name="f.${properties[9]!.property}"][value="${offWindow}"]`),
    ).not.toBeNull();
    const more = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'More values',
    )!;
    await act(async () => more.click());
    expect(host.querySelector('input[value="value-20"]')).not.toBeNull();
    expect(host.querySelector<HTMLInputElement>(`input[type="checkbox"][value="${offPage}"]`)?.checked).toBe(true);
    expect(
      host.querySelector<HTMLInputElement>(`input[name="f.${properties[9]!.property}"][value="${offWindow}"]`),
    ).not.toBeNull();
    expect(reads.slice(1)).toEqual([
      { ...contexts[1], facets: [{ property: properties[8]!.property, size: 10 }] },
      { ...contexts[1], facets: [{ property: properties[8]!.property, size: 10, cursor: 'opaque-next' }] },
    ]);
    pending[0]!.resolve(page({ property: properties[9]!.property }, 0));
    await act(async () => Promise.resolve());
    expect(host.querySelector('input[value="value-20"]')).not.toBeNull();
    outcome = 'refused';
    props = { ...props, data: { ...props.data, key: 'builtin:owner:denied' } };
    await act(async () => refresh());
    await choose(7);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(m.refinement_refused());
    expect(host.textContent).not.toContain(m.refinement_no_values());
    outcome = 'preparing';
    props = { ...props, data: { ...props.data, key: 'builtin:owner:preparing' } };
    await act(async () => refresh());
    await choose(6);
    expect(host.textContent).toContain(m.search_reader_facets_not_ready());
    expect(host.textContent).not.toContain(m.refinement_no_values());
    outcome = 'empty';
    props = { ...props, data: { ...props.data, key: 'builtin:owner:empty' } };
    await act(async () => refresh());
    await choose(5);
    expect(host.textContent).toContain(m.refinement_no_values());
    outcome = 'unavailable';
    props = { ...props, data: { ...props.data, key: 'builtin:owner:unavailable' } };
    await act(async () => refresh());
    await choose(6);
    const retry = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === 'Try again',
    )!;
    await act(async () => retry.click());
    expect(reads.slice(-2).every((request) => request.resource.id === 'builtin-owner')).toBe(true);
    expect(reads.every((request) => request.resource.kind === 'collection')).toBe(true);
  } finally {
    await close();
  }
});

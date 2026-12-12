import { chooseSelect, selectOptions } from './support/select';
import { expect, test } from 'bun:test';
import { mountDiscovery } from './support/discovery-dom';
import { act, type ComponentProps } from 'react';
import type { RequestedFacet } from '../src/search/refinement/request';

const { createMemoryHistory, createRootRoute, createRouter, RouterProvider } = await import('@tanstack/react-router');
const { Refinement } = await import('../src/search/refinement/refinement');
const { m } = await import('../src/paraglide/messages.js');
const { setLocale } = await import('../src/paraglide/runtime.js');

test('finds and selects a roster property locally by name or exact ID while preserving constraints', async () => {
  const properties = Array.from({ length: 10 }, (_, index) => ({
    property: `fixture:property:${index}`,
    labels: { en: index > 7 ? 'Shared name' : `Property ${index}` },
    mode: 'values' as const,
    datatype: 'string',
    units: [],
  }));
  const reads: RequestedFacet[][] = [];
  const navigations: string[] = [];
  const props = {
    data: {
      key: 'property-picker',
      properties,
    },
    conditions: {
      facetValues: {
        [properties[0]!.property]: ['value-0'],
        [properties[7]!.property]: ['value-7'],
      },
    },
    query: 'reading',
    locale: 'en',
    load: async (facets) => {
      reads.push(facets);
      return { status: 'unavailable', code: 'fixture' };
    },
    onNavigate: (href: string) => navigations.push(href),
  } satisfies ComponentProps<typeof Refinement>;
  const { host, root, close, window } = await mountDiscovery('/en/search');
  try {
    setLocale('en', { reload: false });
    const route = createRootRoute({ component: () => <Refinement {...props} /> });
    const router = createRouter({ routeTree: route, history: createMemoryHistory({ initialEntries: ['/en/search'] }) });
    await router.load();
    await act(async () => root.render(<RouterProvider router={router} />));

    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    const type = async (value: string) =>
      act(async () => {
        setter.call(search, value);
        search.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    await type('not on the roster');
    expect(host.querySelector('[role="status"]')?.textContent).toContain('No matching properties.');
    expect(reads).toHaveLength(0);
    await type('shared');
    const picker = host.querySelector('button[id$="-property"]');
    const choices = async () =>
      (await selectOptions(picker))
        .map((option) => option.textContent?.trim())
        .filter((label) => label !== m.refinement_choose_property());
    expect(await choices()).toEqual(['Shared name (fixture:property:8)', 'Shared name (fixture:property:9)']);
    await type(properties[8]!.property);
    expect(await choices()).toEqual(['Shared name']);
    expect(reads).toHaveLength(0);
    await chooseSelect(picker, 'Shared name');

    expect(reads).toEqual([[{ property: properties[8]!.property, size: 10 }]]);
    expect(navigations).toEqual([]);
    expect([...host.querySelectorAll('fieldset')]).toHaveLength(8);
    expect(
      host.querySelector(`input[type="hidden"][name="f.${properties[0]!.property}"][value="value-0"]`),
    ).not.toBeNull();
    expect(
      host.querySelector(`input[type="hidden"][name="f.${properties[7]!.property}"][value="value-7"]`),
    ).not.toBeNull();
    expect(search.value).toBe('');
    expect(await choices()).toHaveLength(properties.length);
  } finally {
    await close();
  }
});

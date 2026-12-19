import { installCatalogueCreationDom } from './support/catalogue-creation-dom';
import { expect, mock, test } from 'bun:test';
import type { PropertyDefinition, Release } from '@rezics/definitions';
import definitions from '../src/kernel/recorded/definitions-release.json';
import type { CreateType } from '../src/features/catalogue/create-subject';

const { window, contributor } = installCatalogueCreationDom();

test('the Type directory opens current shortcuts, preserves terms through handoff and retries a Food submission', async () => {
  mock.module('cloudflare:workers', () => ({ env: {} }));

  const { act, createElement: h } = await import('react');
  const { createRoot } = await import('react-dom/client');
  const { QueryClient, QueryClientProvider } = await import('@tanstack/react-query');
  const { within, waitFor } = await import('@testing-library/dom');
  const { withPageVisitHost } = await import('./helpers/subject-render');
  const { CreateSubjectForm } = await import('../src/features/catalogue/create-subject-form');
  const { catalogueCreateFixture, catalogueCreatedId } = await import('../src/kernel/fake/catalogue-create');
  const { createTypes } = await import('../src/features/catalogue/create-subject');
  const { m } = await import('../src/paraglide/messages.js');
  const { getLocale, setLocale } = await import('../src/paraglide/runtime.js');
  const previousLocale = getLocale();
  setLocale('en', { reload: false });

  const release = definitions.release as Release;
  const makeType = (id: string): CreateType => {
    const definition = release.types[id]!;
    const propertyIds = new Set(definition.properties);
    for (const property of definition.properties)
      for (const qualifier of release.properties[property]?.qualifiers ?? []) propertyIds.add(qualifier);
    const label = Object.entries(definition.labels ?? {}).find(([language]) => language === 'en')?.[1] ?? id;
    return {
      id,
      label,
      labelLanguage: 'en',
      description: '',
      releaseDigest: definitions.digest,
      definition,
      propertyDefinitions: Object.fromEntries(
        [...propertyIds].flatMap((property) =>
          release.properties[property] ? [[property, release.properties[property] as PropertyDefinition]] : [],
        ),
      ),
    };
  };
  const modelRelease = makeType('rezics:AIModelRelease');
  const benchmark = makeType('rezics:Benchmark');
  const food = makeType('wd:Q2095');
  const asset = makeType('rezics:CreativeAsset');
  const { genericCreateDescriptor, genericCreateFact, genericCreateStatementEntered } =
    await import('../src/features/catalogue/generic-create-facts');
  const version = genericCreateDescriptor(makeType('rezics:AssetVersion'))!;
  const quantity = genericCreateFact(version, 'rezics:frameRate')!;
  expect(quantity.statement.value).toEqual({
    type: 'value',
    content: { unit: 'https://rezics.com/vocab/framesPerSecond' },
  });
  expect(genericCreateStatementEntered(quantity.statement)).toBe(false);
  const book = makeType('schema:Book');
  const summaries = createTypes(release, 'en');
  const fixture = catalogueCreateFixture('uncertain');
  const transport = {
    ...fixture.transport,
    typeDirectory: {
      page: async ({ query, typeId }: { query?: string; typeId?: string }) => {
        const wanted = typeId ?? (query === 'book' ? book.id : query === 'food' ? food.id : '');
        const summary = summaries.find((type) => type.id === wanted);
        return { ok: true as const, types: summary ? [summary] : [], next: null };
      },
      descriptor: async (id: string) => {
        const selected = [food, book, asset, modelRelease, benchmark].find((target) => target.id === id);
        return selected ? { ok: true as const, type: selected } : { ok: false as const, reason: 'missing' as const };
      },
    },
  };
  const host = window.document.createElement('main') as unknown as HTMLElement;
  window.document.body.append(host);
  const root = createRoot(host);
  const BoundCreateSubjectForm = withPageVisitHost(CreateSubjectForm);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const user = contributor();
  const canvas = () => within(host);
  const render = async () =>
    act(async () =>
      root.render(
        h(
          QueryClientProvider,
          { client: queryClient },
          h(BoundCreateSubjectForm, { locale: 'en', session: 'signed-in', transport, onNavigate: () => {} }),
        ),
      ),
    );
  const choose = async (query: string, label: string) => {
    const change = canvas().queryByRole('button', { name: m.rw_catalogue_change() });
    if (change) await user.click(change);
    const input = canvas().getByRole('textbox', { name: m.catalogue_create_type_search() });
    await user.clear(input);
    await user.type(input, query);
    await user.click(canvas().getByRole('button', { name: m.catalogue_create_type_search_action() }));
    const results = await canvas().findByRole('list', { name: m.catalogue_create_type_results() });
    await user.click(within(results).getByRole('button', { name: `${m.catalogue_create_type_select()} ${label}` }));
  };

  try {
    await render();
    for (const [shortcut, property] of [
      [m.rw_catalogue_ai_release(), 'rezics:releaseOfAIModel'],
      [m.rw_catalogue_benchmark(), 'rezics:benchmarkMethod'],
    ] as const) {
      await user.click(canvas().getByRole('button', { name: shortcut }));
      const field = release.properties[property]!.labels.en!;
      await user.choose(await canvas().findByRole('combobox', { name: m.correction_add() }), field);
      expect(
        canvas()
          .getByRole('button', { name: m.people_profile_add_fact({ field }) })
          .hasAttribute('disabled'),
      ).toBe(false);
      await user.click(canvas().getByRole('button', { name: m.rw_catalogue_change() }));
    }
    await user.click(canvas().getByRole('button', { name: m.rw_catalogue_asset() }));
    const kind = release.properties['rezics:assetKind']!.labels.en!;
    await user.choose(await canvas().findByRole('combobox', { name: m.correction_add() }), kind);
    await user.click(canvas().getByRole('button', { name: m.people_profile_add_fact({ field: kind }) }));
    const value = canvas().getByRole('combobox', { name: m.correction_value() });
    await user.choose(value, m.rw_catalogue_code_vfx());
    expect(value.textContent).toContain(m.rw_catalogue_code_vfx());
    await choose('food', food.label);
    await waitFor(() => expect(canvas().getByRole('textbox', { name: m.catalogue_create_label() })).toBeDefined());
    const term = canvas().getByRole('textbox', { name: m.catalogue_create_label() });
    await user.type(term, 'A food subject');
    await choose('book', book.label);
    const handoff = await canvas().findByRole('link', { name: m.catalogue_create_specialized_open() });
    expect(handoff.getAttribute('href')).toBe('/en/catalogue/literary');
    expect(host.querySelector('#generic-create-property')).toBeNull();
    expect(host.querySelector('#create-subject-submit')).toBeNull();
    expect(fixture.calls).toHaveLength(0);
    await choose('food', food.label);
    await waitFor(() => expect(host.querySelector('#generic-create-property')).not.toBeNull());
    expect((canvas().getByRole('textbox', { name: m.catalogue_create_label() }) as HTMLInputElement).value).toBe(
      'A food subject',
    );
    const property = canvas().getByRole('combobox', { name: m.correction_add() });
    await user.choose(property, 'URL');
    await user.click(canvas().getByRole('button', { name: m.people_profile_add_fact({ field: 'URL' }) }));
    const urlFact = host.querySelector<HTMLFieldSetElement>('fieldset[id^="generic-fact-"]')!;
    const urlInputs = urlFact.querySelectorAll<HTMLInputElement>('input[type="url"]');
    expect(urlInputs).toHaveLength(2);
    await user.type(urlInputs[0]!, 'https://food.example/item');
    await user.type(urlInputs[1]!, 'https://food.example/source');

    await user.choose(property, 'name');
    await user.click(canvas().getByRole('button', { name: m.people_profile_add_fact({ field: 'name' }) }));
    const nameFact = host.querySelectorAll<HTMLFieldSetElement>('fieldset[id^="generic-fact-"]')[1]!;
    await user.type(within(nameFact).getByRole('textbox', { name: m.correction_value() }), 'Meal name');
    await user.type(within(nameFact).getByRole('textbox', { name: m.correction_language() }), 'en');
    await user.type(
      within(nameFact).getAllByRole('textbox', { name: m.correction_url() })[0]!,
      'https://food.example/name-source',
    );

    const submit = () => canvas().getByRole('button', { name: m.catalogue_create_submit() });
    await user.click(canvas().getByRole('button', { name: m.rw_catalogue_review() }));
    const review = await canvas().findByRole('region', { name: m.catalogue_create_review_title() });
    expect(review.textContent).toContain('https://food.example/item');
    const openButtons = within(review).getAllByRole('button', { name: m.people_profile_review_open(), exact: true });
    await user.click(openButtons[1]!);
    expect((window.document.activeElement as Element).closest('fieldset[id^="generic-fact-"]')?.id).toBe(urlFact.id);
    const itemUrl = within(urlFact).getAllByRole('textbox', { name: m.correction_url() })[0]!;
    await user.clear(itemUrl);
    await user.type(itemUrl, 'https://food.example/repaired');
    await user.click(canvas().getByRole('button', { name: m.rw_catalogue_review() }));
    expect((await canvas().findByRole('region', { name: m.catalogue_create_review_title() })).textContent).toContain(
      'https://food.example/repaired',
    );
    expect(fixture.calls.filter((call) => call.method === 'POST')).toHaveLength(0);

    await user.click(submit());
    await waitFor(() => expect(canvas().getByRole('button', { name: m.catalogue_create_retry() })).toBeDefined());
    await user.click(canvas().getByRole('button', { name: m.catalogue_create_retry() }));
    await waitFor(() => expect(host.textContent).toContain(catalogueCreatedId));
    const posts = fixture.calls.filter((call) => call.method === 'POST' && call.path === '/v1/subjects');
    expect(posts).toHaveLength(2);
    expect(posts[1]!.key).toBe(posts[0]!.key);
    expect(posts[1]!.body).toEqual(posts[0]!.body);
    const item = posts[0]!.body as {
      type: string;
      statements: Record<string, { value: unknown; references: { parts: unknown[] }[] }[]>;
    };
    expect(item.type).toBe(food.id);
    expect(item.statements['schema:url']![0]!.value).toEqual({
      type: 'value',
      content: 'https://food.example/repaired',
    });
    expect(item.statements['schema:url']![0]!.references[0]!.parts).toEqual([
      { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://food.example/source' } },
    ]);
    expect(item.statements['schema:name']![0]!.value).toEqual({
      type: 'value',
      content: { text: 'Meal name', language: 'en' },
    });
    expect(host.textContent).toContain(catalogueCreatedId);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    setLocale(previousLocale, { reload: false });
  }
});

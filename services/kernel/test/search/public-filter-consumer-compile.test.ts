import { expect, test } from 'bun:test';
import { RELEASE_FORMAT, releaseDigest, type Release } from '@rezics/definitions';
import { publishedCatalogueProperties } from '../../src/search/catalogue-properties.ts';
import { compilePublicFilterConsumerCapture } from '../../src/search/public-filter-consumer.ts';
import {
  bookFacetOperand,
  bookFacetPlan,
  facetCapturePurpose,
  preparedBookFacet,
} from '../../src/search/facet-discovery-native.ts';
import { parseText } from '../../src/search/text.ts';
import { createSearchSourceBindingAdapter } from '../../src/search/source-binding-adapter.ts';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';

test('published property coverage belongs to the exact catalogue release and capture', () => {
  const meaning = { release: bundledRelease, digest: bundledDigest };
  const base = { sort: 'id', size: 1, filterDocument: undefined, text: undefined } as const;
  const compile = (options: { catalogueCoverage?: true; catalogueProperties?: readonly string[] }) =>
    compilePublicFilterConsumerCapture({ ...base, ...options }, meaning);
  const catalogueProperties = [
    'rezics:assetKind',
    'rezics:uiFramework',
    'schema:cookTime',
    'schema:keywords',
    'schema:suitableForDiet',
    'schema:wordCount',
    'wdt:P4092',
    'wdt:P7937',
  ];
  // A newly added setting must not make an absent operand a published dependency.
  expect(publishedCatalogueProperties(bundledRelease, ['schema:wordCount', 'unknown:missing'])).toEqual([
    'schema:wordCount',
  ]);
  expect(publishedCatalogueProperties(bundledRelease, ['unknown:missing'])).toEqual([]);
  expect(publishedCatalogueProperties(bundledRelease, ['rezics:versionConstraint', 'schema:url'])).toEqual([]);
  expect(() => compile({ catalogueProperties })).toThrow();
  expect(() =>
    compilePublicFilterConsumerCapture(
      { ...base, catalogueCoverage: true, catalogueProperties, filterDocument: { type: { in: ['schema:Book'] } } },
      meaning,
    ),
  ).toThrow();
  const ordinary = compile({ catalogueCoverage: true });
  const enrolled = compile({ catalogueCoverage: true, catalogueProperties });
  expect(enrolled.capture.catalogueProperties).toEqual(catalogueProperties);
  const adapter = createSearchSourceBindingAdapter();
  for (const invalid of [
    [],
    ['unknown:missing'],
    ['schema:keywords', 'schema:keywords'],
    [...catalogueProperties].reverse(),
  ]) {
    const input = { ...ordinary.capture, catalogueProperties: invalid };
    expect(() => compile(input)).toThrow();
    expect(() => adapter.deriveDependencyKeys(meaning, input)).toThrow();
  }
  for (const property of catalogueProperties) {
    const key = { kind: 'property', property } as const;
    expect(ordinary.dependencyKeys).not.toContainEqual(key);
    expect(enrolled.dependencyKeys).toContainEqual(key);
    expect(adapter.deriveDependencyKeys(meaning, enrolled.capture)).toContainEqual(key);
  }
});

test('maximum public page admits a bounded 200-candidate capture', () => {
  const compile = (size: number, pageSize: number) =>
    compilePublicFilterConsumerCapture(
      { sort: 'name', size, pageSize, filterDocument: undefined, text: undefined },
      { release: bundledRelease, digest: bundledDigest },
    );
  expect(compile(200, 100).capture.size).toBe(200);
  expect(() => compile(201, 100)).toThrow(RangeError);
  expect(compile(100, 1).capture.size).toBe(100);
  expect(() => compile(101, 1)).toThrow(RangeError);
});

test('negative qualified alternatives retain qualifier keys independently of containing overflow properties', () => {
  const property = (name: string, qualifiers: string[] = []) => ({
    iri: `https://example.test/${name}`,
    labels: { en: name },
    mappings: [],
    datatype: 'wikibase-item' as const,
    multivalued: true,
    qualifiers,
    value: {},
  });
  const release: Release = {
    format: RELEASE_FORMAT,
    catalogue: { id: 'qualified', version: '1' },
    generator: { name: 'fixture', version: '1' },
    prefixes: {},
    types: {
      'schema:Book': {
        iri: 'https://schema.org/Book',
        labels: { en: 'Book' },
        mappings: [],
        bases: [],
        properties: ['schema:author'],
        facets: ['schema:author'],
      },
    },
    properties: {
      'schema:author': property('author', ['rezics:role']),
      'rezics:role': property('role'),
    },
  };
  const id = '018f0000-0000-7000-8000-00a000000009';
  const meaning = { release, digest: releaseDigest(release) };
  const compiled = compilePublicFilterConsumerCapture(
    {
      filterDocument: {
        or: [
          { type: { in: ['schema:Book'] } },
          {
            not: {
              statement: {
                property: 'schema:author',
                in: [id],
                qualifiers: [{ property: 'rezics:role', in: [id] }],
              },
            },
          },
        ],
      },
      text: parseText('novel -secret'),
      sort: 'collections',
      size: 20,
    },
    meaning,
  );
  expect(compiled.dependencyKeys).toContainEqual({ kind: 'property', property: 'rezics:role' });
  expect(compiled.dependencyKeys).toContainEqual({ kind: 'property', property: 'schema:author' });
  expect(compiled.dependencyKeys).toContainEqual({ kind: 'type' });
  for (const order of ['id', 'name', 'relevance', 'collections'] as const)
    expect(compiled.dependencyKeys).toContainEqual({ kind: 'order', order });
  expect(compiled.filterLeaves.find((leaf) => leaf.facet === 'statement')?.negated).toBe(true);
  expect(compiled.capture.overflowProperties).toEqual(['schema:author']);
  const boundKeys = createSearchSourceBindingAdapter().deriveDependencyKeys(meaning, compiled.capture);
  for (const key of compiled.dependencyKeys) expect(boundKeys).toContainEqual(key);
});

test('only the prepared Type facet carries its purpose through ordinary Subject compilation', () => {
  const meaning = { release: bundledRelease, digest: bundledDigest };
  const filterDocument = { type: { in: ['schema:Book'] } };
  const text = parseText('library');
  const plan = { filterDocument, text, property: 'type', valueKind: 'type' as const, meaning };
  const ordinary = { filterDocument, text, sort: 'id' as const, size: 1, generation: 1 };
  const input = { ...ordinary, ...facetCapturePurpose(plan, 'prepared') };
  const compiled = compilePublicFilterConsumerCapture(input, meaning);
  const hit = compilePublicFilterConsumerCapture(ordinary, meaning);
  expect(hit.capture).not.toHaveProperty('typeFacet');
  expect(compiled.capture).toEqual({ ...hit.capture, typeFacet: true });
  expect(facetCapturePurpose(plan, 'pit')).toEqual({});
  expect(() => facetCapturePurpose({ ...plan, property: 'schema:genre' }, 'prepared')).toThrow();
  const binding = createSearchSourceBindingAdapter();
  expect(binding.deriveDependencyKeys(meaning, compiled.capture)).toEqual(
    binding.deriveDependencyKeys(meaning, hit.capture),
  );
  for (const change of [
    { size: 2 },
    { pageSize: 1 },
    { catalogueCoverage: true as const, filterDocument: undefined, text: undefined },
    { bookTypeList: true as const },
  ]) {
    const altered = { ...input, ...change };
    expect(() => compilePublicFilterConsumerCapture(altered, meaning)).toThrow();
    expect(() => binding.deriveDependencyKeys(meaning, altered)).toThrow();
  }
});

test('a prepared statement population is tied to the requested released operand and never a hit or publication plan', () => {
  const meaning = { release: bundledRelease, digest: bundledDigest };
  const input = {
    sort: 'name' as const,
    size: 1,
    filterDocument: { type: { in: ['schema:Book'] } },
    text: parseText('library'),
    overflowProperties: ['schema:keywords'],
    facetPopulation: 'schema:keywords',
  };
  const compiled = compilePublicFilterConsumerCapture(input, meaning);
  const catalogue = { ...input, text: undefined, generation: 1 };
  for (const property of ['schema:keywords', 'schema:genre'] as const) {
    const plan = bookFacetPlan(property, meaning);
    const active = { ...meaning, head: 1 };
    expect(bookFacetPlan(property, active)).toEqual(plan);
    const operand = { ...catalogue, facetPopulation: property, overflowProperties: [property] };
    expect(preparedBookFacet(plan)).toBe(property);
    expect(bookFacetOperand(compilePublicFilterConsumerCapture(operand, meaning).capture)).toBe(property);
    expect(preparedBookFacet({ ...plan, kinds: ['schema:Book'] })).toBeUndefined();
    expect(bookFacetOperand({ ...operand, text: input.text })).toBeUndefined();
    expect(bookFacetOperand({ ...operand, filterDocument: { type: { in: ['schema:MusicAlbum'] } } })).toBeUndefined();
    expect(bookFacetOperand({ ...operand, overflowProperties: [property, 'schema:genre'] })).toBeUndefined();
  }
  const binding = createSearchSourceBindingAdapter();
  const keys = binding.deriveDependencyKeys(meaning, compiled.capture);
  expect(compiled.capture.facetPopulation).toBe(input.facetPopulation);
  expect(keys).toContainEqual({ kind: 'property', property: input.facetPopulation });
  expect(keys).toContainEqual({ kind: 'field', field: 'labels' });
  expect(keys).toContainEqual({ kind: 'field', field: 'descriptions' });
  for (const change of [
    { size: 2 },
    { pageSize: 1 },
    { sort: 'id' as const },
    { catalogueCoverage: true as const },
    { overflowProperties: ['schema:genre'] },
    { typeFacet: true as const },
    { facetPopulation: 'type', overflowProperties: ['type'] },
    { facetPopulation: 'missing', overflowProperties: ['missing'] },
  ]) {
    const altered = { ...input, ...change };
    expect(() => compilePublicFilterConsumerCapture(altered, meaning)).toThrow();
    expect(() => binding.deriveDependencyKeys(meaning, altered)).toThrow();
  }
});

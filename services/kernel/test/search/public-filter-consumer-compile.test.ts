import { expect, test } from 'bun:test';
import { RELEASE_FORMAT, releaseDigest, type Release } from '@rezics/definitions';
import { compilePublicFilterConsumerCapture } from '../../src/search/public-filter-consumer.ts';
import { parseText } from '../../src/search/text.ts';
import { compileDiscoveryConsumerCapture } from '../../src/search/discovery-filter.ts';
import { createSearchSourceBindingAdapter } from '../../src/search/source-binding-adapter.ts';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';

test('the generation original enrolls intrinsic mixed dependencies without changing its Home query', () => {
  const meaning = { release: bundledRelease, digest: bundledDigest };
  const keys = createSearchSourceBindingAdapter().deriveDependencyKeys;
  const home = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument: { kind: { in: ['schema:Book', 'schema:BookSeries', 'bf:Instance'] } },
    text: undefined,
    sort: 'name',
    size: 41,
    pageSize: 20,
  } as const;
  const original = { ...home, populationCoverage: 'intrinsic-v1' } as const;
  const originalKeys = keys(meaning, original);
  expect(compileDiscoveryConsumerCapture(original, meaning, undefined).query).toEqual(
    compileDiscoveryConsumerCapture(home, meaning, undefined).query,
  );
  const description = { kind: 'field', field: 'descriptions' } as const;
  expect(keys(meaning, home)).not.toContainEqual(description);
  expect(originalKeys).toContainEqual(description);
  for (const sort of ['id', 'name', 'relevance'] as const) {
    const query = { ...home, sort, text: parseText('unseen | "new title"'), filterDocument: undefined };
    for (const key of keys(meaning, query)) expect(originalKeys).toContainEqual(key);
  }
  expect(originalKeys.some((key) => key.kind === 'property')).toBe(false);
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

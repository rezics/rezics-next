import { expect, test } from 'bun:test';
import { compileCurrentFilter } from '../../src/search/current-filter-plan.ts';
import type { DiscoveryConsumerCaptureInput } from '../../src/search/discovery.ts';
import { hasDispatchableRepairCoverage } from '../../src/search/public-filter-repair-coverage.ts';

test('only unrelated native statements can be unresolved during Book filter repair', () => {
  const capture: DiscoveryConsumerCaptureInput = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    sort: 'relevance',
    text: { kind: 'term', value: '海風' },
    size: 21,
    pageSize: 10,
    filterDocument: {
      and: [
        { type: { in: ['schema:Book'] } },
        { statement: { property: 'schema:keywords', in: ['tag'] } },
        { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
      ],
    },
    overflowProperties: ['schema:keywords', 'schema:wordCount'],
  };
  const scope = { capture, mixedPreparation: true, subjectPublication: false };
  const unresolved = (id: string) => ({ indexed: null, statement: { property: { id } } });
  const unrelated = unresolved('schema:illustrator');
  expect(hasDispatchableRepairCoverage([unrelated], scope)).toBe(true);
  const publication = { ...scope, capture: { ...capture, populationCoverage: 'intrinsic-v2' as const } };
  const genre = unresolved('schema:genre');
  expect(hasDispatchableRepairCoverage([genre], scope)).toBe(true);
  expect(hasDispatchableRepairCoverage([genre], publication)).toBe(false);
  expect(hasDispatchableRepairCoverage([unrelated], publication)).toBe(true);
  for (const key of [...capture.overflowProperties!, 'schema:name', 'schema:alternateName', 'schema:inLanguage']) {
    expect(hasDispatchableRepairCoverage([unrelated, unresolved(key)], scope)).toBe(false);
  }
  expect(hasDispatchableRepairCoverage([unrelated, { indexed: null }], scope)).toBe(false);
  expect(hasDispatchableRepairCoverage([unrelated], { ...scope, mixedPreparation: false })).toBe(false);
  expect(
    hasDispatchableRepairCoverage([unrelated], {
      ...scope,
      capture: { ...capture, filterDocument: { not: capture.filterDocument! } },
    }),
  ).toBe(false);
});

test('all-key Subject publication can dispatch repair while a negated predicate remains unproved', () => {
  const records = [{ indexed: null }];
  const scope = {
    capture: { filterDocument: undefined, text: undefined, sort: 'id', size: 1 },
    subjectPublication: true,
    mixedPreparation: false,
  } as const;
  expect(hasDispatchableRepairCoverage(records, scope)).toBe(true);
  expect(hasDispatchableRepairCoverage(records, { ...scope, subjectPublication: false })).toBe(false);
  const enrolled = {
    ...scope,
    capture: {
      ...scope.capture,
      catalogueCoverage: true,
      catalogueProperties: ['schema:keywords', 'schema:wordCount'] as const,
    },
  } as const;
  const unresolved = (id: string) => ({ indexed: null, statement: { property: { id } } });
  expect(hasDispatchableRepairCoverage(records, enrolled)).toBe(false);
  expect(hasDispatchableRepairCoverage([unresolved('schema:author')], enrolled)).toBe(true);
  for (const property of ['schema:keywords', 'schema:wordCount'])
    expect(hasDispatchableRepairCoverage([unresolved(property)], enrolled)).toBe(false);

  const filterDocument = {
    not: { statement: { property: 'schema:author', in: ['018f0000-0000-7000-8000-00a000000009'] } },
  };
  expect(compileCurrentFilter(filterDocument).evaluate(['not_proven'])).toBe('not_proven');
  expect(hasDispatchableRepairCoverage(records, { ...scope, capture: { ...scope.capture, filterDocument } })).toBe(
    false,
  );
});

test('complete mixed Home repair dispatches with the retained 17 unresolved projections out of 33', () => {
  const records = Array.from({ length: 33 }, (_, index) => ({
    indexed: index < 17 ? null : { property: 'schema:name', value: 'Book' },
  }));
  const filterDocument = { kind: { in: ['schema:Book', 'schema:BookSeries', 'bf:Instance'] } };
  const capture: DiscoveryConsumerCaptureInput = {
    representation: 'discovery-v1',
    comparator: 'mixed-public-v1',
    filterDocument,
    filter: {
      bool: {
        filter: [
          { terms: { kind: [...filterDocument.kind.in, 'account'] } },
          { terms: { kind: filterDocument.kind.in } },
        ],
      },
    },
    text: undefined,
    sort: 'name',
    size: 41,
    pageSize: 20,
    overflowProperties: [],
  };
  const scope = { capture, mixedPreparation: true, subjectPublication: false };
  expect(hasDispatchableRepairCoverage(records, scope)).toBe(true);
  expect(hasDispatchableRepairCoverage(records, { ...scope, mixedPreparation: false })).toBe(false);
  for (const change of [
    { filterDocument: { not: filterDocument } },
    { filterDocument: { type: { in: ['schema:Movie'] } }, sort: 'id' },
    { filterDocument: undefined, sort: 'relevance', text: { kind: 'term', value: 'CLANNAD' }, boost: 'CLANNAD' },
  ] satisfies Partial<DiscoveryConsumerCaptureInput>[]) {
    expect(hasDispatchableRepairCoverage(records, { ...scope, capture: { ...capture, ...change } })).toBe(true);
  }
  for (const change of [
    { filterDocument: { and: [filterDocument, { statement: { property: 'schema:author', in: ['author'] } }] } },
    { filterDocument: { not: { statement: { property: 'schema:author', in: ['author'] } } } },
    { text: { kind: 'term', value: 'Author' }, textField: 'credited_creator' },
  ] satisfies Partial<DiscoveryConsumerCaptureInput>[]) {
    expect(hasDispatchableRepairCoverage(records, { ...scope, capture: { ...capture, ...change } })).toBe(false);
  }
});

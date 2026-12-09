import { expect, test } from 'bun:test';
import { isDeepStrictEqual } from 'node:util';
import { bundledRelease } from '@rezics/definitions/bundled';
import { normalizeSourceStatement } from '../../src/semantic/scope-leaf-selection.ts';
import { admitWikidataValue } from '../../src/semantic/wikidata-value-admission.ts';
import { documentActions, validateIndexObservation } from '../../src/search/document.ts';
import { pendingFacts } from '../../src/search/hits.ts';
import { validateRequestSourceSnapshot } from '../../src/search/request-source-snapshot.ts';
import { subjectPartition, type IndexedSubject } from '../../src/search/source.ts';
import { holdsCurrentStatements } from '../../src/search/current-leaf.ts';
import { compileCurrentFilter } from '../../src/search/current-filter-plan.ts';
import { isPointQuantity } from '../../src/semantic/search-quantity.ts';

const property = 'schema:datePublished';
const native = (time: string, precision: number) => ({
  value: {
    type: 'value',
    content: { time, precision, calendarmodel: 'http://www.wikidata.org/entity/Q1985727' },
  },
});

test('native dates retain distinct year/month/day precision through current hit fact projection', () => {
  const dates: [string, number][] = [
    ['+2024-00-00T00:00:00Z', 9],
    ['+2024-02-00T00:00:00Z', 10],
    ['+2024-02-29T00:00:00Z', 11],
  ];
  const statements = dates.map(([time, precision]) =>
    normalizeSourceStatement(property, native(time, precision), bundledRelease.properties)!,
  );
  const subject: IndexedSubject = {
    id: '018f0000-0000-7000-8000-000000000001',
    type: 'wd:Q20631656',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [],
    aliases: [],
    descriptions: [],
    statements: [statements[0]!, statements[0]!, ...statements.slice(1)],
  };
  const partition = subjectPartition(subject.id);
  const snapshot = { partition, position: 1n, subjects: [subject] };
  validateIndexObservation(snapshot, partition, [subject.id], 1n);
  validateRequestSourceSnapshot(snapshot, partition, [subject.id]);
  expect(pendingFacts(subject, [property]).get(property)).toEqual([
    { kind: 'time', year: 2024 },
    { kind: 'time', year: 2024, month: 2 },
    { kind: 'time', year: 2024, month: 2, day: 29 },
  ]);
  for (const facet of [
    { kind: 'time', year: 2024, day: 29 },
    { kind: 'time', year: 2023, month: 2, day: 29 },
  ] as const) {
    const invalid = structuredClone(snapshot);
    invalid.subjects[0]!.statements[0]!.facet = facet;
    expect(() => validateIndexObservation(invalid, partition, [subject.id], 1n)).toThrow();
    expect(() => validateRequestSourceSnapshot(invalid, partition, [subject.id])).toThrow();
  }
});

test('unknown and invalid native time never acquires a guessed filterable year', () => {
  for (const body of [native('+2023-02-29T00:00:00Z', 11), native('+2024-01-01T00:00:00Z', 9)]) {
    const statement = normalizeSourceStatement(property, body, bundledRelease.properties);
    expect(statement?.value).toBe(body.value.content.time);
    expect(statement?.facet).toEqual({ kind: 'time-unproven' });
  }
  expect(normalizeSourceStatement(property, { value: { type: 'somevalue' } }, bundledRelease.properties)).toBeNull();
});

test('an admitted Julian date stays unproven through a negated Gregorian range', () => {
  const content = {
    ...native('+2024-02-29T00:00:00Z', 11).value.content,
    calendarmodel: 'http://www.wikidata.org/entity/Q1985786',
  };
  const admitted = admitWikidataValue({ datatype: 'time', value: content }, bundledRelease.properties[property]!);
  if (admitted.state !== 'admitted') throw new Error('Expected an admitted Julian value');
  const statement = normalizeSourceStatement(property, { value: admitted.value }, bundledRelease.properties)!;
  expect(admitted.value).toEqual({ type: 'value', content });
  expect(statement).toEqual({ property, value: content.time, facet: { kind: 'time-unproven' } });
  for (const range of [{ type: 'time' as const, gte: '2024-02-29' }, { gte: 2024 }]) {
    const filter = { statement: { property, range } };
    const positive = compileCurrentFilter(filter);
    const negated = compileCurrentFilter({ not: filter });
    const clause = positive.leaves[0]!;
    if (clause.facet !== 'statement') throw new Error('Expected statement evidence');
    const match = holdsCurrentStatements([statement], clause);
    expect(positive.evaluate([match])).toBe('not_proven');
    expect(negated.evaluate([match])).toBe('not_proven');
  }
});

test('the native BCE statement stays lexical and matches an astronomical range', () => {
  const body = native('-0001-02-00T00:00:00Z', 10);
  const value = normalizeSourceStatement(property, body, bundledRelease.properties)!;
  expect(value).toEqual({ property, value: body.value.content.time, facet: { kind: 'time', year: 0, month: 2 } });
  expect(
    holdsCurrentStatements([value], {
      facet: 'statement',
      property,
      range: { type: 'time', gte: '0000-02-29', lte: '0000-02-29' },
    }),
  ).toBe(true);
});

test('an adjusted date retains its source metadata and cannot prove either polarity of a range', () => {
  const time = native('+2024-02-29T00:00:00Z', 11);
  for (const adjustment of [{ timezone: 60 }, { before: 1 }, { after: 1 }]) {
    const content = { ...time.value.content, ...adjustment };
    const body = { value: { ...time.value, content } };
    const selected = normalizeSourceStatement(property, body, bundledRelease.properties)!;
    expect(body.value.content).toEqual({ ...time.value.content, ...adjustment });
    expect(selected).toEqual({ property, value: content.time, facet: { kind: 'time-unproven' } });
    for (const range of [{ type: 'time' as const, gte: '2024-02-29' }, { gte: 2024 }])
      expect(holdsCurrentStatements([selected], { facet: 'statement', property, range })).toBe('not_proven');
  }
});

test('exact point quantities survive double aliases in current proof and result values', () => {
  const measure = 'ex:measure';
  const properties = { [measure]: { datatype: 'quantity' } } as const;
  const nativeQuantity = (amount: string, bounds?: { lowerBound: string; upperBound: string }) => ({
    type: 'value',
    content: { amount, unit: '1', ...bounds },
  });
  const values = [
    nativeQuantity('+0.99999999999999999'),
    nativeQuantity('+1.00000000000000001'),
    nativeQuantity('+1', { lowerBound: '+0.5', upperBound: '+1.5' }),
    nativeQuantity('+1.00', { lowerBound: '+1.0', upperBound: '+1' }),
  ].map((value) => normalizeSourceStatement(measure, { value }, properties)!);
  const filter = {
    statement: { property: measure, range: { type: 'quantity' as const, unit: '1', gte: '1', lte: '1' } },
  };
  const positive = compileCurrentFilter(filter);
  const negative = compileCurrentFilter({ not: filter });
  const clause = positive.leaves[0]!;
  if (clause.facet !== 'statement') throw new Error('Expected statement');

  for (const value of values.slice(0, 2)) {
    expect(value.facet).toEqual({ kind: 'quantity', amount: value.value.slice(1), unit: '1' });
    const match = holdsCurrentStatements([value], clause);
    expect(positive.evaluate([match])).toBe(false);
    expect(negative.evaluate([match])).toBe(true);
    expect(
      holdsCurrentStatements([value], {
        ...clause,
        range: { ...filter.statement.range, gte: value.value, lte: value.value },
      }),
    ).toBe(true);
    expect(holdsCurrentStatements([value], { ...clause, range: { unit: '1', gte: 1, lte: 1 } })).toBe('not_proven');
  }
  expect(values[2]!.facet).toEqual({ kind: 'quantity-unproven', unit: '1' });
  const unknown = holdsCurrentStatements([values[2]!], clause);
  expect(positive.evaluate([unknown])).toBe('not_proven');
  expect(negative.evaluate([unknown])).toBe('not_proven');
  expect(holdsCurrentStatements(values, clause)).toBe(true);
  expect(negative.evaluate([true])).toBe(false);
  const subject: IndexedSubject = {
    id: '018f0000-0000-7000-8000-000000000001',
    type: 'wd:Q20631656',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [],
    aliases: [],
    descriptions: [],
    statements: values,
  };
  const partition = subjectPartition(subject.id);
  const snapshot = { partition, position: 1n, subjects: [subject] };
  validateIndexObservation(snapshot, partition, [subject.id], 1n);
  validateRequestSourceSnapshot(snapshot, partition, [subject.id]);
  const action = documentActions(snapshot, [subject.id])[0];
  expect(action?.op === 'index' && action.document.facts).toEqual([
    { property: measure, amount: 1, unit: '1', qualifiers: [] },
  ]);
  expect(pendingFacts(subject, [measure]).get(measure)).toEqual([
    { kind: 'quantity', amount: '0.99999999999999999', unit: '1' },
    { kind: 'quantity', amount: '1.00000000000000001', unit: '1' },
    { kind: 'quantity', amount: '1', unit: '1' },
  ]);
});

test('signed word-count zero keeps its source text and its numeric facet survives Search JSON', () => {
  const property = 'schema:wordCount';
  for (const amount of ['+0', '-0']) {
    const body = { value: { type: 'value', content: { amount, unit: '1' } } };
    const statement = normalizeSourceStatement(property, body, bundledRelease.properties)!;
    expect(statement.value).toBe(amount);
    expect(isDeepStrictEqual(JSON.parse(JSON.stringify(statement.facet)), statement.facet)).toBe(true);
    expect(statement.facet).toEqual({ kind: 'quantity', amount: '0', indexedAmount: 0, unit: '1' });
    expect(
      holdsCurrentStatements([statement], { facet: 'statement', property, range: { unit: '1', gte: 0, lte: 0 } }),
    ).toBe(true);
  }
});

test('exact quantity qualifiers preserve same-statement proof and non-point uncertainty', () => {
  const property = 'ex:code';
  const qualifier = 'ex:measure';
  const properties = {
    [property]: { datatype: 'string' as const, qualifiers: [qualifier] },
    [qualifier]: { datatype: 'quantity' as const, units: ['1'] },
  };
  const statement = normalizeSourceStatement(
    property,
    {
      value: { type: 'value', content: 'accepted' },
      qualifiers: [
        { property: qualifier, value: { type: 'value', content: { amount: '1.0000000000000001', unit: '1' } } },
      ],
    },
    properties,
  )!;
  const filter = {
    statement: {
      property,
      in: ['accepted'],
      qualifiers: [{ property: qualifier, range: { type: 'quantity' as const, unit: '1', gte: '1.0000000000000001' } }],
    },
  };
  const negative = compileCurrentFilter({ not: filter });
  const clause = negative.leaves[0]!;
  if (clause.facet !== 'statement') throw new Error('Expected statement');

  expect(negative.evaluate([holdsCurrentStatements([statement], clause)])).toBe(false);
  const uncertain = {
    ...statement,
    qualifiers: [{ property: qualifier, value: '+1', facet: { kind: 'quantity-unproven' as const, unit: '1' } }],
  };
  expect(negative.evaluate([holdsCurrentStatements([uncertain], clause)])).toBe('not_proven');
  expect(negative.evaluate([holdsCurrentStatements([{ ...statement, value: 'other' }], clause)])).toBe(true);
  expect(
    holdsCurrentStatements([statement], {
      ...clause,
      qualifiers: [{ property: qualifier, range: { type: 'quantity', unit: '2', gte: '1' } }],
    }),
  ).toBe(false);
});

test('raw Work Context amounts keep exact decimal strings only for point quantities', () => {
  const amount = '+1.0000000000000001';
  expect(isPointQuantity(amount, {})).toBe(true);
  expect(isPointQuantity(amount, { lowerBound: amount + '0', upperBound: amount })).toBe(true);
  expect(isPointQuantity(amount, { lowerBound: '+1', upperBound: '+1.5' })).toBe(false);
});

test('precise compilation needs active physical identity and complete unique population in every pool', async () => {
  const { calendarFormatForReadyGeneration, calendarIndexDefinition, CALENDAR_INDEX_FORMAT } =
    await import('../../src/search/release-search-calendar.ts');
  const definition = calendarIndexDefinition({
    mappings: {
      _meta: { index_format: 1 },
      properties: { facts: { type: 'nested', properties: {} } },
    },
  });
  const mappings = definition.mappings;
  const physical = { generation: 4, incarnation: 'inc-4', indexUuid: 'uuid-4' };
  const requiredPartitionsByPool = { subject: [0, 1], work: [0] };
  const population = { ...physical, partitionsByPool: { subject: [1, 0], work: [0] } };
  const ready = { mappings, physical, active: physical, population, requiredPartitionsByPool };

  expect(calendarFormatForReadyGeneration(ready)).toBe(CALENDAR_INDEX_FORMAT);
  expect(
    calendarFormatForReadyGeneration({ ...ready, active: { ...physical, indexUuid: 'replaced' } }),
  ).toBeUndefined();
  expect(
    calendarFormatForReadyGeneration({ ...ready, population: { ...population, incarnation: 'stale-incarnation' } }),
  ).toBeUndefined();
  expect(
    calendarFormatForReadyGeneration({
      ...ready,
      population: { ...population, partitionsByPool: { subject: [0], work: [0] } },
    }),
  ).toBeUndefined();
  expect(
    calendarFormatForReadyGeneration({
      ...ready,
      population: { ...population, partitionsByPool: { subject: [0, 0], work: [0] } },
    }),
  ).toBeUndefined();
  expect(calendarFormatForReadyGeneration({ ...ready, mappings: {} })).toBeUndefined();
});

import { expect, test } from 'bun:test';
import {
  compilePublicSuggestion,
  validatePublicSuggestionInput,
  mandatorySuggestionTypes,
} from '../../src/search/public-suggestion-input.ts';
import type { PublicSuggestionCaptureInput } from '../../src/search/public-filter-consumer-contract.ts';

const input = (prefix: string, size = 20): PublicSuggestionCaptureInput => ({
  purpose: 'suggest',
  prefix,
  size,
  filterDocument: undefined,
  text: undefined,
});

test('prefix capture keeps search_as_you_type semantics for partial tokens and literal punctuation', () => {
  for (const prefix of ['encyclop', 'two wor', 'a OR b*', '中文', '😀'.repeat(64)]) {
    expect(compilePublicSuggestion(input(prefix))).toEqual({
      multi_match: {
        query: prefix,
        type: 'bool_prefix',
        fields: ['names.typeahead', 'names.typeahead._2gram', 'names.typeahead._3gram'],
      },
    });
  }
  expect(() => validatePublicSuggestionInput(input('x', 1))).not.toThrow();
  expect(() => validatePublicSuggestionInput(input('x', 50))).not.toThrow();
});

test('prefix capture rejects caller DSL, text coercion, continuation and out-of-bound work', () => {
  for (const prefix of ['', 'x'.repeat(65), '😀'.repeat(65)])
    expect(() => validatePublicSuggestionInput(input(prefix))).toThrow();
  for (const size of [0, 51, 1.5, NaN, Infinity])
    expect(() => validatePublicSuggestionInput(input('x', size))).toThrow();
  // Additional properties reject even when passed by a structurally compatible caller.
  for (const extra of [{ query: { match_all: {} } }, { after: ['x'] }, { sort: 'name' }])
    expect(() => validatePublicSuggestionInput({ ...input('x'), ...extra })).toThrow();
});

test('only a distinct supported Type selection qualifies the canonical prefix before ranking', () => {
  const plan = input('Kep', 17);
  const types = ['schema:BookSeries', 'bf:Instance'];
  expect(compilePublicSuggestion({ ...plan, catalogueTypes: types })).toEqual({
    bool: { must: compilePublicSuggestion(plan), filter: { terms: { type: types } } },
  });
  for (const catalogueTypes of [['schema:Organization'], ['schema:Book', 'schema:Book']])
    expect(() => compilePublicSuggestion({ ...plan, catalogueTypes })).toThrow();
});

test('a current owner predicate and Type intersect, while optional or negative types never prune candidates', () => {
  const series = { type: { in: ['schema:BookSeries'] } };
  const book = { type: { in: ['schema:Book'] } };
  const person = { type: { in: ['schema:Person'] } };
  const resource = { owner: { presence: true as const } };
  expect(mandatorySuggestionTypes({ and: [resource, series] })).toEqual(series.type.in);
  expect(
    mandatorySuggestionTypes({ and: [{ realm: { id: '018f0000-0000-7000-8000-00a000000001' } }, series] }),
  ).toEqual(series.type.in);
  expect(mandatorySuggestionTypes({ and: [resource, person] })).toEqual(person.type.in);
  expect(mandatorySuggestionTypes({ and: [resource, { or: [series, book] }] })).toBeUndefined();
  expect(mandatorySuggestionTypes({ and: [resource, { not: series }] })).toBeUndefined();
  expect(() => compilePublicSuggestion({ ...input('Kep', 17), pageSize: 7 })).toThrow();
  const catalogueTypes = mandatorySuggestionTypes({ and: [resource, series, book] });
  expect(catalogueTypes).toEqual([]);
  expect(compilePublicSuggestion({ ...input('Kep', 17), catalogueTypes: catalogueTypes! })).toEqual({ match_none: {} });
});

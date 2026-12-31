import { expect, test } from 'bun:test';
import { validateFilter, workEditionSelection } from '@rezics/filter';
import { bundledRelease } from '../src/bundled.ts';

test('book works and editions register their browse and reverse-lookup facets', () => {
  const { types } = bundledRelease;
  expect(types['schema:Book']!.facets).toEqual(
    expect.arrayContaining(['schema:author', 'schema:genre', 'schema:keywords', 'wdt:P179', 'schema:datePublished']),
  );
  expect(types['bf:Instance']!.facets).toEqual(
    expect.arrayContaining(['schema:author', 'schema:translator', 'schema:numberOfPages']),
  );
  // Distribution format comes from the shared relation, beyond the default card fields.
  const selection = {
    and: [
      { type: { in: ['bf:Instance'] } },
      { statement: { property: 'schema:exampleOfWork', in: ['0193cb00-0001-7000-8000-000000000001'] } },
      { statement: { property: 'schema:inLanguage', in: ['ja'] } },
      { statement: { property: 'schema:publisher', in: ['0193cb00-0001-7000-8000-000000000002'] } },
      { statement: { property: 'wdt:P437', in: ['0193cb00-0001-7000-8000-000000000003'] } },
      { statement: { property: 'schema:datePublished', range: { gte: 2024, lte: 2024 } } },
    ],
  } as const;
  expect(validateFilter(selection, bundledRelease)).toEqual([]);
  expect(workEditionSelection(selection)).toBe(true);
});

test('recipes register their browse and reverse-lookup facets', () => {
  expect(bundledRelease.types['schema:Recipe']!.facets).toEqual(
    expect.arrayContaining([
      'schema:author',
      'schema:keywords',
      'schema:datePublished',
      'schema:cookTime',
      'schema:recipeYield',
    ]),
  );
});

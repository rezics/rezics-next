import { expect, test } from 'bun:test';
import { cookingList, portionText } from '../src/features/catalogue/recipe-portions';
import { recipeCookingExample, recipeFixture } from '../src/kernel/fake/recipe-editor';

test('a serving preview preserves small amounts, one-sided limits and recurring fractions without rounding', () => {
  const unit = 'http://www.wikidata.org/entity/Q41803';
  expect(portionText({ amount: '+0.00000125', upperBound: '+0.00000126', unit }, 'g', '1', '2')).toBe(
    '0.000000625 (≤ 0.00000063) g',
  );
  expect(portionText({ amount: '+2.50', lowerBound: '+0.5', unit }, 'g', '5', '3')).toBe('4 1/6 (≥ 5/6) g');
});

test('a partial material reading cannot supply hidden amounts, guessed units or an uncertain serving base', async () => {
  const fixture = recipeFixture();
  const item = recipeCookingExample(fixture, 'measured');
  const created = await fixture.transport.create({ item, key: crypto.randomUUID() });
  expect(created.ok).toBe(true);
  const read = await fixture.corrections.load();
  if (!read.ok || !read.public) throw new Error('Expected a current recipe');
  const { statements, relationCounts } = read.public.subject;
  const materials = statements['wdt:P186']!;
  const measure = materials[0]!.qualifiers.find((part) => part.property.id === 'wdt:P1114')!;
  const yieldRow = statements['schema:recipeYield']![0]!;
  const initial = cookingList(read, read.public, 'en')!;
  expect(initial.base).toBe('3');
  expect(initial.rows.map(({ scalable }) => scalable?.unit)).toEqual(['g', '', 'g', undefined, undefined]);
  relationCounts['wdt:P186'] = 13;
  materials[0]!.qualifiers.push({
    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+1', unit: '1' } },
  });
  materials[1]!.qualifiers.push(structuredClone(measure));
  yieldRow.value = { type: 'value', content: { amount: '+3', lowerBound: '+2', unit: '1' } };
  const partial = cookingList(read, read.public, 'en')!;
  expect(partial.partial).toBe(true);
  expect(partial.rows.map(({ row }) => row.id)).toEqual(materials.slice(1).map((row) => row.id));
  expect(partial.rows[0]!.scalable).toBeUndefined();
  expect(partial.rows[1]!.scalable?.unit).toBe('g');
  expect(partial.base).toBeUndefined();
});

import { expect, test } from 'bun:test';
import {
  ingredientWindow,
  withRecipeMaterials,
  type MaterialPage,
  type MaterialWindow,
} from '../src/features/catalogue/recipe-materials';
import { cookingList, portionText } from '../src/features/catalogue/recipe-portions';
import { shoppingDish } from '../src/features/catalogue/recipe-shopping';
import { includeOmitted, omittedIngredients } from '../src/features/catalogue/recipe-shopping-omissions';
import { emptyVersions } from '../src/features/catalogue/recipe-versions';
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

test('a thirteenth occurrence can be purchased across a sparse page without inventing a total', async () => {
  const fixture = recipeFixture();
  await fixture.transport.create({ item: recipeCookingExample(fixture, 'measured'), key: crypto.randomUUID() });
  const read = await fixture.corrections.load();
  if (!read.ok || !read.public) throw new Error('Expected a current recipe');
  const recipe = read.public;
  const material = recipe.subject.statements['wdt:P186']![0]!;
  const rows = Array.from({ length: 13 }, () => ({ ...material, id: crypto.randomUUID() }));
  const preview = rows.slice(0, 12);
  recipe.subject.statements['wdt:P186'] = preview;
  recipe.subject.relationCounts['wdt:P186'] = 12;
  expect(cookingList(read, recipe, 'en')!.partial).toBe(false);
  delete recipe.subject.relationCounts['wdt:P186'];
  const dish = (visit: ReturnType<typeof withRecipeMaterials>) => {
    const list = cookingList(visit, visit.public!, 'en')!;
    return shoppingDish({ recipe: visit.public!, list, servings: list.base, locale: 'en', versions: emptyVersions() });
  };
  const saved = dish(read);
  expect(saved.partial).toBe(true);
  saved.lines[0]!.bought = true;
  const page: MaterialPage = { rows: preview, related: recipe.related, next: 'middle', caughtUp: true };
  const start = ingredientWindow(recipe, page)!;
  expect(ingredientWindow(recipe, { ...page, rows: [] }, start)).toBeUndefined();
  const sparse = ingredientWindow(recipe, { ...page, rows: [], next: 'last' }, start)!;
  const last = ingredientWindow(recipe, { ...page, rows: rows.slice(12), next: null }, sparse)!;
  const expanded = dish(withRecipeMaterials(read, last.selection));
  expect(expanded.lines.map((row) => row.statement)).toEqual(rows.map((row) => row.id));
  expect(expanded.partial).toBe(true);
  const add = new Set([rows[12]!.id]);
  expect(includeOmitted([saved], expanded, add)).toMatchObject([{ partial: true }]);

  const exact = { ...page, rows, next: null, exact: 13 };
  expect(ingredientWindow(recipe, { ...exact, caughtUp: false })!.selection.complete).toBe(false);
  expect(ingredientWindow(recipe, { ...exact, skipped: true })!.selection.complete).toBe(false);
  const complete = dish(withRecipeMaterials(read, ingredientWindow(recipe, exact)!.selection));
  const updated = includeOmitted([saved], complete, add);
  if (!Array.isArray(updated)) throw new Error('Expected matching shopping uses');
  expect(updated[0]!.partial).toBe(false);
  expect(updated[0]!.lines[0]!.bought).toBe(true);
  expect(updated[0]!.lines[12]!).toMatchObject({ statement: rows[12]!.id, bought: false });
  saved.lines[0]!.details = 'Different preparation';
  expect(omittedIngredients(complete, saved)).toBe('changed');
});

test('the per-dish bound still permits reaching the next ingredient without treating it as a complete meal', async () => {
  const fixture = recipeFixture();
  await fixture.transport.create({ item: recipeCookingExample(fixture, 'measured'), key: crypto.randomUUID() });
  const read = await fixture.corrections.load();
  if (!read.ok || !read.public) throw new Error('Expected a current recipe');
  const recipe = read.public;
  const material = recipe.subject.statements['wdt:P186']![0]!;
  let visit: MaterialWindow | undefined;
  for (let i = 1; i <= 16; i++) {
    const rows = Array.from({ length: 32 }, () => ({ ...material, id: crypto.randomUUID() }));
    visit = ingredientWindow(recipe, { rows, related: recipe.related, next: String(i), caughtUp: true }, visit);
  }
  expect(visit!.selection.rows).toHaveLength(512);
  const rows = [{ ...material, id: crypto.randomUUID() }];
  const later = ingredientWindow(recipe, { rows, related: recipe.related, next: null, caughtUp: true }, visit)!;
  expect(later.independent).toBe(true);
  const choice = withRecipeMaterials(read, later.selection);
  const list = cookingList(choice, choice.public!, 'en')!;
  expect(list.rows.map((entry) => entry.row.id)).toEqual([rows[0]!.id]);
  expect(list.partial).toBe(true);
});

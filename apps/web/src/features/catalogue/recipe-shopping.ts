import { pickText } from '@rezics/composition';
import * as v from 'valibot';
import { m } from '../../paraglide/messages.js';
import { quantityPresentation } from '../../subject/quantity-presentation';
import { adjustedAmount, ingredientWording, validServings, type Side, type VersionInput } from './recipe-versions';

// A private snapshot of displayed text. A file never supplies links, edits or inputs to scaling.
const bytes = 1024 * 1024;
const id = v.pipe(v.string(), v.uuid(), v.toLowerCase());
const text = v.pipe(v.string(), v.maxLength(16384));
const label = v.pipe(
  v.string(),
  v.maxLength(16384),
  v.check((value) => !!value.trim()),
);
const count = v.nullable(v.pipe(v.string(), v.check(validServings)));
const line = v.strictObject({
  statement: id,
  position: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(512)),
  name: label,
  details: text,
  original: text,
  units: v.array(text),
  amount: text,
  bought: v.boolean(),
});
const dish = v.strictObject({
  recipe: id,
  revision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
  title: label,
  version: v.pipe(v.string(), v.maxLength(84)),
  servings: count,
  base: count,
  partial: v.boolean(),
  lines: v.pipe(
    v.array(line),
    v.minLength(1),
    v.maxLength(512),
    v.check(
      (rows) =>
        new Set(rows.map((row) => row.statement)).size === rows.length &&
        rows.every((row, i) => i === 0 || row.position > rows[i - 1]!.position),
    ),
  ),
});
const shoppingFile = v.strictObject({
  format: v.literal('rezics-shopping-list'),
  version: v.literal(1),
  dishes: v.pipe(
    v.array(dish),
    v.minLength(1),
    v.maxLength(8),
    v.check(
      (items) =>
        new Set(items.map((item) => item.recipe)).size === items.length &&
        items.reduce((sum, item) => sum + item.lines.length, 0) <= 1024,
    ),
  ),
});
export type Dish = v.InferOutput<typeof dish>;

export function shoppingDish({ recipe, list, versions, servings, locale }: VersionInput, active?: Side): Dish {
  const o = { locale: locale as never };
  const unavailable = m.candidate_value_unavailable({}, o);
  const family = active && versions[active];
  return {
    recipe: recipe.subject.id,
    revision: recipe.subject.revision,
    title: pickText(recipe.subject.labels, locale).text || recipe.subject.id,
    version: active ? [active, versions[active].name].filter(Boolean).join(' · ') : '',
    servings: servings ?? null,
    base: list.base ?? null,
    partial: list.partial,
    lines: list.rows.map((entry, index) => {
      const { row, scalable } = entry;
      let name = ingredientWording(row, recipe, locale);
      const details: string[] = [];
      const quantities: string[] = [];
      const units: string[] = [];
      for (const part of row.qualifiers) {
        if (['rezics:listSection', 'rezics:note', 'wdt:P1932'].includes(part.property.id)) {
          const wording = ingredientWording(part, recipe, locale);
          // Unresolved materials can still carry their author's exact wording.
          if (!name && row.value.type === 'somevalue' && part.property.id === 'wdt:P1932') name = wording;
          else details.push(wording || unavailable);
        }
        if (part.property.id !== 'wdt:P1114') continue;
        const value = part.value.type === 'value' && part.value.content;
        const q = quantityPresentation(value, recipe.related, locale);
        if (!q || !value || typeof value !== 'object' || !('unit' in value) || typeof value.unit !== 'string') {
          quantities.push(unavailable);
          continue;
        }
        units.push(value.unit);
        quantities.push(
          [q.numbers, q.unitLabel ?? m.quantity_unit_unavailable({}, o) + ' (' + value.unit + ')']
            .filter(Boolean)
            .join(' '),
        );
      }
      const adjusted =
        servings && list.base && scalable && (servings !== list.base || family?.amounts[row.id])
          ? adjustedAmount(entry, family, servings, list.base)
          : undefined;
      return {
        statement: row.id,
        position: index + 1,
        name: name?.trim() ? name : '',
        details: details.join(' · '),
        original: quantities.join(' / '),
        units,
        amount: adjusted ?? '',
        bought: false,
      };
    }),
  };
}

export function shoppingBlob(dishes: Dish[]) {
  return new Blob([JSON.stringify({ format: 'rezics-shopping-list', version: 1, dishes })], {
    type: 'application/json',
  });
}

export async function openShopping(file: File) {
  if (file.size > bytes) throw new Error('Oversized shopping list');
  const json = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  return v.parse(shoppingFile, JSON.parse(json), { abortEarly: true }).dishes;
}

// Validate the entire result before accepting a change so it can always be reopened.
export function combineShopping(current: Dish[], additions: Dish[]): Dish[] | { duplicate: Dish } | 'limit' {
  const duplicate = current.find((item) => additions.some((other) => other.recipe === item.recipe));
  if (duplicate) return { duplicate };
  const dishes = [...current, ...additions];
  const result = v.safeParse(shoppingFile, { format: 'rezics-shopping-list', version: 1, dishes });
  // Each undone check changes JSON true to false, one additional byte.
  const checked = dishes.reduce((sum, item) => sum + item.lines.filter((row) => row.bought).length, 0);
  if (!result.success || shoppingBlob(dishes).size + checked > bytes) return 'limit';
  return result.output.dishes;
}

export function dishLabel(item: Dish, locale: string) {
  const o = { locale: locale as never };
  return [item.title, item.version, item.servings && m.recipe_cook_servings({}, o) + ' ' + item.servings]
    .filter(Boolean)
    .join(' · ');
}

export function shoppingText(dishes: Dish[], locale: string) {
  const o = { locale: locale as never };
  const lines = [m.recipe_shop_title({}, o)];
  for (const item of dishes) {
    lines.push(
      '',
      dishLabel(item, locale),
      item.recipe + ' · ' + m.recipe_adapt_revision({ revision: item.revision }, o),
    );
    if (item.base) lines.push(m.recipe_cook_base({ count: item.base }, o));
    if (item.partial) lines.push(m.recipe_cook_partial({}, o));
    for (const row of item.lines) {
      const amount =
        row.amount ||
        [row.original, item.servings !== item.base && m.recipe_cook_original({}, o)].filter(Boolean).join(' · ');
      lines.push(
        [row.bought ? '[x]' : '[ ]', '#' + row.position, row.name, row.details, amount].filter(Boolean).join(' '),
      );
      if (row.amount) lines.push('    ' + m.recipe_cook_original({}, o) + ' · ' + row.original);
    }
  }
  return lines.join('\n') + '\n';
}

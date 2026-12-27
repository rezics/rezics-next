import { pickText } from '@rezics/composition';
import * as v from 'valibot';
import { m } from '../../paraglide/messages.js';
import { quantityPresentation, unitSymbols } from '../../subject/quantity-presentation';
import { portionText, proportionalUnits } from './recipe-portions';
import { ingredientWording, validAmount, validServings, type Side, type VersionInput } from './recipe-versions';

// Only native quantities and explicit personal choices enter shopping arithmetic. The file
// cannot update the cooking checklist, resolve an identity or supply an executable link.
const bytes = 1024 * 1024;
const id = v.pipe(v.string(), v.uuid(), v.toLowerCase());
const text = v.pipe(v.string(), v.maxLength(16384));
const label = v.pipe(
  text,
  v.check((value) => !!value.trim()),
);
const count = v.nullable(v.pipe(v.string(), v.check(validServings)));
const quantity = v.pipe(
  v.strictObject({
    unit: v.string(),
    amount: v.string(),
    lowerBound: v.exactOptional(v.string()),
    upperBound: v.exactOptional(v.string()),
  }),
  v.check(
    (value) =>
      proportionalUnits.has(value.unit) &&
      !!quantityPresentation(value, {}, 'en') &&
      ![value.amount, value.lowerBound, value.upperBound].some((n) => n?.startsWith('-')),
  ),
);
const measure = v.variant('kind', [
  v.strictObject({ kind: v.literal('fixed'), original: text, units: v.array(text) }),
  v.strictObject({
    kind: v.literal('measured'),
    source: quantity,
    personal: v.nullable(v.pipe(v.string(), v.check(validAmount))),
  }),
]);
const line = v.strictObject({
  statement: id,
  position: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(512)),
  name: label,
  details: text,
  measure,
  group: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(512)),
  bought: v.boolean(),
});
export type ShoppingLine = v.InferOutput<typeof line>;
const dish = v.pipe(
  v.strictObject({
    recipe: id,
    revision: v.pipe(v.number(), v.safeInteger(), v.minValue(0)),
    title: label,
    side: v.picklist(['', 'A', 'B']),
    version: v.pipe(v.string(), v.maxLength(80)),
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
  }),
  v.check(
    (item) =>
      (item.base === null) === (item.servings === null) &&
      (!!item.side || !item.version) &&
      item.lines.every((row) => row.measure.kind === 'fixed' || !row.measure.personal || !!(item.side && item.base)),
  ),
);
export type Dish = v.InferOutput<typeof dish>;
export const dishKey = (item: Dish) => item.recipe + item.side;

export function exactUnit({ measure }: ShoppingLine) {
  if (measure.kind === 'fixed') return;
  const { source, personal } = measure;
  if (!personal && (source.lowerBound || source.upperBound || !/[1-9]/.test(source.amount))) return;
  return source.unit;
}

export function chosenQuantity(measure: Extract<ShoppingLine['measure'], { kind: 'measured' }>) {
  return measure.personal
    ? { amount: '+' + measure.personal.replace(',', '.'), unit: measure.source.unit }
    : measure.source;
}

export function displayMeasure(item: Dish, { measure }: ShoppingLine) {
  if (measure.kind === 'fixed') return { original: measure.original, amount: '' };
  const source = measure.source;
  const unit = unitSymbols[source.unit] ?? '';
  const original = [quantityPresentation(source, {}, 'en')!.numbers, unit].filter(Boolean).join(' ');
  const amount =
    item.base && item.servings && (measure.personal || item.base !== item.servings)
      ? portionText(chosenQuantity(measure), unit, item.servings, item.base)
      : '';
  return { original, amount };
}

function validGroups(items: Dish[]) {
  const groups = new Map<number, { unit: string; bought: boolean; size: number }>();
  for (const item of items)
    for (const row of item.lines) {
      if (!row.group) continue;
      const unit = exactUnit(row);
      if (!unit) return false;
      const prior = groups.get(row.group);
      if (!prior) groups.set(row.group, { unit, bought: row.bought, size: 1 });
      else if (prior.unit !== unit || prior.bought !== row.bought) return false;
      else prior.size++;
    }
  return [...groups.values()].every((group) => group.size > 1);
}
const shoppingFile = v.strictObject({
  format: v.literal('rezics-shopping-list'),
  version: v.literal(2),
  dishes: v.pipe(
    v.array(dish),
    v.minLength(1),
    v.maxLength(8),
    v.check(
      (items) =>
        new Set(items.map(dishKey)).size === items.length &&
        items.reduce((sum, item) => sum + item.lines.length, 0) <= 1024 &&
        validGroups(items),
    ),
  ),
});
export function shoppingDish({ recipe, list, versions, servings, locale }: VersionInput, active?: Side): Dish {
  const o = { locale: locale as never };
  const unavailable = m.candidate_value_unavailable({}, o);
  const family = active && versions[active];
  return {
    recipe: recipe.subject.id,
    revision: recipe.subject.revision,
    title: pickText(recipe.subject.labels, locale).text || recipe.subject.id,
    side: active ?? '',
    version: family?.name ?? '',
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
      return {
        statement: row.id,
        position: index + 1,
        name: name?.trim() ? name : '',
        details: details.join(' · '),
        measure: scalable
          ? { kind: 'measured', source: scalable.value, personal: family?.amounts[row.id] || null }
          : { kind: 'fixed', original: quantities.join(' / '), units },
        group: 0,
        bought: false,
      };
    }),
  };
}

export function shoppingBlob(dishes: Dish[]) {
  return new Blob([JSON.stringify({ format: 'rezics-shopping-list', version: 2, dishes })], {
    type: 'application/json',
  });
}

export async function openShopping(file: File) {
  if (file.size > bytes) throw new Error('Oversized shopping list');
  const json = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  return v.parse(shoppingFile, JSON.parse(json), { abortEarly: true }).dishes;
}

function groupCount(items: Dish[]) {
  return new Set(items.flatMap((item) => item.lines.map((row) => row.group)).filter(Boolean)).size;
}
function renumber(items: Dish[], offset = 0) {
  const numbers = new Map<number, number>();
  return items.map((item) => ({
    ...item,
    lines: item.lines.map((row) => {
      if (!row.group) return row;
      if (!numbers.has(row.group)) numbers.set(row.group, offset + numbers.size + 1);
      return { ...row, group: numbers.get(row.group)! };
    }),
  }));
}

// Validate the entire result before accepting a change so it can always be reopened.
export function combineShopping(current: Dish[], additions: Dish[]): Dish[] | { duplicate: Dish } | 'limit' {
  const duplicate = current.find((item) => additions.some((other) => dishKey(other) === dishKey(item)));
  if (duplicate) return { duplicate };
  // Group numbers are private to one list. Never join two files by matching numbers.
  const dishes = [...renumber(current), ...renumber(additions, groupCount(current))];
  const result = v.safeParse(shoppingFile, { format: 'rezics-shopping-list', version: 2, dishes });
  // Each undone check changes JSON true to false, one additional byte.
  const checked = dishes.reduce((sum, item) => sum + item.lines.filter((row) => row.bought).length, 0);
  if (!result.success || shoppingBlob(dishes).size + checked > bytes) return 'limit';
  return result.output.dishes;
}

export function dishLabel(item: Dish, locale: string) {
  const o = { locale: locale as never };
  return [item.title, item.side, item.version, item.servings && m.recipe_cook_servings({}, o) + ' ' + item.servings]
    .filter(Boolean)
    .join(' · ');
}

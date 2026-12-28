import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import { quantityPresentation } from '../../subject/quantity-presentation';
import type { Snak } from '../pages/shared';
import type { RecipeRead } from './recipe-editor';
import { materialPreviewComplete, materialProperty, visibleIngredient } from './recipe-materials';

type Read = Extract<RecipeRead, { ok: true }>;
type Quantity = { amount: string; unit: string; lowerBound?: string; upperBound?: string };

function quantity(part: Snak, related: SubjectRead['related'], locale: string) {
  if (part.property.data_type !== 'quantity' || part.value.type !== 'value') return;
  const value = part.value.content;
  const presentation = quantityPresentation(value, related, locale);
  if (!presentation) return;
  return { unitLabel: presentation.unitLabel, value: value as Quantity };
}

function baseServings(read: Read, recipe: SubjectRead, locale: string) {
  if (!read.fields.includes('schema:recipeYield')) return;
  const rows = recipe.subject.statements['schema:recipeYield'] ?? [];
  const row = rows[0];
  if (rows.length !== 1 || !row || !visibleIngredient(row)) return;
  const value = quantity(row, recipe.related, locale)?.value;
  if (value?.unit !== '1' || value.lowerBound || value.upperBound || !/^\+[1-9]\d*$/.test(value.amount)) return;
  return value.amount.slice(1);
}

// Reduce the exact decimal times the serving ratio. Show recurring results as mixed fractions.
export function portionRatio(decimal: string, servings: string, base: string) {
  const [whole = '0', digits = ''] = decimal.slice(1).split('.');
  const numerator = BigInt(whole + digits) * BigInt(servings);
  const denominator = 10n ** BigInt(digits.length) * BigInt(base);
  return reduceRatio(numerator, denominator);
}

export function reduceRatio(numerator: bigint, denominator: bigint) {
  let divisor = numerator;
  let remainder = denominator;
  while (remainder) [divisor, remainder] = [remainder, divisor % remainder];
  return { top: numerator / divisor, bottom: denominator / divisor };
}

export function portionNumber({ top, bottom }: ReturnType<typeof portionRatio>): string {
  if (bottom === 1n) return String(top);
  let factor = bottom;
  while (factor % 2n === 0n) factor /= 2n;
  while (factor % 5n === 0n) factor /= 5n;
  const integer = top / bottom;
  let remainder = top % bottom;
  if (factor !== 1n) return (integer ? integer + ' ' : '') + remainder + '/' + bottom;
  let fraction = '';
  while (remainder) {
    remainder *= 10n;
    fraction += String(remainder / bottom);
    remainder %= bottom;
  }
  return integer + '.' + fraction;
}

export function portionText(value: Quantity, unit: string, servings: string, base: string) {
  const scale = (amount: string) => portionNumber(portionRatio(amount, servings, base));
  const bounds = [];
  if (value.lowerBound) bounds.push('≥ ' + scale(value.lowerBound));
  if (value.upperBound) bounds.push('≤ ' + scale(value.upperBound));
  return scale(value.amount) + (bounds.length ? ' (' + bounds.join('; ') + ')' : '') + (unit ? ' ' + unit : '');
}

// Limit proportional previews to explicit counts and known mass units. Never infer units from wording or labels.
export const proportionalUnits = new Set([
  '1',
  'http://www.wikidata.org/entity/Q41803',
  'http://www.wikidata.org/entity/Q11570',
  'http://www.wikidata.org/entity/Q3241121',
]);

export function cookingList(read: Read, recipe: SubjectRead, locale: string) {
  const { statements, relationCounts } = recipe.subject;
  const materials = read.materialSelection?.rows ?? statements[materialProperty] ?? [];
  const total = relationCounts[materialProperty];
  const structured = materials.length > 0 || (!read.materialSelection && total !== undefined && total > 0);
  const property = structured ? materialProperty : 'schema:recipeIngredient';
  if (!read.fields.includes(property)) return;
  const source = structured ? materials : (statements[property] ?? []);
  const supportsQuantity =
    read.release.properties[property]?.qualifiers?.includes('wdt:P1114') &&
    read.release.properties['wdt:P1114']?.datatype === 'quantity';
  const rows = source.filter(visibleIngredient).map((row) => {
    const amounts = row.qualifiers.filter((part) => part.property.id === 'wdt:P1114');
    const amount = amounts.length === 1 ? quantity(amounts[0]!, recipe.related, locale) : undefined;
    const id = row.value.type === 'value' ? row.value.content : undefined;
    const identified =
      typeof id === 'string' &&
      Object.hasOwn(recipe.related, id) &&
      pickText(recipe.related[id]?.labels ?? {}, locale).text;
    const scalable =
      structured &&
      supportsQuantity &&
      identified &&
      amount &&
      amount.unitLabel !== null &&
      proportionalUnits.has(amount.value.unit) &&
      ![amount.value.amount, amount.value.lowerBound, amount.value.upperBound].some((n) => n?.startsWith('-'))
        ? { value: amount.value, unit: amount.unitLabel }
        : undefined;
    return { row, scalable };
  });
  if (!rows.length) return;
  return {
    rows,
    partial:
      !(read.materialSelection?.complete ?? materialPreviewComplete(read, recipe)) ||
      rows.length < source.length ||
      (structured && !!statements['schema:recipeIngredient']?.length),
    base: rows.some(({ scalable }) => scalable) ? baseServings(read, recipe, locale) : undefined,
  };
}

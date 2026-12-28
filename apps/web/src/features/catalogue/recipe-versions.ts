import type { SubjectRead } from '@rezics/client';
import { pickText } from '@rezics/composition';
import * as v from 'valibot';
import { m } from '../../paraglide/messages.js';
import { subjectHref } from '../../subject/subject-href';
import { quantityText } from '../../subject/quantity-presentation';
import type { Snak } from '../pages/shared';
import { portionText, type cookingList } from './recipe-portions';

export type CookingList = NonNullable<ReturnType<typeof cookingList>>;
export type Ingredient = CookingList['rows'][number];
export const sides = ['A', 'B'] as const;
export type Side = (typeof sides)[number];
export const versionFileLimit = 128 * 1024;

export const validServings = (count: string) => /^[1-9]\d{0,125}$/.test(count);
export const validAmount = (amount: string) =>
  amount.length <= 126 && /^(0|[1-9]\d*)([.,]\d+)?$/.test(amount) && /[1-9]/.test(amount);

const version = v.strictObject({
  name: v.pipe(v.string(), v.maxLength(80), v.regex(/^[^\r\n]*$/)),
  notes: v.pipe(v.string(), v.maxLength(2000)),
  amounts: v.record(v.pipe(v.string(), v.uuid()), v.pipe(v.string(), v.check(validAmount))),
});
const fileSchema = v.strictObject({
  format: v.literal('rezics-recipe-versions'),
  version: v.literal(1),
  recipe: v.string(),
  revision: v.number(),
  base: v.nullable(v.string()),
  partial: v.boolean(),
  ingredients: v.array(v.string()),
  servings: v.nullable(v.pipe(v.string(), v.check(validServings))),
  versions: v.strictObject({ A: version, B: version }),
});
export type Versions = v.InferOutput<typeof fileSchema>['versions'];
export function emptyVersions(): Versions {
  return { A: { name: '', notes: '', amounts: {} }, B: { name: '', notes: '', amounts: {} } };
}

export function adjustedAmount(
  { row, scalable }: Ingredient,
  side: Versions[Side] | undefined,
  servings: string,
  base: string,
) {
  if (!scalable) return;
  const amount = side?.amounts[row.id];
  if (amount && !validAmount(amount)) return;
  // A personal amount is a single choice. Bounds belong only to the recorded quantity.
  const value = amount ? { amount: '+' + amount.replace(',', '.'), unit: scalable.value.unit } : scalable.value;
  return portionText(value, scalable.unit, servings, base);
}

export type VersionInput = {
  recipe: SubjectRead;
  list: CookingList;
  servings: string | undefined;
  versions: Versions;
  locale: string;
};

function source({ recipe, list }: VersionInput) {
  return {
    recipe: recipe.subject.id,
    revision: recipe.subject.revision,
    base: list.base ?? null,
    partial: list.partial,
    ingredients: list.rows.map(({ row }) => row.id),
  };
}

export function saveVersions(input: VersionInput) {
  return (
    JSON.stringify(
      {
        format: 'rezics-recipe-versions',
        version: 1,
        ...source(input),
        servings: input.servings ?? null,
        versions: input.versions,
      },
      null,
      2,
    ) + '\n'
  );
}

export async function openVersions(file: File, input: VersionInput) {
  if (file.size > versionFileLimit) throw new Error('Oversized recipe file');
  const parsed = v.parse(
    fileSchema,
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())),
  );
  const current = source(input);
  const measured = new Set(input.list.rows.filter(({ scalable }) => scalable && current.base).map(({ row }) => row.id));
  if (
    parsed.recipe !== current.recipe ||
    parsed.revision !== current.revision ||
    parsed.partial !== current.partial ||
    parsed.base !== current.base ||
    (parsed.servings === null) !== (current.base === null) ||
    parsed.ingredients.length !== current.ingredients.length ||
    parsed.ingredients.some((id, i) => id !== current.ingredients[i]) ||
    sides.some((side) => Object.keys(parsed.versions[side].amounts).some((id) => !measured.has(id)))
  )
    return;
  return { versions: parsed.versions, servings: parsed.servings ?? undefined };
}

export function ingredientWording(part: Snak, { related }: SubjectRead, locale: string) {
  if (part.value.type !== 'value') return;
  const value = part.value.content;
  if (value && typeof value === 'object' && 'text' in value && typeof value.text === 'string') return value.text;
  if (typeof value === 'string' && part.property.data_type === 'string') return value;
  if (typeof value === 'string' && part.property.data_type === 'wikibase-item' && Object.hasOwn(related, value))
    return pickText(related[value]?.labels ?? {}, locale).text;
}

export function cookingSheet({ recipe, list, servings, versions, locale }: VersionInput) {
  const o = { locale: locale as never };
  const { subject, related } = recipe;
  const label = pickText(subject.labels, locale).text;
  const path = subjectHref({ id: subject.id, label }, locale).href + '/recipe';
  const lines = [
    label,
    new URL(path, window.location.origin).href,
    m.recipe_adapt_revision({ revision: subject.revision }, o),
  ];
  if (list.partial) lines.push(m.recipe_cook_partial({}, o));
  if (list.base && servings)
    lines.push(m.recipe_cook_base({ count: list.base }, o), m.recipe_cook_servings({}, o) + ' ' + servings);
  for (const entry of list.rows) {
    const { row, scalable } = entry;
    lines.push('', ingredientWording(row, recipe, locale) || m.candidate_value_unavailable({}, o));
    for (const part of row.qualifiers) {
      if (['rezics:listSection', 'rezics:note', 'wdt:P1932'].includes(part.property.id)) {
        const text = ingredientWording(part, recipe, locale);
        if (text) lines.push('  ' + text);
      }
      if (part.property.id === 'wdt:P1114') {
        lines.push(
          '  ' +
            m.recipe_cook_original({}, o) +
            ' · ' +
            (quantityText(part.property.id, part.value.content, related, locale) ??
              m.candidate_value_unavailable({}, o)),
        );
      }
    }
    if (servings && list.base && scalable) {
      for (const side of sides)
        lines.push('  ' + side + ' · ' + adjustedAmount(entry, versions[side], servings, list.base));
    } else lines.push('  A / B · ' + m.recipe_cook_original({}, o));
  }
  for (const side of sides) lines.push('', side + ' · ' + versions[side].name, versions[side].notes);
  return lines.join('\n') + '\n';
}

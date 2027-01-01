import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';

// One complete policy can be read and replaced atomically. The option budget is shared by all fields.
export const pageClassificationLimits = {
  fields: 8,
  options: 64,
  maximum: 8,
  choices: 32,
  name: 80,
  description: 64,
  revision: 2147483647,
} as const;

const limits = pageClassificationLimits;
const closed = { additionalProperties: false } as const;
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[478][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const id = t.String({ pattern: `^${uuid}$` });
const name = t.String({ minLength: 1, maxLength: limits.name });
const revision = t.Integer({ minimum: 0, maximum: limits.revision });

export const PageOptionSchema = t.Object(
  {
    id,
    label: name,
    description: t.Optional(t.String({ minLength: 1, maxLength: limits.description })),
    parentId: t.Optional(id),
    managerOnly: t.Boolean(),
  },
  closed,
);
export const PageFieldSchema = t.Object(
  {
    id,
    name,
    required: t.Boolean(),
    maximum: t.Integer({ minimum: 1, maximum: limits.maximum }),
    options: t.Array(PageOptionSchema, { minItems: 1, maxItems: limits.options }),
  },
  closed,
);
export const PageClassificationSchema = t.Object(
  { revision, fields: t.Array(PageFieldSchema, { maxItems: limits.fields }) },
  closed,
);
export const PageFilingSchema = t.Object(
  { policyRevision: revision, choices: t.Array(id, { maxItems: limits.choices, uniqueItems: true }) },
  closed,
);
const filters = t.String({
  minLength: 36,
  maxLength: limits.choices * 37 - 1,
  pattern: `^${uuid}(?:,${uuid}){0,${limits.choices - 1}}$`,
});
export const PageFilterSchema = t.Object(
  {
    filters: t.Optional(filters),
    descendants: t.Optional(t.Literal('yes')),
    match: t.Optional(t.Union([t.Literal('all'), t.Literal('any')])),
  },
  closed,
);

export type PageOption = Static<typeof PageOptionSchema>;
export type PageField = Static<typeof PageFieldSchema>;
export type PageClassification = Static<typeof PageClassificationSchema>;
export type PageFiling = Static<typeof PageFilingSchema>;
export type PageFilter = Static<typeof PageFilterSchema>;

function validText(text: string) {
  return (
    text.isWellFormed() && text === text.trim() && text === text.normalize('NFC') && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)
  );
}

function optionMap(field: PageField) {
  return new Map(field.options.map((option) => [option.id, option]));
}

/** Include the direct option. A cycle or a parent outside this field has no valid path. */
function pathToRoot(options: ReadonlyMap<string, PageOption>, option: PageOption) {
  const path = [option];
  while (option.parentId !== undefined) {
    const parent = options.get(option.parentId);
    if (!parent || path.length >= options.size) return null;
    path.push(parent);
    option = parent;
  }
  return path;
}

/** A display path begins at the field root and ends at the direct choice. */
export function pageOptionLineage(field: PageField, option: PageOption): PageOption[] | null {
  return pathToRoot(optionMap(field), option)?.reverse() ?? null;
}

export function pageOptionRestricted(field: PageField, option: PageOption): boolean {
  return pathToRoot(optionMap(field), option)?.some((item) => item.managerOnly) ?? true;
}

export function validatePageClassification(policy: unknown): 'invalid' | null {
  if (!Value.Check(PageClassificationSchema, policy)) return 'invalid';
  const ids = new Set<string>();
  const names = new Set<string>();
  let total = 0;
  for (const field of policy.fields) {
    total += field.options.length;
    if (total > limits.options || ids.has(field.id) || names.has(field.name) || !validText(field.name))
      return 'invalid';
    ids.add(field.id);
    names.add(field.name);
    const labels = new Set<string>();
    const options = optionMap(field);
    let open = false;
    for (const option of field.options) {
      if (ids.has(option.id) || labels.has(option.label) || !validText(option.label)) return 'invalid';
      if (option.description !== undefined && !validText(option.description)) return 'invalid';
      ids.add(option.id);
      labels.add(option.label);
      const path = pathToRoot(options, option);
      if (!path) return 'invalid';
      if (!path.some((item) => item.managerOnly)) open = true;
    }
    if (field.required && !open) return 'invalid';
  }
  return null;
}

/** Renaming a label keeps its assignments. Retiring one never rewrites an immutable revision. */
export function currentPageChoices(policy: PageClassification, choices: readonly string[]): string[] {
  const active = new Set(policy.fields.flatMap((field) => field.options.map((option) => option.id)));
  return choices.filter((choice) => active.has(choice));
}

export type PageFilingChange = {
  classification: PageClassification;
  filing: PageFiling;
  previous: readonly string[];
  manager: boolean;
  required: boolean;
};

/** Check both sides of a replacement, including a previously protected branch omitted by the caller. */
export function validatePageFiling({
  classification,
  filing,
  previous,
  manager,
  required,
}: PageFilingChange): 'invalid' | 'stale' | 'protected' | null {
  if (!Value.Check(PageFilingSchema, filing)) return 'invalid';
  if (filing.policyRevision !== classification.revision) return 'stale';
  const before = new Set(previous);
  const after = new Set(filing.choices);
  let known = 0;
  for (const field of classification.fields) {
    let count = 0;
    for (const option of field.options) {
      const chosen = after.has(option.id);
      if (chosen) count++;
      if (!manager && chosen !== before.has(option.id) && pageOptionRestricted(field, option)) return 'protected';
    }
    if (count > field.maximum || (required && field.required && count === 0)) return 'invalid';
    known += count;
  }
  return known === filing.choices.length ? null : 'invalid';
}

/**
 * AND the groups, OR the IDs in each group. With descendants, a required child already
 * satisfies its requested ancestors. As in Realm, the remaining branches are disjoint.
 * An unknown filter invalidates the whole selection, even in a union.
 */
export function pageFilterGroups(policy: PageClassification, filter: PageFilter): string[][] | null {
  if (filter.filters === undefined) return [];
  if (!Value.Check(filters, filter.filters)) return null;
  const ids = filter.filters.split(',');
  const requested = new Set(ids);
  if (requested.size !== ids.length) return null;
  const groups = new Map<string, string[]>();
  const implied = new Set<string>();
  for (const field of policy.fields) {
    const options = optionMap(field);
    for (const option of field.options) {
      const path = filter.descendants === 'yes' ? pathToRoot(options, option) : [option];
      if (!path) return null;
      const [nearest, ...ancestors] = path.filter((item) => requested.has(item.id));
      if (!nearest) continue;
      const group = groups.get(nearest.id) ?? [];
      group.push(option.id);
      groups.set(nearest.id, group);
      for (const ancestor of ancestors) implied.add(ancestor.id);
    }
  }
  if (groups.size !== requested.size) return null;
  if (filter.match === 'any') return [[...groups.values()].flat()];
  return [...groups].flatMap(([key, group]) => (implied.has(key) ? [] : [group]));
}

export function matchesPageFilter(choices: readonly string[], groups: readonly (readonly string[])[]): boolean {
  return groups.every((group) => group.some((id) => choices.includes(id)));
}

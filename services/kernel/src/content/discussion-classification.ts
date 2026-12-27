import { t } from 'elysia';
import { Value } from 'typebox/value';
import type { Static } from 'typebox';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';

const closed = { additionalProperties: false } as const;
const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[47-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' });
const name = t.String({ minLength: 1, maxLength: 80 });
export const OptionDescription = t.String({ minLength: 1, maxLength: 64 });
export const ClassificationRevision = t.Integer({ minimum: 0, maximum: 2147483647 });
export const DiscussionChoices = t.Array(id, { maxItems: 32, uniqueItems: true });
export const InitialClassification = t.Object(
  {
    policyRevision: ClassificationRevision,
    choices: DiscussionChoices,
  },
  closed,
);

const option = t.Object(
  {
    id,
    label: t.Optional(name),
    description: t.Optional(OptionDescription),
    subjectId: t.Optional(id),
    parentId: t.Optional(id),
    managerOnly: t.Boolean(),
    // A rule on a combination is checked when either side changes.
    restrictedWith: t.Optional(t.Array(id, { minItems: 1, maxItems: 4, uniqueItems: true })),
  },
  closed,
);
const field = t.Object(
  {
    id,
    name,
    source: t.Union([t.Literal('assignment'), t.Literal('approval')]),
    status: t.Optional(t.Literal(true)),
    required: t.Boolean(),
    maximum: t.Integer({ minimum: 1, maximum: 8 }),
    options: t.Array(option, { minItems: 1, maxItems: 64 }),
  },
  closed,
);

export const ClassificationFields = t.Array(field, { maxItems: 8 });
export type ClassificationField = Static<typeof field>;
export type ClassificationOption = Static<typeof option>;
export type ClassificationPolicy = { revision: number; fields: ClassificationField[] };
export type ClassificationSelection = Static<typeof InitialClassification>;

function invalid(): never {
  throw new ProblemError('invalid_request');
}
function validText(input: string) {
  return (
    input.isWellFormed() &&
    input === input.trim() &&
    !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(input) &&
    input.normalize('NFC') === input
  );
}

export function validateFields(input: unknown): ClassificationField[] {
  if (!Value.Check(ClassificationFields, input)) invalid();
  if (input.filter((field) => field.status).length > 1) invalid();
  const names = new Set<string>();
  const owners = new Map<string, string>();
  const keys = new Set<string>();
  for (const field of input) {
    if (!validText(field.name) || names.has(field.name) || keys.has(field.id)) invalid();
    if (field.status && (field.source !== 'assignment' || field.required || field.maximum !== 1)) invalid();
    names.add(field.name);
    keys.add(field.id);
    const subjects = new Set<string>();
    const labels = new Set<string>();
    for (const value of field.options) {
      if (keys.has(value.id)) invalid();
      if (field.status && (!value.managerOnly || value.subjectId !== undefined)) invalid();
      if (value.description !== undefined && !validText(value.description)) invalid();
      keys.add(value.id);
      owners.set(value.id, field.id);
      if (value.subjectId !== undefined) {
        if (value.label !== undefined || routeOf(value.subjectId) === null || subjects.has(value.subjectId)) invalid();
        subjects.add(value.subjectId);
      } else {
        if (field.source === 'approval' || !value.label || !validText(value.label) || labels.has(value.label))
          invalid();
        labels.add(value.label);
      }
    }
    if (field.required && field.source === 'approval') invalid();
  }
  if (owners.size > 64) invalid();
  for (const field of input) {
    const options = new Map(field.options.map((value) => [value.id, value]));
    for (const value of field.options) {
      const seen = new Set([value.id]);
      let parent = value.parentId;
      while (parent) {
        if (seen.has(parent) || !options.has(parent)) invalid();
        seen.add(parent);
        parent = options.get(parent)!.parentId;
      }
      if (value.restrictedWith?.some((key) => !owners.has(key) || owners.get(key) === field.id)) invalid();
    }
    // Every required field must be fillable without acquiring management, including inherited rules.
    if (
      field.required &&
      !field.options.some((value) => ancestors(field, value).every((item) => !item.managerOnly && !item.restrictedWith))
    )
      invalid();
  }
  // Only inspect paths once every field has been checked for cycles. Each
  // required branch needs one direct choice, even if several ancestors are named.
  // A rule names at most four external choices. Its own choice and at most six
  // other required fields bring that to eleven, below the 32-choice total.
  for (const field of input) {
    for (const { restrictedWith } of field.options) {
      if (!restrictedWith || restrictedWith.length < 2) continue;
      for (const other of input) {
        const required = other.options.filter((option) => restrictedWith.includes(option.id));
        if (required.length <= other.maximum) continue;
        const direct = new Set(required.map((option) => option.id));
        for (const option of required) {
          for (const parent of ancestors(other, option).slice(1)) direct.delete(parent.id);
        }
        if (direct.size > other.maximum) invalid();
      }
    }
  }
  return input;
}

export function ancestors(field: ClassificationField, option: ClassificationOption) {
  const path = [option];
  let parent = option.parentId;
  while (parent) {
    const current = field.options.find((value) => value.id === parent)!;
    path.push(current);
    parent = current.parentId;
  }
  return path;
}

/** Client IDs on new rows are temporary. Removing and re-adding a value must never revive its old decisions. */
export function bindFields(previous: ClassificationField[], next: ClassificationField[]): ClassificationField[] {
  validateFields(next);
  const keys = new Map<string, string>();
  for (const field of next) {
    const old = previous.find((item) => item.id === field.id);
    if (old && old.source !== field.source) invalid();
    keys.set(field.id, old?.id ?? crypto.randomUUID());
    for (const value of field.options) {
      const same = old?.options.find((item) => item.id === value.id);
      if (same && same.subjectId !== value.subjectId) invalid();
      keys.set(value.id, same?.id ?? crypto.randomUUID());
    }
  }
  return next.map((field) => ({
    ...field,
    id: keys.get(field.id)!,
    options: field.options.map((value) => ({
      ...value,
      id: keys.get(value.id)!,
      ...(value.parentId ? { parentId: keys.get(value.parentId)! } : {}),
      ...(value.restrictedWith ? { restrictedWith: value.restrictedWith.map((key) => keys.get(key)!) } : {}),
    })),
  }));
}

export function subjectTargets(fields: ClassificationField[], ids?: ReadonlySet<string>) {
  return [
    ...new Set(
      fields.flatMap((field) =>
        field.options.flatMap((value) => (value.subjectId && (!ids || ids.has(value.id)) ? [value.subjectId] : [])),
      ),
    ),
  ];
}

export function selectedSubjects(fields: ClassificationField[], choices: readonly string[]) {
  return subjectTargets(fields, included(fields, choices));
}

export function currentChoices(
  fields: ClassificationField[],
  ids: readonly string[],
  approvedRevision: string | null,
  openingRevision: string,
  references: readonly string[],
) {
  return fields.flatMap((field) =>
    field.options
      .filter(
        (value) =>
          ids.includes(value.id) &&
          (field.source === 'assignment' ||
            (approvedRevision === openingRevision && value.subjectId && references.includes(value.subjectId))),
      )
      .map((value) => value.id),
  );
}

function included(fields: ClassificationField[], ids: readonly string[]) {
  const values = new Set<string>();
  for (const field of fields) {
    for (const option of field.options) {
      if (ids.includes(option.id)) for (const item of ancestors(field, option)) values.add(item.id);
    }
  }
  return values;
}

export function matchesClassification(
  fields: ClassificationField[],
  ids: readonly string[],
  filter: readonly string[],
  descendants: boolean,
) {
  const values = descendants ? included(fields, ids) : new Set(ids);
  return filter.every((key) => values.has(key));
}

/** An intersection requires each group. ANY and descendant branches within a group are a union. */
export function classificationGroups(
  fields: ClassificationField[],
  filters: readonly string[],
  available: ReadonlySet<string>,
  { descendants, any }: { descendants: boolean; any: boolean },
) {
  if (!filters.length) return [];
  const requested = new Set(filters);
  const implied = new Set<string>();
  const groups = new Map<string, string[]>();
  for (const field of fields) {
    for (const option of field.options) {
      if (!available.has(option.id)) continue;
      const path = descendants ? ancestors(field, option) : [option];
      const [nearest, ...parents] = path.filter((item) => requested.has(item.id));
      if (!nearest) continue;
      // A required descendant already satisfies any requested ancestors. The
      // remaining subtrees are disjoint, so every choice needs at most one seek.
      if (!any) for (const parent of parents) implied.add(parent.id);
      const group = any ? filters[0]! : nearest.id;
      const choices = groups.get(group) ?? [];
      choices.push(option.id);
      groups.set(group, choices);
    }
  }
  return [...groups].flatMap(([key, choices]) => (implied.has(key) ? [] : [choices]));
}

export function checkClassificationChange(
  fields: ClassificationField[],
  before: readonly string[],
  after: readonly string[],
  manager: boolean,
  openingSubjects: readonly string[],
  creating = false,
) {
  const previous = new Set(before);
  const proposed = new Set(after);
  if (proposed.size !== after.length || after.length > 32) invalid();
  const oldPath = included(fields, before);
  const newPath = included(fields, after);
  let known = 0;
  for (const field of fields) {
    let count = 0;
    for (const value of field.options) {
      const selected = proposed.has(value.id);
      if (selected) {
        count++;
        known++;
        if (field.source === 'approval' && (creating || !value.subjectId || !openingSubjects.includes(value.subjectId)))
          invalid();
      }
      if (manager) continue;
      if (
        selected !== previous.has(value.id) &&
        (field.source === 'approval' || ancestors(field, value).some((item) => item.managerOnly))
      )
        throw new ProblemError('forbidden');
      if (value.restrictedWith) {
        const combination = [value.id, ...value.restrictedWith];
        if (combination.every((id) => oldPath.has(id)) !== combination.every((id) => newPath.has(id)))
          throw new ProblemError('forbidden');
      }
    }
    if ((field.required && !count) || count > field.maximum) invalid();
  }
  if (known !== after.length) invalid();
}

export function classificationLineage(fields: ClassificationField[], choices: readonly string[]) {
  const lineage: Record<string, string> = {};
  for (const field of fields) {
    for (const option of field.options) {
      if (!choices.includes(option.id)) continue;
      for (const item of ancestors(field, option)) lineage[item.id] = item.parentId ?? field.id;
    }
  }
  return lineage;
}

import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { m } from '../../../paraglide/messages.js';
import { validPolicyText } from '../../realm-community/discussion-policy-schema';
import type { Command, Policy } from './transport';

export type Field = Command['fields'][number];
export type Option = Field['options'][number];
export type Subject = EntityPickerSubject;
export type Editing = { field: Field; option?: Option; original?: Field };

export function newField(): Field {
  return { id: crypto.randomUUID(), name: '', source: 'assignment', maximum: 1, required: false, options: [] };
}

export function put<Item extends { id: string }>(items: Item[], item: Item) {
  return items.some((row) => row.id === item.id)
    ? items.map((row) => (row.id === item.id ? item : row))
    : [...items, item];
}

// Keep familiar types readable if the release directory was unavailable.
function fallbackTypeLabel(type: string) {
  switch (type) {
    case 'bf:Instance':
      return m.realm_reading_schedule_edition();
    case 'schema:Book':
      return m.work_franchise_kind_book();
    case 'schema:Person':
      return m.work_franchise_kind_person();
    case 'skos:Concept':
      return m.bd_names_concept();
    case 'rezics:AIModel':
      return m.rw_catalogue_ai_model();
    case 'rezics:AIModelRelease':
      return m.rw_catalogue_ai_release();
    default:
      return type;
  }
}

export function availableSubjects(policy: Policy): Subject[] {
  return policy.subjects.map(({ id, name, type }) => ({
    id,
    title: name,
    typeLabel: policy.typeLabels?.[type] ?? fallbackTypeLabel(type),
    types: [type],
    cover: null,
  }));
}

// A fields-only read confirms only the Subjects still disclosed by the saved policy.
// Keep the draft's option IDs so a missing choice can be repaired without breaking its links.
export function recoverFields(draft: Field[], revision: number, current: Policy): Field[] | null {
  if (revision !== current.policyRevision) return null;
  const visible = new Set(current.subjects.map((item) => item.id));
  return draft.map((field) => ({
    ...field,
    options: field.options.map((value) => {
      if (!value.subjectId || visible.has(value.subjectId)) return value;
      const slot = { ...value };
      delete slot.subjectId;
      delete slot.description;
      return slot;
    }),
  }));
}

export function policyText(raw: string, kind: 'name' | 'description') {
  const required = kind === 'name';
  const maximum = required ? 80 : 64;
  const value = raw.trim().normalize('NFC');
  const valid = value ? validPolicyText(value, maximum) : !required;
  return { raw, required, value, maximum, valid };
}

// Policy is bounded to 64 options. Follow only this field, even on an incomplete draft.
export function parents(field: Field, option: Option) {
  const path: Option[] = [];
  let id = option.parentId;
  while (id) {
    const parent = field.options.find((item) => item.id === id);
    if (!parent || parent.id === option.id || path.includes(parent)) return null;
    path.push(parent);
    id = parent.parentId;
  }
  return path;
}

export function parentOptions(field: Field, option: Option) {
  return field.options.filter(
    (item) => item.id !== option.id && (parents(field, item)?.every((ancestor) => ancestor.id !== option.id) ?? false),
  );
}

type RuleLimit = { option: Option; field: Field; required: number };
type OptionIssue = 'dependency' | RuleLimit | null;

export function optionIssue(field: Field, option: Option, fields: Field[]): OptionIssue {
  if (!parents(field, option)) return 'dependency';
  const conditions = option.restrictedWith;
  if (!conditions) return null;
  if (
    conditions.some(
      (id) => !fields.some((other) => other.id !== field.id && other.options.some((item) => item.id === id)),
    )
  )
    return 'dependency';
  for (const other of fields) {
    const required = other.options.filter((item) => conditions.includes(item.id));
    if (required.length <= other.maximum) continue;
    // A descendant already satisfies every named ancestor along its path.
    const direct = new Set(required.map((item) => item.id));
    for (const item of required) {
      const path = parents(other, item);
      if (!path) return 'dependency';
      for (const parent of path) direct.delete(parent.id);
    }
    if (direct.size > other.maximum) return { option, field: other, required: direct.size };
  }
  return null;
}

export function unavailable(option: Option) {
  return option.label === undefined && option.subjectId === undefined;
}

// Every root is itself selectable. A descendant cannot remove an inherited
// restriction or its parent's dependency on a public Subject.
function unrestrictedRoot(option: Option) {
  return !option.parentId && !option.managerOnly && !option.restrictedWith;
}

export function reliesOnSubjects(field: Field) {
  const roots = field.options.filter(unrestrictedRoot);
  return field.required && roots.length > 0 && roots.every((option) => !!option.subjectId);
}

export function fieldIssue(field: Field, fields: Field[]): OptionIssue | 'unavailable' | 'required' {
  if (field.options.some(unavailable)) return 'unavailable';
  for (const option of field.options) {
    const issue = optionIssue(field, option, fields);
    if (issue) return issue;
  }
  if (field.required && !field.options.some(unrestrictedRoot)) return 'required';
  return null;
}

export function removedOptions(before: Field[], after: Field[]) {
  const remaining = new Set(after.flatMap((field) => field.options.map((value) => value.id)));
  return before.flatMap((field) =>
    field.options.filter((value) => !remaining.has(value.id)).map((value) => ({ field, value })),
  );
}

import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { m } from '../../../paraglide/messages.js';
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

// Saved choices have a type key, unlike live picker results. Avoid a directory read per option.
function typeLabel(type: string) {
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
    typeLabel: typeLabel(type),
    types: [type],
    cover: null,
  }));
}

export function nameForSave(name: string) {
  const clean = name.trim().normalize('NFC');
  return clean.length <= 80 && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(clean) ? clean : '';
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

export function dependenciesValid(field: Field, option: Option, fields: Field[]) {
  return (
    !!parents(field, option) &&
    (option.restrictedWith ?? []).every((id) =>
      fields.some((other) => other.id !== field.id && other.options.some((item) => item.id === id)),
    )
  );
}

export function unavailable(option: Option) {
  return option.label === undefined && option.subjectId === undefined;
}

export function fieldIssue(field: Field, fields: Field[]) {
  if (field.options.some(unavailable)) return 'unavailable';
  if (field.options.some((option) => !dependenciesValid(field, option, fields))) return 'dependency';
  if (
    field.required &&
    !field.options.some((option) =>
      [option, ...(parents(field, option) ?? [])].every((value) => !value.managerOnly && !value.restrictedWith),
    )
  )
    return 'required';
  return null;
}

export function removedOptions(before: Field[], after: Field[]) {
  const remaining = new Set(after.flatMap((field) => field.options.map((value) => value.id)));
  return before.flatMap((field) =>
    field.options.filter((value) => !remaining.has(value.id)).map((value) => ({ field, value })),
  );
}

import type { DiscussionClassificationsPage as Page } from '@rezics/client';
import { choiceIds, managedAddress } from './managed-address';

type Field = Page['fields'][number];
type Option = Field['options'][number];
type Lock = 'manager' | 'approval' | 'maximum' | 'unavailable';

type DisplayOption = Pick<Option, 'id' | 'parentId' | 'subjectId' | 'label'>;

export function discussionPaths<T extends DisplayOption>(page: {
  subjects: Page['subjects'];
  fields: { options: T[] }[];
}) {
  const subjects = new Map(page.subjects.map((subject) => [subject.id, subject]));
  const paths = new Map<string, T[]>();
  for (const field of page.fields) {
    const options = new Map(field.options.map((option) => [option.id, option]));
    for (const option of field.options) {
      const path = [option];
      let parent = option.parentId;
      while (parent) {
        const next = options.get(parent);
        if (!next || path.includes(next)) break;
        path.push(next);
        parent = next.parentId;
      }
      if (!parent && path.every((item) => (item.subjectId ? subjects.has(item.subjectId) : !!item.label))) {
        paths.set(option.id, path);
      }
    }
  }
  return { paths, subjects };
}

export function discussionChoices(page: Page) {
  const original = new Set(page.thread?.choices ?? []);
  const { paths, subjects } = discussionPaths<Option>(page);
  const restrictions: string[][] = [];
  const fieldOf = new Map<string, Field>();
  for (const field of page.fields) {
    for (const option of field.options) {
      fieldOf.set(option.id, field);
      if (option.restrictedWith) restrictions.push([option.id, ...option.restrictedWith]);
    }
  }

  const included = (values: Set<string>) =>
    new Set(Array.from(values).flatMap((id) => paths.get(id)?.map((item) => item.id) ?? []));
  const before = included(original);
  // An inherited restriction protects the whole combination in either direction.
  function blocked(choices: string[], working?: string[]): Lock | undefined {
    if (page.coverage !== 'current' || (page.thread && !page.thread.filingAs)) return 'unavailable';
    const selected = new Set(choices);
    if (choices.length > 32 && (!working || choices.length >= working.length)) return 'maximum';
    if (selected.size !== choices.length) return 'unavailable';
    for (const id of new Set([...original, ...selected])) {
      const path = paths.get(id);
      const field = fieldOf.get(id);
      if (!field || !path) return 'unavailable';
      if (selected.has(id) && field.source === 'approval' && !page.thread?.approvable.includes(id)) return 'approval';
      if (page.canManage || selected.has(id) === original.has(id)) continue;
      if (field.source === 'approval' || path.some((item) => item.managerOnly)) return 'manager';
    }
    if (!page.canManage && restrictions.length) {
      const after = included(selected);
      if (restrictions.some((group) => group.every((id) => before.has(id)) !== group.every((id) => after.has(id))))
        return 'manager';
    }
    // A policy may lower several limits at once. Intermediate edits may leave an excess
    // unchanged or reduce it. Calling without a working set checks every final limit strictly.
    for (const field of page.fields) {
      const count = field.options.filter((option) => selected.has(option.id)).length;
      if (
        count > field.maximum &&
        (!working || count > field.options.filter((option) => working.includes(option.id)).length)
      )
        return 'maximum';
    }
  }
  function toggle(choices: string[], field: Field, id: string) {
    if (choices.includes(id)) return choices.filter((key) => key !== id);
    const keep = field.maximum === 1 ? choices.filter((key) => fieldOf.get(key) !== field) : choices;
    return [...keep, id];
  }
  /** A protected combination can survive a substitution even when neither single toggle is legal. */
  function operations(choices: string[], field: Field) {
    const rows = field.options.flatMap((option) => {
      const path = paths.get(option.id);
      if (!path) return [];
      const next = toggle(choices, field, option.id);
      return [{ option, path, checked: choices.includes(option.id), next, blocked: blocked(next, choices) }];
    });
    const targets = rows.filter((row) => !row.checked && row.blocked);
    return rows.map((row) => {
      const replacements: { id: string; next: string[] }[] = [];
      if (
        page.thread &&
        field.maximum > 1 &&
        field.source === 'assignment' &&
        row.checked &&
        row.blocked === 'manager' &&
        !row.path.some((item) => item.managerOnly)
      ) {
        for (const { option } of targets) {
          const next = choices.map((id) => (id === row.option.id ? option.id : id));
          if (!blocked(next, choices)) replacements.push({ id: option.id, next });
        }
      }
      return { ...row, replacements };
    });
  }
  return { paths, subjects, blocked, toggle, operations };
}

export function validDiscussionChoices(page: Page, choices: string[]): boolean {
  return (
    !discussionChoices(page).blocked(choices) &&
    page.fields.every((field) => !field.required || field.options.some((option) => choices.includes(option.id)))
  );
}

/** A filter can propose explicit assignments. It cannot supply an opening reference or an approval. */
export function initialDiscussionChoices(page: Page, returnTo: string | undefined, locale: string): string[] {
  if (page.thread || !returnTo || page.coverage !== 'current') return [];
  const url = new URL(returnTo, 'https://rezics.invalid');
  if (
    url.origin !== 'https://rezics.invalid' ||
    url.pathname !== `/${locale}/realms/${page.realmId}` ||
    url.searchParams.get('view') !== 'classification' ||
    url.hash
  )
    return [];
  const query = managedAddress(url.searchParams);
  if (!query?.filters || query.match || query.descendants || query.emptyFieldId) return [];
  const ids = choiceIds(query.filters);
  // A URL never exercises manager privileges, even when a manager opens it.
  // Never pick one side of an invalid or protected combination by relying on URL order.
  const rules = discussionChoices({ ...page, canManage: false });
  if (rules.blocked(ids)) return [];
  return ids;
}

import type { PageField, PageOption } from '@rezics/blog';
import { Value } from 'typebox/value';

function chosen<T>(before: T, proposed: T, current: T) {
  return before === proposed ? current : proposed;
}

/** A manager edits one field. Retain concurrent choices and restrictions the manager never edited. */
export function reconcileField(before: PageField | undefined, proposed: PageField, current: PageField | undefined) {
  if (!current || !before || current === before) return proposed;
  const base = new Map(before.options.map((option) => [option.id, option]));
  const draft = new Map(proposed.options.map((option) => [option.id, option]));
  const options: PageOption[] = [];
  for (const saved of current.options) {
    const original = base.get(saved.id);
    if (!original) {
      options.push(saved);
      continue;
    }
    const local = draft.get(saved.id);
    if (!local) continue;
    const description = chosen(original.description, local.description, saved.description);
    const parentId = chosen(original.parentId, local.parentId, saved.parentId);
    options.push({
      id: saved.id,
      label: chosen(original.label, local.label, saved.label),
      managerOnly: chosen(original.managerOnly, local.managerOnly, saved.managerOnly),
      ...(description !== undefined && { description }),
      ...(parentId && { parentId }),
    });
  }
  const kept = new Set(options.map((option) => option.id));
  for (const item of proposed.options) {
    if (kept.has(item.id) || Value.Equal(base.get(item.id), item)) continue;
    options.push(item);
    kept.add(item.id);
  }
  // An explicitly edited child can still reference a retired parent. Show both as new in the impact review.
  for (const item of options) {
    const parent = item.parentId && draft.get(item.parentId);
    if (parent && !kept.has(parent.id)) {
      kept.add(parent.id);
      options.push(parent);
    }
  }
  return {
    id: proposed.id,
    name: chosen(before.name, proposed.name, current.name),
    required: chosen(before.required, proposed.required, current.required),
    maximum: chosen(before.maximum, proposed.maximum, current.maximum),
    options,
  };
}

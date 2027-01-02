import { reviewListEdit } from './list-review';
import { memoViewSet, type MemoView, type MemoViews } from './memo-views-data';
import type { MemoCriteria } from './memo-return';

// A view is a recipe for a new read. Cursor trails and result identities never belong to it.
export function sameCriteria(a: MemoCriteria, b: MemoCriteria) {
  return (
    a.q === b.q &&
    a.tag === b.tag &&
    a.alsoTag === b.alsoTag &&
    a.pinned === b.pinned &&
    a.tasks === b.tasks &&
    a.from === b.from &&
    a.until === b.until &&
    (a.order ?? 'newest') === (b.order ?? 'newest')
  );
}

const same = (a: MemoView, b: MemoView) => a.name === b.name && sameCriteria(a.filters, b.filters);

// A rename must not restore old filters. Two independently edited queries are indivisible.
function combine(base: MemoView, edit: MemoView, current: MemoView) {
  const renamed = base.name !== edit.name;
  const changed = !sameCriteria(base.filters, edit.filters);
  if (renamed && base.name !== current.name && edit.name !== current.name) return;
  if (changed && !sameCriteria(base.filters, current.filters) && !sameCriteria(edit.filters, current.filters)) return;
  return {
    id: current.id,
    name: renamed ? edit.name : current.name,
    filters: changed ? edit.filters : current.filters,
  };
}

export function reviewMemoViews(base: MemoViews, edit: MemoView[], current: MemoViews) {
  const result = reviewListEdit(base.views, edit, current.views, same, combine);
  if (result.kind !== 'review') return result;
  try {
    // Independently valid sets can introduce a duplicate normalized name together.
    return { kind: 'review' as const, items: memoViewSet(current.versionId, result.items).views };
  } catch {
    return { kind: 'conflict' as const };
  }
}

export function affectedViews(base: MemoView[], edit: MemoView[]) {
  if (base.length > edit.length) return base.filter((item) => !edit.some((row) => row.id === item.id));
  return edit.filter((item, index) => {
    const old = base[index];
    return !old || old.id !== item.id || !same(old, item);
  });
}

import type { ShelfPreferencePatch, ShelfPreferences } from '../../settings/preferences';

export function mergeStoryShelf(current: ShelfPreferences, patch: ShelfPreferencePatch | null): ShelfPreferences {
  if (patch === null) return {};
  const next: ShelfPreferences = { ...current };
  if (patch.recordAudiences) next.recordAudiences = { ...current.recordAudiences, ...patch.recordAudiences };
  if (patch.layouts === null) delete next.layouts;
  else if (patch.layouts) {
    const layouts = { ...current.layouts };
    for (const [scope, layout] of Object.entries(patch.layouts)) {
      if (layout === null) delete layouts[scope];
      else layouts[scope] = layout;
    }
    next.layouts = layouts;
  }
  if (patch.sorts === null) delete next.sorts;
  else if (patch.sorts) {
    const sorts = { ...current.sorts };
    for (const [tab, value] of Object.entries(patch.sorts)) {
      const key = tab as keyof NonNullable<ShelfPreferences['sorts']>;
      if (value === null) {
        delete sorts[key];
        continue;
      }
      const previous = sorts[key];
      const field = value.field === null ? undefined : (value.field ?? previous?.field);
      const direction = value.direction === null ? undefined : (value.direction ?? previous?.direction);
      if (field && direction) sorts[key] = { field, direction };
      else delete sorts[key];
    }
    next.sorts = sorts;
  }
  if (patch.bookAction === null) delete next.bookAction;
  else if (patch.bookAction !== undefined) next.bookAction = patch.bookAction;
  if (patch.gridSize === null) delete next.gridSize;
  else if (patch.gridSize !== undefined) next.gridSize = patch.gridSize;
  if (patch.tableColumns === null) delete next.tableColumns;
  else if (patch.tableColumns !== undefined) next.tableColumns = [...patch.tableColumns];
  return next;
}

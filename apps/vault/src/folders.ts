import type { Entry } from '@rezics/vault';
import type { Groups } from './model';

export function liveFolder(rows: Entry[] | undefined) {
  return rows?.find((row) => row.value.kind === 'folder' && !row.deleted && !row.redacted && !row.destroyed);
}

// A share can omit ancestors, and two devices can concurrently move folders
// into one another. Keep every visible folder reachable in either case.
export function folderPath(groups: Groups, folder?: string) {
  const path: Entry[] = [];
  const seen = new Set<string>();
  while (folder && !seen.has(folder)) {
    seen.add(folder);
    const row = liveFolder(groups.get(folder));
    if (!row) break;
    path.push(row);
    folder = row.value.folder;
  }
  return path.reverse();
}

export function folderChoices(groups: Groups, item: string) {
  // Include every parent edge of an unresolved folder when rejecting descendants.
  const children = new Map<string, Set<string>>();
  const choices: Entry[] = [];
  for (const versions of groups.values()) {
    const folder = liveFolder(versions);
    if (!folder) continue;
    choices.push(folder);
    for (const { value, deleted } of versions) {
      if (!deleted && value.folder) {
        const ids = children.get(value.folder) ?? new Set<string>();
        ids.add(folder.item);
        children.set(value.folder, ids);
      }
    }
  }
  const excluded = new Set([item]);
  for (const id of excluded) {
    for (const child of children.get(id) ?? []) excluded.add(child);
  }
  const names = choices
    .filter((row) => !excluded.has(row.item))
    .map(
      ({ item }) =>
        [
          item,
          folderPath(groups, item)
            .map((row) => row.value.title)
            .join(' / '),
        ] as const,
    )
    .sort((a, b) => a[1].localeCompare(b[1]));
  return new Map(names);
}

export function folderCounts(groups: Groups) {
  const counts = new Map<string, number>();
  for (const versions of groups.values()) {
    const parents = new Set(versions.filter((row) => !row.deleted).map((row) => row.value.folder));
    for (const id of parents) if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

export function hasCode(row: Entry) {
  return (
    !row.deleted && !row.redacted && !row.invalid && !row.destroyed && (row.value.kind === 'totp' || !!row.value.otp)
  );
}

export function inFolder(groups: Groups, row: Entry, folder: string) {
  return folderPath(groups, row.value.folder).some((ancestor) => ancestor.item === folder);
}

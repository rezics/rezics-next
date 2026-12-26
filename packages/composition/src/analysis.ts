// SPDX-License-Identifier: Apache-2.0
export type Alignment<T, K> = { key: K | undefined; left: T[]; right: T[] };

/**
 * Align two admitted populations by domain identity. Preserve each occurrence, its
 * order within its side and the first appearance of each key. Missing identities
 * cannot match another unknown. An empty side says only that this sample lacks a match.
 */
export function alignByKey<T, K extends string | number>(
  left: readonly T[],
  right: readonly T[],
  keyOf: (item: T) => K | undefined,
): Alignment<T, K>[] {
  const groups: Alignment<T, K>[] = [];
  const byKey = new Map<K, Alignment<T, K>>();
  for (const side of ['left', 'right'] as const) {
    for (const item of side === 'left' ? left : right) {
      const key = keyOf(item);
      let group = key === undefined ? undefined : byKey.get(key);
      if (!group) {
        group = { key, left: [], right: [] };
        groups.push(group);
        if (key !== undefined) byKey.set(key, group);
      }
      group[side].push(item);
    }
  }
  return groups;
}

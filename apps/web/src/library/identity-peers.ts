/** Compare only what a person can see together. Hidden IDs, revisions and private facts cannot break a tie. */
export function identityPeers<T>(
  items: readonly T[],
  id: (item: T) => string,
  visible: (item: T) => readonly (string | number | null | undefined)[],
) {
  const groups = new Map<string, string[]>();
  const peers = new Map<string, readonly string[]>();
  for (const item of items) {
    const key = JSON.stringify(
      visible(item).map((value) =>
        typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase() : value,
      ),
    );
    const group = groups.get(key);
    if (group) group.push(id(item));
    else groups.set(key, [id(item)]);
  }
  for (const group of groups.values()) {
    if (group.length > 1) for (const value of group) peers.set(value, group);
  }
  return peers;
}

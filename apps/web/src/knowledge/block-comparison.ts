/** Compare stable block identities in source order, using only the values supplied by each reader. */
export function compareIndexedBlocks<T>(
  leftById: ReadonlyMap<string, { block: T; position: number }>,
  rightById: ReadonlyMap<string, { block: T; position: number }>,
) {
  const ids = [...leftById.keys(), ...[...rightById.keys()].filter((id) => !leftById.has(id))];
  const pairs = ids.map((id) => {
    const left = leftById.get(id);
    const right = rightById.get(id);
    const change: 'same' | 'only' | 'changed' =
      !left || !right
        ? 'only'
        : JSON.stringify(left.block) === JSON.stringify(right.block)
          ? 'same'
          : 'changed';
    return { id, left, right, change, reordered: false, difference: 0 };
  });

  // Only a reversed pair of shared IDs proves an order change. Insertions alone shift positions.
  // In left order, mark both ends of each inversion with a suffix minimum and a prefix maximum.
  let earliest = Infinity;
  for (let i = pairs.length - 1; i >= 0; i--) {
    const pair = pairs[i]!;
    if (!pair.left || !pair.right) continue;
    pair.reordered = pair.right.position > earliest;
    earliest = Math.min(earliest, pair.right.position);
  }
  let latest = 0;
  let total = 0;
  for (const pair of pairs) {
    if (pair.left && pair.right) {
      pair.reordered ||= pair.right.position < latest;
      latest = Math.max(latest, pair.right.position);
    }
    if (pair.change !== 'same' || pair.reordered) pair.difference = ++total;
  }
  return { pairs, total };
}

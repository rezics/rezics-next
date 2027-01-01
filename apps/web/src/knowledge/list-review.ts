const limit = 24;

type Review<T> = { kind: 'present' } | { kind: 'review'; items: T[] } | { kind: 'conflict' };

function validList(rows: readonly { id: string }[]): boolean {
  if (rows.length > limit) return false;
  const ids = new Set<string>();
  for (const { id } of rows) {
    if (id.trim() === '' || ids.has(id)) return false;
    ids.add(id);
  }
  return true;
}

/** For divergent edits of one row, reconcile may return a same-ID row or decline with null/undefined. */
export function reviewListEdit<T extends { id: string }>(
  base: readonly T[],
  attempted: readonly T[],
  latest: readonly T[],
  same: (left: T, right: T) => boolean,
  reconcile?: (base: T, attempted: T, latest: T) => T | null | undefined,
): Review<T> {
  const conflict = { kind: 'conflict' } as const;
  if (!validList(base) || !validList(attempted) || !validList(latest)) return conflict;

  const matches = (row: T, other: T | undefined) => other !== undefined && row.id === other.id && same(row, other);
  const lengthDelta = attempted.length - base.length;
  const first = base.findIndex((row, i) => !matches(row, attempted[i]));

  // With the entire base intact, only a single new trailing row is supported.
  if (first === -1) {
    if (lengthDelta !== 1) return conflict;
    const added = attempted[base.length]!;
    const existing = latest.find((row) => row.id === added.id);
    if (existing) return same(added, existing) ? { kind: 'present' } : conflict;
    if (latest.length === limit) return conflict;
    return { kind: 'review', items: [...latest, added] };
  }

  // Outside the edit, every remaining row must match, shifted by one on removal.
  const unchangedFrom = (start: number) =>
    base.every((row, i) => i < start || matches(row, attempted[i + lengthDelta]));
  const before = base[first]!;
  const at = latest.findIndex((row) => row.id === before.id);
  const current = latest[at];

  if (lengthDelta === -1) {
    if (!unchangedFrom(first + 1)) return conflict;
    if (!current) return { kind: 'present' };
    if (!same(before, current)) return conflict;
    return { kind: 'review', items: latest.filter((row) => row.id !== before.id) };
  }

  if (lengthDelta !== 0 || !current) return conflict;
  const after = attempted[first]!;
  if (before.id === after.id) {
    if (!unchangedFrom(first + 1)) return conflict;
    if (same(after, current)) return { kind: 'present' };
    let replacement = after;
    if (!same(before, current)) {
      const resolved = reconcile?.(before, after, current);
      if (!resolved || resolved.id !== before.id) return conflict;
      if (same(resolved, current)) return { kind: 'present' };
      replacement = resolved;
    }
    const items = latest.slice();
    items[at] = replacement;
    return { kind: 'review', items };
  }

  const second = base[first + 1];
  if (!second || !matches(second, after) || !matches(before, attempted[first + 1]) || !unchangedFrom(first + 2))
    return conflict;

  // Only the original pair, still adjacent and unchanged, can be swapped.
  if (!same(before, current)) return conflict;
  if (matches(second, latest[at - 1])) return { kind: 'present' };
  const right = latest[at + 1];
  if (!right || !matches(second, right)) return conflict;
  const items = latest.slice();
  items[at] = right;
  items[at + 1] = current;
  return { kind: 'review', items };
}

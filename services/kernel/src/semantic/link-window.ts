/** The candidate budget still bounds expensive current proofs. A limited extra
 * prefix lets small overlays fill a page without scanning to the end of a list. */
export function linkScanLimit(candidates: number) {
  return candidates + 64;
}

export type LinkKey = [order: string, other: string, statement: string];

export function outboundKey(row: { order_key: string; target: string | null; statement: string }): LinkKey {
  return [row.order_key, row.target ?? '00000000-0000-0000-0000-000000000000', row.statement];
}

function compare(a: LinkKey, b: LinkKey) {
  // UTF-16 comparison disagrees with the projection's C order for astral characters.
  if (a[0] !== b[0]) return Buffer.compare(Buffer.from(a[0]), Buffer.from(b[0]));
  if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
  return a[2] === b[2] ? 0 : a[2] < b[2] ? -1 : 1;
}

/** Each ordered source supplies a raw window and one lookahead. The projection
 * already resolved Context ties. Keep that decision on a duplicate private key.
 * Never advance one input beyond the other's unconsumed lookahead. */
export function linkWindow<T extends { suppressed?: boolean }>(
  projected: readonly T[],
  personal: readonly T[],
  keyOf: (row: T) => LinkKey,
  rawLimit: number,
  candidates: number,
  descending = false,
) {
  const keys = [...projected, ...personal].map((row) => ({ row, key: keyOf(row) }));
  keys.sort((a, b) => (descending ? -1 : 1) * compare(a.key, b.key));
  const rows: T[] = [];
  let consumed = 0;
  let last: (typeof keys)[number] | undefined;
  for (const entry of keys) {
    const { row, key } = entry;
    if (last && compare(last.key, key) === 0) continue;
    if (consumed === rawLimit || (!row.suppressed && rows.length === candidates))
      return { rows, next: last?.row, capped: consumed === rawLimit };
    consumed++;
    last = entry;
    if (!row.suppressed) rows.push(row);
  }
  return { rows, next: undefined, capped: false };
}

/** Only private pages carry edge IDs. Give matching names distinct, stable references within the window. */
export function followReferences(rows: { id: string | undefined; name: string; unavailable?: boolean }[]) {
  const names = rows.map(({ name }) => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase());
  const counts = new Map<string, number>();
  const endings = new Set<string>();
  const repeated = new Set<string>();
  rows.forEach(({ id }, index) => {
    if (!id) return;
    const name = names[index]!;
    counts.set(name, (counts.get(name) ?? 0) + 1);
    const end = id.slice(-6);
    if (endings.has(end)) repeated.add(end);
    endings.add(end);
  });
  return rows.map(({ id, unavailable }, index) => {
    if (!id || (!unavailable && (counts.get(names[index]!) ?? 0) < 2)) return '';
    const end = id.slice(-6);
    return repeated.has(end) ? id : '…' + end;
  });
}

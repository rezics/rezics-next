export type Selection = { id: string; weight: string };

/** A shared index stores only version IDs and weights. Kernel still decides disclosure on every read. */
export function readSelection(value: string): Selection[] {
  if (value.length > 205) return [];
  const items = value.split(',');
  if (items.length < 2 || items.length > 5) return [];
  const selected: Selection[] = [];
  for (const item of items) {
    const parts = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})~([1-9][0-9]?|100)$/.exec(item);
    if (!parts || selected.some(({ id }) => id === parts[1])) return [];
    selected.push({ id: parts[1]!, weight: parts[2]! });
  }
  return selected;
}

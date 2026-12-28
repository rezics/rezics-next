export type TextKey = readonly [string, string?];

// Omitted second field is a single key. A selected second field with a blank value never matches.
// Separate maps keep even delimiter-like text literal and preserve the component order.
export function indexKeys(values: TextKey[]) {
  const index = new Map<string, Map<string | undefined, number[]>>();
  values.forEach(([first, second], position) => {
    if (!first.trim() || (second !== undefined && !second.trim())) return;
    const group = index.get(first) ?? new Map<string | undefined, number[]>();
    const positions = group.get(second) ?? [];
    positions.push(position);
    group.set(second, positions);
    index.set(first, group);
  });
  return ([first, second]: TextKey) => index.get(first)?.get(second);
}

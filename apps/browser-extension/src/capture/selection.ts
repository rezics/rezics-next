export const setLimit = 32;

export function validSelection(ids: readonly string[]) {
  if (!ids.length || ids.length > setLimit) return false;
  const seen = new Set<string>();
  for (const id of ids) {
    if (typeof id !== 'string' || !id || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

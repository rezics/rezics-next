const routedUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function checkInSubjectId(value: string): string | null {
  return routedUuid.test(value) ? value.toLowerCase() : null;
}

export function checkInRealmId(value: unknown): string | undefined {
  return typeof value === 'string' && routedUuid.test(value) ? value.toLowerCase() : undefined;
}

export function checkInSearch(search: Record<string, unknown>): { realm?: string | undefined } {
  // Router merges these fields over the original search. Clear malformed and repeated hints explicitly.
  return { realm: checkInRealmId(search.realm) };
}

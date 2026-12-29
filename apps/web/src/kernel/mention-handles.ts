/** Lookup syntax includes older handles that cannot be claimed today. */
export function isMentionHandle(handle: unknown): handle is string {
  return typeof handle === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(handle);
}

/** Match the current active handle. A redirect alone cannot select an account. */
export function matchesActiveHandle(handle: string) {
  return (account: { state: string; handle?: string | null }) =>
    'handle' in account &&
    account.state === 'active' &&
    account.handle !== null &&
    account.handle.toLowerCase() === handle.toLowerCase();
}

/** Index before filtering so a later duplicate cannot replace a concealed or unavailable identity. */
export function firstIdentityRows<T extends { id: string }>(rows: readonly T[]) {
  const identities = new Map<string, T>();
  for (const row of rows) {
    if (!identities.has(row.id)) identities.set(row.id, row);
  }
  return identities;
}

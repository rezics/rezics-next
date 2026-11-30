const canonicalExpiry = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

export function isRealmBanExpiry(value: unknown): value is string {
  if (typeof value !== 'string' || !canonicalExpiry.test(value)) return false;
  const time = new Date(value);
  return Number.isFinite(time.getTime()) && time.toISOString() === value;
}

/** The optional date input is explicitly UTC. Return null for an invalid nonempty draft. */
export function realmBanExpiryFromDraft(value: string): string | null | undefined {
  if (value === '') return undefined;
  const expiresAt = `${value}:00.000Z`;
  return isRealmBanExpiry(expiresAt) ? expiresAt : null;
}

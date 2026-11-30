/** Absolute UTC instant shared by the Realm ban request and disclosure contracts. */
export const realmBanExpiryPattern = '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$';

export function realmBanExpiry(value: string | null): string | null {
  return value === null ? null : new Date(value).toISOString();
}

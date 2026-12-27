/** One confidential Website client. Main and every in-place site each occupy one slot. */
export const WEBSITE_ORIGIN_LIMIT = 16;

// Canonical origins are ASCII. Allow https://, a full DNS name, :65535 and the commas between sites.
const maxListBytes = WEBSITE_ORIGIN_LIMIT * (8 + 253 + 6 + 1) - 1;

/** Bound the binding before parsing. Each consumer still checks exact origins and its own admission rules. */
export function websiteOriginFields(value: string): string[] | undefined {
  if (value.length > maxListBytes) return;
  // Keep one excess field to detect overflow without allocating every field of a malformed list.
  const fields = value.split(',', WEBSITE_ORIGIN_LIMIT + 1);
  return fields.length <= WEBSITE_ORIGIN_LIMIT ? fields : undefined;
}

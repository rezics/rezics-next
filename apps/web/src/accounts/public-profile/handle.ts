/** A safe canonical handle from the public Account route. */
export function isCanonicalPublicHandle(value: unknown): value is string {
  return typeof value === 'string' && !/\s/u.test(value) && /^[a-z0-9][a-z0-9_-]{0,63}$/u.test(value);
}

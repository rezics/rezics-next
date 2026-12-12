export type SessionReread = boolean | 'unless-prepared';

/** Apply only to a successful route read that explicitly identifies its prepared viewer.
 * This does not authorize a read or preserve data across visits. */
export function needsSessionRead(
  policy: SessionReread | undefined,
  loaderData: unknown,
  subject: string | null | undefined,
): boolean {
  if (policy !== 'unless-prepared') return policy === true;
  return (
    !subject ||
    !loaderData ||
    typeof loaderData !== 'object' ||
    !Object.hasOwn(loaderData, 'sessionReader') ||
    !('sessionReader' in loaderData) ||
    loaderData.sessionReader !== subject
  );
}

/** Reject ambiguous paths before URL normalization. Callers own the origin, destination, query and fragment. */
export function subjectReturnPathAllowed(value: string): boolean {
  const rawPath = value.split(/[?#]/u, 1)[0] ?? '';
  if (/%(?:2f|5c)/iu.test(rawPath)) return false;
  try {
    const decodedPath = decodeURIComponent(rawPath);
    return !(
      decodedPath.includes('\\') ||
      /[\u0000-\u001f\u007f]/u.test(decodedPath) ||
      decodedPath.split('/').some((segment) => segment === '.' || segment === '..') ||
      /%(?:25|2e|2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/iu.test(decodedPath)
    );
  } catch {
    return false;
  }
}

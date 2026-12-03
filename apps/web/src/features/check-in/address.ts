import { subjectReturnPathAllowed } from '../pages/graph-browser/public-address';
import { isLocale } from '../../paraglide/runtime.js';

const routedUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const checkInSubjectInputLimit = 2_048;

export function checkInSubjectId(value: string): string | null {
  return routedUuid.test(value) ? value.toLowerCase() : null;
}

export function checkInSpaceId(value: unknown): string | undefined {
  return typeof value === 'string' && routedUuid.test(value) ? value.toLowerCase() : undefined;
}

/** Extract identity from a pasted Subject address. Only the UUID goes to Kernel. */
export function checkInSubjectFromInput(input: string, origin?: string): string | null {
  if (input.length > checkInSubjectInputLimit) return null;
  const value = input.trim();
  const id = checkInSubjectId(value);
  if (id) return id;

  const absolute = /^https?:\/\/[^/?#]+/i;
  const rootRelative = value.startsWith('/') && !value.startsWith('//');
  if ((!rootRelative && (!origin || !absolute.test(value))) || /[\\\u0000-\u001f\u007f]/u.test(value)) return null;
  if (!subjectReturnPathAllowed(value.replace(absolute, ''))) return null;
  try {
    const site = origin ?? 'https://rezics.invalid';
    const url = new URL(value, site);
    if (url.origin !== site || url.username || url.password) return null;
    const parts = url.pathname.slice(1).replace(/\/$/u, '').split('/');
    if (isLocale(parts[0])) parts.shift();
    const [section, subject] = parts;
    return section === 'subjects' && subject && parts.every(Boolean) ? checkInSubjectId(subject) : null;
  } catch {
    return null;
  }
}

import { subjectReturnPathAllowed } from '../pages/graph-browser/public-address';
import { isLocale } from '../../paraglide/runtime.js';
import { checkInSubjectId } from './scope-address';

export const checkInSubjectInputLimit = 2_048;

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

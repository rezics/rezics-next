import { locales } from '../paraglide/runtime.js';

const exactId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const catalogueOrigin = 'https://rezics.com';

type PollSubjectLookup = { kind: 'name' } | { kind: 'invalid' } | { kind: 'exact'; subjectId: string };

/** Parse site addresses locally. Only a normalized Subject identity may reach the exact reader. */
export function pollSubjectLookup(input: string, siteOrigin: string): PollSubjectLookup {
  const value = input.trim();
  if (value.length > 2048) return { kind: 'invalid' };
  if (exactId.test(value)) return { kind: 'exact', subjectId: value.toLowerCase() };
  if (!value.startsWith('/') && !/^[a-z][a-z\d+.-]*:\/\//i.test(value)) return { kind: 'name' };
  if (value.startsWith('//')) return { kind: 'invalid' };
  try {
    const link = new URL(value, siteOrigin);
    if ((link.origin !== siteOrigin && link.origin !== catalogueOrigin) || link.username || link.password)
      return { kind: 'invalid' };
    const parts = link.pathname.split('/').slice(1);
    if (locales.some((locale) => locale === parts[0])) parts.shift();
    const [type, subjectId] = parts;
    const isCatalogueLink = type === 'subjects' || (type === 'id' && parts.slice(2).every((part) => part === ''));
    if (!isCatalogueLink || !subjectId || !exactId.test(subjectId)) return { kind: 'invalid' };
    return { kind: 'exact', subjectId: subjectId.toLowerCase() };
  } catch {
    return { kind: 'invalid' };
  }
}

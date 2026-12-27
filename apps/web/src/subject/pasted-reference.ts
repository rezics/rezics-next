import { siteLink } from '../paths/site-link';

export const referenceId = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

/** Route pasted links locally before any title lookup, including private and malformed addresses. */
export function addressOrId(input: string) {
  const value = input.trim();
  return (
    referenceId.test(value) ||
    /^[\/\\]/.test(value) ||
    /\b[a-z][a-z\d+.-]*:[\/\\]|\b(?:https?|mailto|blob|data):\S/i.test(value) ||
    /(?:^|\s)(?:www\.|(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?[/?#]|localhost:\d+[/?#])/i.test(value)
  );
}

/** Keep the original routed identity for comparison, including an old link after a merge. */
export function pastedReference(
  value: string,
  kind: 'subject' | 'realm',
  origin = globalThis.location?.origin ?? 'https://rezics.com',
) {
  const path = siteLink(value, origin)?.parts;
  if (!path) return referenceId.test(value.trim()) ? value.trim().toLowerCase() : value;
  const [route, target] = path;
  const allowed =
    kind === 'subject' ? route === 'subjects' || (route === 'id' && path.length === 2) : route === 'realms';
  return allowed && target && referenceId.test(target) ? target.toLowerCase() : value;
}

const exactId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type SubjectLookupInput = { kind: 'name' } | { kind: 'invalid' } | { kind: 'exact'; subjectId: string };

/** Parse site addresses locally. Only a normalized Subject identity may reach the exact reader. */
export function classifySubjectInput(input: string, siteOrigin: string): SubjectLookupInput {
  const value = input.trim();
  if (value.length > 2048) return { kind: 'invalid' };
  if (!addressOrId(value)) return { kind: 'name' };
  const subjectId = pastedReference(value, 'subject', siteOrigin);
  return exactId.test(subjectId) ? { kind: 'exact', subjectId } : { kind: 'invalid' };
}

import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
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

/** Only a plain Subject address or an explicit Global context can enter an anonymous reader. */
function publicEntryLink(text: string, origin: string) {
  const link = siteLink(text, origin);
  if (!link || link.parts.length > 3 || /[#\s]/u.test(text)) return false;
  // The URL parser can silently discard a path segment or an empty authority.
  if (/^https?:\/\/(?:\/|[^/?]*@)|\/(?:\.|%2e){1,2}(?:[/?]|$)/i.test(text)) return false;
  try {
    const slug = link.parts[2];
    if (slug !== undefined && !/^[\p{L}\p{M}\p{N}_-]+$/u.test(decodeURIComponent(slug))) return false;
  } catch {
    return false;
  }
  const query = text.indexOf('?');
  return query === -1 || text.slice(query) === `?context=${PAGE_GLOBAL_CONTEXT}`;
}

export function classifyPublicSubjectInput(input: string, origin: string): SubjectLookupInput {
  const text = input.trim();
  if (!text.isWellFormed()) return { kind: 'invalid' };
  const result = classifySubjectInput(text, origin);
  if (result.kind === 'exact' && !referenceId.test(text) && !publicEntryLink(text, origin)) return { kind: 'invalid' };
  return result;
}

import { siteLink } from '../paths/site-link';

const id = /^[a-f\d]{8}-[a-f\d]{4}-[78][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;

/** A thread's own identity is never its opening Post. Require one unambiguous Post. */
export function postFromLink(input: string, origin: string) {
  const link = siteLink(input, origin);
  if (!link) return;
  const { parts, search, hash } = link;
  const [kind, target, section, revision] = parts;
  if (!target || !id.test(target)) return;
  if (kind === 'posts' && parts.length === 4 && section === 'revisions' && revision && id.test(revision))
    return target.toLowerCase();
  if (kind !== 'threads' || parts.length > 3 || search.getAll('post').length > 1) return;
  const query = search.get('post')?.toLowerCase();
  const anchor = hash.startsWith('#post-') ? hash.slice(6).toLowerCase() : undefined;
  if (query !== undefined && anchor !== undefined && query !== anchor) return;
  const post = query ?? anchor;
  return post && id.test(post) ? post : undefined;
}

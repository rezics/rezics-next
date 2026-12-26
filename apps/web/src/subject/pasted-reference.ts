import { siteLink } from '../threads/post-link';

const id = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
/** Keep the original routed identity for comparison, including an old link after a merge. */
export function pastedReference(value: string, kind: 'subject' | 'realm') {
  const path = siteLink(value, window.location.origin)?.parts;
  if (!path) return id.test(value.trim()) ? value.trim().toLowerCase() : value;
  const [route, target] = path;
  const allowed =
    kind === 'subject' ? route === 'subjects' || (route === 'id' && path.length === 2) : route === 'realms';
  return allowed && target && id.test(target) ? target.toLowerCase() : value;
}

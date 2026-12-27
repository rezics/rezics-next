import { isZoneRoute, ZONE_PAGE_ID_PATTERN } from '@rezics/composition';
import { type PathPolicy, ROOT_NAMESPACE_ID } from '@rezics/operations/paths';
import { siteLink } from './site-link';
import { postFromLink } from '../threads/post-link';
import { publicPath, routedIdPattern } from './address';

const routed = new RegExp('^' + routedIdPattern + '$', 'i');
const pageKey = new RegExp(ZONE_PAGE_ID_PATTERN, 'i');
export const packageName = /^[a-z0-9][a-z0-9-]{0,62}\.[a-z0-9][a-z0-9._-]{0,95}$/;
export type DirectoryFamily = 'namespace' | 'zone' | 'zone-page';
export type PathChoice = {
  id: string;
  title: string;
  detail: string | null;
  page?: { id: string; route: string };
  home?: boolean;
  visibility?: 'private' | 'public';
  policy?: PathPolicy;
};
export type PathQuery = { id: string; route?: string } | { path: string; namespaceId?: string };

function exact(value: string | null | undefined) {
  return value && routed.test(value) ? value.toLowerCase() : null;
}

/** A manager URL names a namespace explicitly. A public URL goes through the Path resolver, even if its name looks like a UUID. */
export function directoryQuery(input: string, origin: string, family: DirectoryFamily): PathQuery | null {
  const value = input.trim();
  if (!value || value.length > 2048) return null;
  const direct = exact(value);
  if (direct) return direct === ROOT_NAMESPACE_ID ? null : { id: direct };
  const link = siteLink(value, origin);
  if (!link) return null;
  const { parts, search } = link;
  if (family === 'namespace' && (parts.join('/') === 'my/paths' || parts.join('/') === 'p')) {
    const id = search.getAll('namespaceId').length === 1 ? exact(search.get('namespaceId')) : null;
    return id && id !== ROOT_NAMESPACE_ID ? { id } : null;
  }
  if (family !== 'namespace' && parts[0] === 'zones') {
    const id = exact(parts[1]);
    const route = parts.slice(2).join('/');
    if (!id || !isZoneRoute(route) || (route && family === 'zone')) return null;
    return family === 'zone-page' ? { id, route } : { id };
  }
  if (search.getAll('namespaceId').length > 1 || search.getAll('path').length > 1) return null;
  return publicPath('/' + parts.join('/'), Object.fromEntries(search)) ?? null;
}

export type LinkFamily = 'post' | 'thread' | 'conversation' | 'launcher-package';

/** Never treat the containing thread as a Post or a release as a package. */
export function targetFromLink(input: string, origin: string, family: LinkFamily): string | null {
  const value = input.trim();
  if (!value || value.length > 2048) return null;
  if (family === 'launcher-package') {
    if (packageName.test(value)) return value;
    const link = siteLink(value, origin);
    const names = link?.search.getAll('launcherPackage');
    return link?.parts[0] === 'subjects' && exact(link.parts[1]) && names?.length === 1 && packageName.test(names[0]!)
      ? names[0]!
      : null;
  }
  const direct = exact(value);
  if (direct) return direct;
  if (family === 'post') return postFromLink(value, origin) ?? null;
  const link = siteLink(value, origin);
  if (!link || link.parts[0] !== (family === 'thread' ? 'threads' : 'conversations')) return null;
  if (link.parts.length > (family === 'thread' ? 3 : 2)) return null;
  return exact(link.parts[1]);
}

export function exactPage(value: string) {
  return pageKey.test(value.trim()) ? value.trim().toLowerCase() : null;
}

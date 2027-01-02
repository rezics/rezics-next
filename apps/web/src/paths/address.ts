import { PATH_MAX_BYTES, splitPublicPath, type PathFamily, type PathTarget } from '@rezics/operations/paths';
import { locales } from '../paraglide/runtime.js';

export const routedIdPattern = '[a-f0-9]{8}-[a-f0-9]{4}-[78][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}';
const routedId = new RegExp('^' + routedIdPattern + '$');
export type PathSearch = {
  owners?: 'yes';
  ownerId?: string;
  namespaceId?: string;
  family?: PathFamily;
  targetId?: string;
  zoneId?: string;
  prefix?: string;
  after?: string;
  rootsAfter?: string;
};

export function pathManagerHref(locale: string, search: PathSearch = {}) {
  const query = new URLSearchParams(search);
  return `/${locale}/my/paths${query.size ? '?' + query : ''}`;
}

export function selectedTarget(search: PathSearch): PathTarget | undefined {
  if (search.family && search.targetId)
    return { family: search.family, id: search.targetId, ...(search.zoneId ? { zoneId: search.zoneId } : {}) };
}

// Keep unrecognised children of application routes with those routes too. In particular,
// /settings/anything must never become a visitor-controlled link inside Settings.
const documentRoots = new Set([
  'access',
  'accounts',
  'achievements',
  'atlases',
  'benchmarks',
  'blogs',
  'books',
  'cards',
  'catalogue',
  'check-in',
  'cite',
  'collections',
  'contexts',
  'conversations',
  'creator',
  'curate',
  'discover',
  'discussions',
  'drafts',
  'economy',
  'editions',
  'entitlements',
  'favorites',
  'feeds',
  'geo',
  'geography',
  'imports',
  'inbox',
  'insights',
  'knowledge',
  'library',
  'logs',
  'messages',
  'moderation',
  'my',
  'offers',
  'operations',
  'orders',
  'organizations',
  'pages',
  'platform',
  'posts',
  'products',
  'rank',
  'realms',
  'review',
  'save',
  'search',
  'settings',
  'studio',
  'subjects',
  'templates',
  'threads',
  'zones',
  'p',
]);

/** An unprefixed application document can be opened on Main when leaving a product. */
export function isApplicationDocument(path: string) {
  const root = path.split('/', 2)[1];
  return Boolean(root && (documentRoots.has(root) || root.startsWith('@')));
}

const applicationRoots = new Set([
  ...documentRoots,
  'agents',
  'api',
  'checkout',
  'game-saves',
  'auth',
  'assets',
  'media',
  'sitemap',
  'v1',
  ...locales.map((locale) => locale.toLowerCase()),
]);

function direct(path: string) {
  if (path.startsWith('@')) return splitPublicPath(path) !== null;
  const root = path.split('/', 1)[0]!;
  return /^[a-z0-9][a-z0-9-]{0,63}$/i.test(root) && !applicationRoots.has(root.toLowerCase());
}

export function pathHref(locale: string, path: string, namespaceId?: string) {
  if (namespaceId) return `/${locale}/p?${new URLSearchParams({ namespaceId, path })}`;
  if (path.startsWith('@') && direct(path)) return `/${locale}/${path}`;
  return `/${locale}/${direct(path) ? '' : 'p/'}${path.split('/').map(encodeURIComponent).join('/')}`;
}

export function publicPath(pathname: string, search: Record<string, unknown>) {
  if (pathname === '/p' || pathname === '/p/') {
    if (
      typeof search.namespaceId !== 'string' ||
      typeof search.path !== 'string' ||
      !routedId.test(search.namespaceId) ||
      !search.path ||
      search.path.length > PATH_MAX_BYTES
    )
      return;
    return { namespaceId: search.namespaceId, path: search.path };
  }
  const explicit = pathname.startsWith('/p/');
  const segments = pathname.slice(explicit ? 3 : 1).split('/');
  if (segments.at(-1) === '') segments.pop();
  try {
    const decoded = segments.map(decodeURIComponent);
    if (decoded.some((segment) => !segment || segment === '.' || segment === '..' || /[/\\]/.test(segment))) return;
    const path = decoded.join('/');
    if (splitPublicPath(path) && (explicit || direct(path))) return { path };
  } catch {
    // Bad escapes are missing addresses.
  }
}

import { websiteOriginFields } from '../../../packages/auth-contract/src/website-origins.ts';
import { PAGE_GLOBAL_CONTEXT } from '../../../packages/composition/src/page-context.ts';
import { isZoneSubjectId } from './zones/destinations';

// Keep this module usable by release preparation before Web dependencies or generated locales exist.
export const productPaths = {
  notes: '/knowledge',
  studio: '/studio',
  dialogue: '/studio/conversations',
  research: '/knowledge/research',
  compare: '/catalogue/compare',
  cite: '/cite',
  lists: '/collections',
  rank: '/rank',
  worlds: '/atlases',
} as const;

export type ProductId = keyof typeof productPaths;
export const productIds = Object.keys(productPaths) as readonly ProductId[];

export function isProductId(key: unknown): key is ProductId {
  return typeof key === 'string' && Object.hasOwn(productPaths, key);
}

export const entryPaths = {
  ...productPaths,
  library: '/library',
  discussions: '/discussions',
  search: '/search',
  catalogue: '/discover',
  realms: '/realms/directory',
  zones: '/zones',
} as const;

export type ProductEntry = {
  origin: string;
  mode: 'site' | 'redirect';
} & ({ product: keyof typeof entryPaths } | { zoneId: string });

export type ProductEntryConfig = {
  PRODUCT_ENTRIES?: string;
  PUBLIC_ORIGIN?: string;
  SITE_ORIGINS?: string;
  AUTH_ISSUER?: string;
  NATIVE_SIGN_IN_ORIGIN?: string;
  KERNEL_ORIGIN?: string;
};

const dnsName = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function exactHttpsOrigin(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('https://')) return false;
  try {
    const url = new URL(value);
    return url.origin === value && !url.port && url.hostname.length <= 253 && dnsName.test(url.hostname);
  } catch {
    return false;
  }
}

function isEntryKey(value: unknown): value is keyof typeof entryPaths {
  return typeof value === 'string' && Object.hasOwn(entryPaths, value);
}

/** One invalid row invalidates the declaration. No matching prefix can survive a collision. */
export function parseProductEntries(env: ProductEntryConfig): ProductEntry[] | undefined {
  const raw = env.PRODUCT_ENTRIES;
  if (raw === undefined) return [];
  if (typeof raw !== 'string' || raw.length > 8192 || !exactHttpsOrigin(env.PUBLIC_ORIGIN)) return;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list) || list.length > 32) return;
    const reserved = new Set([env.PUBLIC_ORIGIN]);
    for (const service of [env.AUTH_ISSUER, env.NATIVE_SIGN_IN_ORIGIN, env.KERNEL_ORIGIN]) {
      if (service) reserved.add(new URL(service).origin);
    }
    const sites = websiteOriginFields(env.SITE_ORIGINS ?? '')?.map((site) => site.trim());
    if (!sites) return;
    const entries: ProductEntry[] = [];
    for (const row of list) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return;
      const { origin, product, zoneId, mode = 'redirect' } = row as Record<string, unknown>;
      if (!exactHttpsOrigin(origin) || reserved.has(origin)) return;
      reserved.add(origin);
      if (mode !== 'redirect' && mode !== 'site') return;
      if ((mode === 'site') !== sites.includes(origin)) return;
      if (Object.keys(row).length !== (Object.hasOwn(row, 'mode') ? 3 : 2)) return;
      if (isEntryKey(product)) entries.push({ origin, mode, product });
      else if (typeof zoneId === 'string' && zoneId.length === 36 && isZoneSubjectId(zoneId) && product === undefined)
        entries.push({ origin, mode, zoneId });
      else return;
    }
    if (
      entries.some((entry) => entry.mode === 'site') &&
      (sites.length !== new Set(sites).size || !sites.includes(env.PUBLIC_ORIGIN) || !sites.every(exactHttpsOrigin))
    )
      return;
    return entries;
  } catch {
    return;
  }
}

function under(pathname: string, root: string) {
  return pathname === root || pathname.startsWith(root + '/');
}

/** Route identity is independent of whether a deployment has any dedicated sites. */
export function productForPathname(pathname: string): ProductId | undefined {
  if (under(pathname, productPaths.dialogue) || under(pathname, '/conversations')) return 'dialogue';
  if (under(pathname, productPaths.research) || under(pathname, '/knowledge/documents')) return 'research';
  return productIds.find((key) => under(pathname, productPaths[key]));
}

/** Accept an ordinary pathname after removing at most one exact locale prefix. */
export function productOwnsPath(entry: ProductEntry, pathname: string): boolean {
  if (entry.mode !== 'site' || !pathname.startsWith('/') || pathname.includes('//')) return false;
  if (pathname === '/') return true;
  if (/[\\?#]|%(?:2f|5c|25|00)|(?:^|\/)\.{1,2}(?:\/|$)/i.test(pathname)) return false;
  if ('zoneId' in entry) return under(pathname, '/zones/' + entry.zoneId);
  const product = productForPathname(pathname);
  if (product) return product === entry.product;
  switch (entry.product) {
    case 'catalogue':
      return under(pathname, '/discover') || under(pathname, '/catalogue');
    case 'realms':
      return under(pathname, '/realms');
    case 'rank':
      // The draft opens on the same origin as the tab-local board and the user's browser saves.
      return pathname === '/discussions/new/' + PAGE_GLOBAL_CONTEXT;
    case 'discussions':
      return under(pathname, '/discussions') || under(pathname, '/threads');
    case 'zones':
      return under(pathname, '/zones') && !under(pathname, '/zones/preview');
    default:
      return under(pathname, entryPaths[entry.product]);
  }
}

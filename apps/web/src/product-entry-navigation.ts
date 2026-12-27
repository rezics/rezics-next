import { locales } from './paraglide/runtime.js';
import { isApplicationDocument } from './paths/address';
import { productOwnsPath, type ProductEntry } from './product-entry-config';

export type ProductSite = { entry: ProductEntry; website: string };

// Keep each SSR router bound only to the public destination admitted for this request.
const sites = new WeakMap<Request, ProductSite>();

export function recordProductSite(request: Request, site: ProductSite) {
  sites.set(request, site);
}

export function requestProductSite(request: Request) {
  return sites.get(request);
}

export function productRoute(pathname: string) {
  const first = pathname.split('/', 2)[1];
  const locale = locales.find((value) => value === first);
  return { locale, path: locale ? pathname.slice(locale.length + 1) || '/' : pathname };
}

/** Only a document destination can leave a site. Never relay arbitrary parameters, service paths or fragments. */
export function productExit(url: URL, website: string): string | undefined {
  const { path } = productRoute(url.pathname);
  if (path.includes('//') || /\\|%(?:2f|5c|25|00)/i.test(path)) return;
  if (path !== '/' && !isApplicationDocument(path)) return;
  if (path === '/library/entry' || /^\/orders\/[^/]+\/status$/.test(path)) return;
  const destination = new URL(website);
  destination.pathname = url.pathname;
  // Rebuild only the public selectors for the destination. Its route still validates the complete input.
  const copy = (...keys: string[]) => {
    for (const key of keys) {
      for (const value of url.searchParams.getAll(key)) destination.searchParams.append(key, value);
    }
  };
  if (path === '/search') copy('q');
  if (path === '/catalogue/compare') copy('left', 'right');
  if (path === '/conversations') copy('subjectId', 'role');
  if (/^\/conversations\/[^/]+$/.test(path)) copy('revisionId');
  if (/^\/knowledge\/documents\/[^/]+$/.test(path)) copy('revisionId', 'publicationId', 'sha256', 'blockId');
  return destination.href + '#';
}

/** The Home link deliberately exits. Typing the site's root into the browser still opens the product. */
export function productLink(url: URL, site: ProductSite | undefined): string {
  if (!site) return url.href;
  const { path } = productRoute(url.pathname);
  if (path !== '/' && productOwnsPath(site.entry, path)) return url.href;
  return productExit(url, site.website) ?? url.href;
}

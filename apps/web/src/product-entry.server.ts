import type { kernelClient } from './kernel/client';
import { baseLocale } from './paraglide/runtime.js';
import { productAssetResponse, type ProductAssets } from './product-entry-assets';
import {
  entryPaths,
  exactHttpsOrigin,
  parseProductEntries,
  productOwnsPath,
  type ProductEntry,
  type ProductEntryConfig,
} from './product-entry-config';
import { productExit, productRoute, recordProductSite } from './product-entry-navigation';
import { limitRead, type ReadRateLimitEnv } from './rate-limit/read';
import { shellZonePath } from './shell/community-navigation';
import { anonymousZoneFetch, readPublicZoneHome } from './zones/public-zone-read';

export type ProductEntryEnv = ProductEntryConfig &
  ReadRateLimitEnv & {
    RELEASE_DIGEST?: string;
    ASSETS?: ProductAssets;
  };

type Handlers = {
  client: typeof kernelClient;
  manifest(request: Request, url: URL, site: ProductEntry | undefined): Response | undefined;
  sessionApi(path: string): unknown;
  serve(request: Request, path: string, zoneReadAdmitted: boolean): Promise<Response>;
};

const headers = { 'cache-control': 'private, no-store', 'referrer-policy': 'no-referrer' };
const unavailable = (status = 404) => new Response(null, { status, headers });
const redirect = (location: string) => new Response(null, { status: 302, headers: { ...headers, location } });

// Only these endpoints are shared with Web. Their existing handlers still own identity, CSRF and disclosure.
function siteService(request: Request, path: string, site: ProductEntry, sessionApi: Handlers['sessionApi']) {
  const method = request.method;
  if (path === '/auth/sign-in' || path === '/auth/callback') return method === 'GET';
  if (path === '/auth/sign-out') return method === 'POST';
  if (path === '/auth/privacy-contact') return method === 'GET' || method === 'HEAD';
  if (/^\/_serverFn\/[^/]+$/.test(path)) return method === 'GET' || method === 'POST';
  if (path.startsWith('/api/presence/')) return method === 'POST';
  if (path === '/media' || path.startsWith('/media/video/api/') || path.startsWith('/media/interactive/'))
    return method === 'POST';
  if (path.startsWith('/media/')) return method === 'GET' || method === 'HEAD' || method === 'PUT';
  if (path === '/library/entry') return 'product' in site && site.product === 'library' && method === 'POST';
  return method === 'GET' && Boolean(sessionApi(path));
}

/** The first Web dispatch. A removed host must stay isolated even after the last configured entry disappears. */
export async function productEntryResponse(
  request: Request,
  env: ProductEntryEnv,
  handlers: Handlers,
): Promise<Response> {
  const url = new URL(request.url);
  const { origin, pathname } = url;
  const hosted = env.RELEASE_DIGEST !== undefined;
  const main = origin === env.PUBLIC_ORIGIN && exactHttpsOrigin(env.PUBLIC_ORIGIN);
  const entry = main ? undefined : parseProductEntries(env)?.find((candidate) => candidate.origin === origin);
  if (!entry && !main && (hosted || env.PRODUCT_ENTRIES !== undefined)) return unavailable();

  const read = request.method === 'GET' || request.method === 'HEAD';
  const site = entry?.mode === 'site' ? entry : undefined;
  if (!entry || site) {
    const manifest = handlers.manifest(request, url, site);
    if (manifest) return manifest;
    if (hosted || site) {
      const asset = await productAssetResponse(request, url, env.ASSETS, site);
      if (asset) return asset;
    }
    if (!entry) return handlers.serve(request, pathname, false);
    if (siteService(request, pathname, entry, handlers.sessionApi)) return handlers.serve(request, pathname, false);
    if (pathname === '/library/entry') return unavailable();
  }
  if (!read || !env.PUBLIC_ORIGIN) return unavailable();
  const { locale, path } = productRoute(pathname);
  if (path !== '/') {
    if (!site) return unavailable();
    if (locale && path === '/auth/sign-in' && request.method === 'GET') return handlers.serve(request, pathname, false);
    if (!productOwnsPath(site, path)) {
      // Do not distinguish a concealed Zone from guesses at neighboring Zone addresses.
      if ('zoneId' in site && path.startsWith('/zones/')) return unavailable();
      const exit = productExit(url, env.PUBLIC_ORIGIN, site);
      return exit ? redirect(exit) : unavailable();
    }
  }

  // Check every direct Zone visit, including deep links, before revealing its identity or looking in page cache.
  if ('zoneId' in entry) {
    const refused = await limitRead(request, env, 'ip:' + (request.headers.get('CF-Connecting-IP') ?? ''));
    if (refused) return refused;
    if (!env.KERNEL_ORIGIN) return unavailable(503);
    const zone = await readPublicZoneHome(
      handlers.client(locale ?? baseLocale, undefined, anonymousZoneFetch),
      entry.zoneId,
      request.signal,
    );
    if (!zone) return unavailable();
  }
  if (path !== '/') {
    recordProductSite(request, { entry, website: env.PUBLIC_ORIGIN });
    return handlers.serve(request, pathname, 'zoneId' in entry);
  }

  const start = 'product' in entry ? entryPaths[entry.product] : shellZonePath(entry.zoneId);
  const destination = (locale ? '/' + locale : '') + start;
  // Bare roots select a start, never an action. Passing unrelated query fields breaks strict workspace schemas.
  // Real workspace URLs keep their query. The empty fragment prevents inheritance across the entry redirect.
  return redirect((site ? origin : env.PUBLIC_ORIGIN) + destination + '#');
}

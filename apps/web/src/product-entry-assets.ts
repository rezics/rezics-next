import type { ProductEntry } from './product-entry-config';

export type ProductAssets = { fetch(request: Request): Promise<Response> };

const brand = new Set([
  '/favicon.svg',
  '/favicon.ico',
  '/apple-touch-icon.png',
  '/cards/default.png',
  '/rezics-192.png',
  '/rezics-512.png',
  '/rezics-maskable.png',
  '/manifest.webmanifest',
]);

// Worker-first routing must still serve the generated graph, brand and scoped offline shell.
// Agent guides have their own Web handler. Never probe the asset service with an application URL.
function isAsset(path: string, site: ProductEntry | undefined) {
  if (brand.has(path) || path.startsWith('/assets/')) return true;
  if (!site && path.startsWith('/sdk/')) return true;
  return (
    (!site || ('product' in site && site.product === 'studio')) &&
    (path === '/studio-offline' || path.startsWith('/studio-offline/'))
  );
}

const validators = [
  'accept-encoding',
  'if-match',
  'if-none-match',
  'if-modified-since',
  'if-unmodified-since',
  'if-range',
  'range',
];

export async function productAssetResponse(
  request: Request,
  url: URL,
  assets: ProductAssets | undefined,
  site: ProductEntry | undefined,
): Promise<Response | undefined> {
  if (!isAsset(url.pathname, site) || (request.method !== 'GET' && request.method !== 'HEAD')) return;
  if (!assets) return new Response(null, { status: 503, headers: { 'cache-control': 'private, no-store' } });
  const headers = new Headers();
  for (const name of validators) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  const asset = await assets.fetch(
    new Request(url.origin + url.pathname, {
      method: request.method,
      headers,
      redirect: 'manual',
      signal: request.signal,
    }),
  );
  if (asset.status !== 404) return asset;
  await asset.body?.cancel();
  // A miss resumes Main's usual routing. A product origin never falls through to Main.
}

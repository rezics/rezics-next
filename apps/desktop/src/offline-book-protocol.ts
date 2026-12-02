import { lstatSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { offlineBookFrame, offlineBookOrigin, offlineBookScheme } from './offline-book-bridge';

export { offlineBookFrame, offlineBookOrigin, offlineBookScheme };

const assetPrefix = `${offlineBookOrigin}/__rezics_offline__/`;
const assetPath = /^assets\/[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/u;
const maximumManifestBytes = 256 * 1024;
const binaryTypes: Readonly<Record<string, string>> = {
  '.avif': 'image/avif',
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};
const assetHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const documentHeaders = {
  ...assetHeaders,
  'Content-Type': 'text/html; charset=utf-8',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; " +
    "script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:",
};

function readAssets(root: string): ReadonlySet<string> | undefined {
  try {
    const path = join(root, 'asset-manifest.json');
    const stat = lstatSync(path);
    if (!stat.isFile() || stat.size > maximumManifestBytes) return;
    const files: unknown = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(files) || files.length === 0) return;
    const assets = new Set<string>();
    for (const file of files) {
      if (typeof file !== 'string' || !assetPath.test(file) || assets.has(file)) return;
      assets.add(file);
    }
    return assets;
  } catch {
    return;
  }
}

function packageAsset(url: string, assets: ReadonlySet<string> | undefined): string | undefined {
  if (!url.startsWith(assetPrefix)) return;
  const path = url.slice(assetPrefix.length);
  if (assets?.has(path)) return path;
}

/** Register on a dedicated offline Session. Deny its network independently of WebContents navigation guards. */
export function registerOfflineBookProtocol(
  partition: Pick<Electron.Session, 'protocol' | 'webRequest'>,
  assetRoot: string,
): boolean {
  const assets = readAssets(assetRoot);
  const document = join(assetRoot, 'mobile-offline.html');
  let html: Buffer<ArrayBuffer> | undefined;
  try {
    if (assets && lstatSync(document).isFile()) html = readFileSync(document);
  } catch {
    // The isolated renderer must not start from an incomplete package.
  }

  partition.webRequest.onBeforeRequest((request, done) => {
    const allowed =
      request.resourceType === 'mainFrame' ? offlineBookFrame(request.url) : packageAsset(request.url, assets);
    done({ cancel: !html || request.method !== 'GET' || !allowed });
  });
  partition.protocol.handle(offlineBookScheme, (request) => {
    if (!html || request.method !== 'GET') return new Response(null, { status: 404, headers: assetHeaders });
    if (offlineBookFrame(request.url)) return new Response(html, { headers: documentHeaders });
    const asset = packageAsset(request.url, assets);
    if (asset) {
      try {
        const file = join(assetRoot, asset);
        if (lstatSync(file).isFile()) {
          return new Response(readFileSync(file), {
            headers: {
              ...assetHeaders,
              'Content-Type': binaryTypes[extname(asset)] ?? 'application/octet-stream',
            },
          });
        }
      } catch {
        // Missing assets and unlisted paths have the same unavailable response.
      }
    }
    return new Response(null, { status: 404, headers: assetHeaders });
  });
  return html !== undefined;
}

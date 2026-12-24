import sharp from 'sharp';
import { readMark, renderPng, ico } from './index.mjs';

async function shareCard() {
  const mark = readMark('rezics').toString().trim().replace('<svg ', '<svg x="218" y="181" width="268" height="268" ');
  const artwork = `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1200" height="630" fill="#fff"/>
    ${mark}
    <text x="765" text-anchor="middle" y="361" font-family="sans-serif" font-weight="bold" font-size="120" fill="#19191b">REZICS</text>
  </svg>`;
  return sharp(Buffer.from(artwork)).png().toBuffer();
}

// Use the same public paths for development, client output and the fallback HTML document.
async function assets(site) {
  const files = new Map();
  function add(path, mime, bytes) {
    files.set(path, { mime, bytes });
  }
  add(site === 'auth' ? 'rezics-mark.svg' : 'favicon.svg', 'image/svg+xml', readMark('rezics'));
  if (site === 'auth') return files;
  add('favicon.ico', 'image/x-icon', await ico((size) => renderPng('rezics', size)));
  add('cards/default.png', 'image/png', await shareCard());
  add('apple-touch-icon.png', 'image/png', await renderPng('rezics', 180, { scale: 0.76, background: '#ffffff' }));
  const icons = [];
  for (const size of [192, 512]) {
    const src = 'rezics-' + size + '.png';
    add(src, 'image/png', await renderPng('rezics', size));
    icons.push({ src: '/' + src, sizes: size + 'x' + size, type: 'image/png', purpose: 'any' });
  }
  add('rezics-maskable.png', 'image/png', await renderPng('rezics', 512, { scale: 0.58, background: '#ffffff' }));
  icons.push({ src: '/rezics-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' });
  const manifest = {
    id: '/',
    name: 'REZICS',
    short_name: 'REZICS',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    icons,
  };
  add('manifest.webmanifest', 'application/manifest+json', Buffer.from(JSON.stringify(manifest)));
  return files;
}

export function brandAssets(site) {
  let output;
  const files = () => (output ??= assets(site));
  return {
    name: 'rezics-product-assets',
    async generateBundle() {
      if (this.environment.name !== 'client') return;
      for (const [fileName, { bytes }] of await files()) this.emitFile({ type: 'asset', fileName, source: bytes });
    },
    async configureServer(server) {
      const generated = await files();
      server.middlewares.use((request, response, next) => {
        const path = request.url?.split('?', 1)[0];
        const match = path?.startsWith('/') && generated.get(path.slice(1));
        if (!match || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
        response.setHeader('Content-Type', match.mime);
        response.setHeader('Cache-Control', 'no-cache');
        response.setHeader('Content-Length', match.bytes.length);
        response.end(request.method === 'HEAD' ? undefined : match.bytes);
      });
    },
  };
}

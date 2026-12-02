import { resolve } from 'node:path';
import type { Plugin } from 'vite';

const shell = '/studio-offline/';

function offlineWorker(cache: string, files: readonly string[]) {
  return `
const cacheName = ${JSON.stringify(cache)};
const assets = new Set(${JSON.stringify(files)});
const shell = ${JSON.stringify(shell)};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    try {
      for (const path of assets) {
        const response = await fetch(path, { credentials: 'omit', cache: 'reload', redirect: 'error' });
        const type = response.headers.get('Content-Type') || '';
        const expected = path === shell ? /text\\/html/i : path.endsWith('.js') ? /javascript/i
          : path.endsWith('.css') ? /text\\/css/i : /font|image|octet-stream/i;
        if (!response.ok || response.url !== new URL(path, self.location.origin).href || !expected.test(type)
          || response.headers.has('Set-Cookie') || /no-store|private/i.test(response.headers.get('Cache-Control') || ''))
          throw new Error('Invalid offline Studio asset');
        await cache.put(path, response);
      }
    } catch (error) {
      await caches.delete(cacheName);
      throw error;
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    await self.clients.claim();
    for (const key of await caches.keys()) {
      if (key.startsWith('rezics-studio-offline-') && key !== cacheName) await caches.delete(key);
    }
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || url.search || !assets.has(url.pathname)
    || (event.request.mode === 'navigate' && url.pathname !== shell)) return;
  event.respondWith(caches.open(cacheName).then(async (cache) => (
    await cache.match(url.pathname) ?? Response.error()
  )));
});
`.trim();
}

/** Emit a public shell and cache only its build-owned static asset graph. */
export function studioOfflineAssets(appRoot: string): Plugin {
  let entry: string;
  return {
    name: 'rezics-studio-offline-assets',
    apply: 'build',
    applyToEnvironment: ({ name }) => name === 'client',
    buildStart() {
      entry = this.emitFile({
        type: 'chunk',
        id: resolve(appRoot, 'src/studio/device-draft-offline-app.tsx'),
        name: 'studio-draft-offline',
      });
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const main = this.getFileName(entry);
        const files = new Set<string>();
        const styles = new Set<string>();
        function collect(name: string) {
          if (files.has(name)) return;
          const unit = bundle[name];
          if (!unit || !/^assets\/[a-zA-Z0-9._/-]+$/.test(name)) throw new Error('Invalid Studio offline output path');
          files.add(name);
          if (unit.type !== 'chunk') return;
          for (const css of unit.viteMetadata?.importedCss ?? []) {
            collect(css);
            styles.add(css);
          }
          for (const asset of unit.viteMetadata?.importedAssets ?? []) collect(asset);
          for (const dependency of [...unit.imports, ...unit.dynamicImports]) collect(dependency);
        }
        collect(main);
        this.emitFile({
          type: 'asset',
          fileName: shell.slice(1) + 'index.html',
          source: `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src data: blob:; font-src 'self'; form-action 'none'; base-uri 'none'">
  <title>Draft on this device · REZICS</title>
  ${[...styles].map((css) => `<link rel="stylesheet" href="/${css}">`).join('\n  ')}
  <script type="module" src="/${main}"></script>
</head>
<body>
  <div id="studio-offline"></div>
</body>
</html>
`,
        });
        this.emitFile({
          type: 'asset',
          fileName: shell.slice(1) + 'worker.js',
          source: offlineWorker('rezics-studio-offline-' + main, [shell, ...[...files].map((file) => '/' + file)]),
        });
      },
    },
  };
}

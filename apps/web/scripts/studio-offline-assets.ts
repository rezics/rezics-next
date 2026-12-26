import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { build, type Plugin } from 'vite';
import { clientModuleSelectorEsm } from './client-module-esm.ts';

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
      const paths = [...assets];
      async function store(path) {
        const response = await fetch(path, { credentials: 'omit', cache: 'reload', redirect: 'error' });
        const type = response.headers.get('Content-Type') || '';
        const expected = path === shell ? /text\\/html/i : path.endsWith('.js') ? /javascript/i
          : path.endsWith('.css') ? /text\\/css/i : /font|image|octet-stream/i;
        if (!response.ok || response.url !== new URL(path, self.location.origin).href || !expected.test(type)
          || response.headers.has('Set-Cookie') || /no-store|private/i.test(response.headers.get('Cache-Control') || ''))
          throw new Error('Invalid offline Studio asset');
        await cache.put(path, response);
      }
      // Finish every in-flight write before retiring a failed generation.
      for (let start = 0; start < paths.length; start += 3) {
        const batch = await Promise.allSettled(paths.slice(start, start + 3).map(store));
        const failure = batch.find((result) => result.status === 'rejected');
        if (failure) throw failure.reason;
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

async function buildOfflineShell(appRoot: string) {
  const result = await build({
    root: appRoot,
    base: shell,
    configFile: false,
    appType: 'custom',
    publicDir: false,
    envDir: false,
    logLevel: 'warn',
    // Offline Studio uses the shared Editor's built-in English picker.
    resolve: { conditions: ['module', 'browser', 'development|production', 'rezics-studio-offline'] },
    plugins: [react(), tailwindcss(), clientModuleSelectorEsm()],
    build: {
      write: false,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      rolldownOptions: { input: resolve(appRoot, 'src/studio/device-draft-offline-app.tsx') },
    },
  });
  if (!('output' in result)) throw new Error('Expected one Studio offline build output');

  const files = new Set(result.output.map(({ fileName }) => fileName));
  const styles = new Set<string>();
  const entries: string[] = [];
  for (const file of result.output) {
    if (!/^assets\/(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*[a-zA-Z0-9_-][a-zA-Z0-9._-]*$/.test(file.fileName))
      throw new Error(`Invalid Studio offline output path: ${file.fileName}`);
    if (file.type !== 'chunk') continue;
    // Check module identities before hashing hides the locale or merges datasets into one chunk.
    for (const id of Object.keys(file.modules)) {
      const dataset = id.replaceAll('\\', '/').match(/\/emojibase-data\/([^/]+)\/(?:data|messages)\.json(?:\?|$)/);
      if (dataset && dataset[1] !== 'en') throw new Error(`Unexpected Studio offline emoji locale: ${dataset[1]}`);
    }
    if (file.isEntry) entries.push(file.fileName);
    const css = file.viteMetadata?.importedCss ?? [];
    const assets = file.viteMetadata?.importedAssets ?? [];
    for (const dependency of [...file.imports, ...file.dynamicImports, ...css, ...assets]) {
      if (!files.has(dependency)) throw new Error(`Studio offline output has an unpackaged dependency: ${dependency}`);
    }
    for (const path of css) styles.add(path);
  }
  const [main] = entries;
  if (entries.length !== 1 || main === undefined) throw new Error('Expected one Studio offline script');

  return {
    files: result.output.map((file) => ({
      fileName: shell.slice(1) + file.fileName,
      source: file.type === 'chunk' ? file.code : file.source,
    })),
    main: shell + main,
    styles: [...styles].map((path) => shell + path),
  };
}

/** Package the isolated shell as assets so Start sees only the Website's client entry. */
export function studioOfflineAssets(appRoot: string): Plugin {
  return {
    name: 'rezics-studio-offline-assets',
    apply: 'build',
    applyToEnvironment: ({ name }) => name === 'client',
    generateBundle: {
      order: 'post',
      async handler() {
        const { files, main, styles } = await buildOfflineShell(appRoot);
        for (const file of files) this.emitFile({ type: 'asset', ...file });
        const paths = [shell, ...files.map(({ fileName }) => '/' + fileName).sort()];
        const document = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <meta name="referrer" content="no-referrer">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src data: blob:; font-src 'self'; form-action 'none'; base-uri 'none'">
  <title>Draft on this device · REZICS</title>
  ${styles.map((css) => `<link rel="stylesheet" href="${css}">`).join('\n  ')}
  <script type="module" src="${main}"></script>
</head>
<body>
  <div id="studio-offline"></div>
</body>
</html>
`;
        const cacheGeneration = createHash('sha256')
          .update(JSON.stringify([document, offlineWorker('', paths)]))
          .digest('hex');
        this.emitFile({
          type: 'asset',
          fileName: shell.slice(1) + 'index.html',
          source: document,
        });
        this.emitFile({
          type: 'asset',
          fileName: shell.slice(1) + 'worker.js',
          source: offlineWorker('rezics-studio-offline-' + cacheGeneration, paths),
        });
      },
    },
  };
}

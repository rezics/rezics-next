import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import manifest from './extension/manifest.json' with { type: 'json' };

function extensionIcons(): Plugin {
  return {
    name: 'vault-extension-icons',
    apply: 'build',
    async generateBundle() {
      const { renderPng } = await import('@rezics/brand-tools');
      for (const [size, fileName] of Object.entries(manifest.icons)) {
        this.emitFile({ type: 'asset', fileName, source: await renderPng('vault', Number(size)) });
      }
    },
  };
}

function offline(): Plugin {
  return {
    name: 'vault-offline',
    apply: 'build',
    enforce: 'post',
    writeBundle(options) {
      if (!options.dir) return;
      const dir = options.dir;
      const assets = readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((asset) => asset === 'index.html' || /^assets[\\/].+/.test(asset))
        .map((asset) => asset.replaceAll('\\', '/'))
        .sort();
      const version = createHash('sha256')
        .update(assets.join('\n'))
        .update(readFileSync(dir + '/index.html'))
        .digest('hex');
      const source =
        `const assets = ${JSON.stringify(assets)}, version = "${version}";\n` +
        readFileSync(new URL('./offline.js', import.meta.url), 'utf8');
      writeFileSync(dir + '/sw.js', source);
    },
  };
}

export default defineConfig(({ mode }) => {
  if (mode === 'provider') {
    // System providers run without a network origin. Ship one classic script
    // so WebKit can load signed bundle resources without module fetches.
    return {
      base: './',
      publicDir: 'provider',
      plugins: [tailwindcss()],
      define: { 'process.env.NODE_ENV': JSON.stringify('production') },
      worker: { format: 'es' as const },
      build: {
        outDir: 'dist-provider',
        target: 'es2022',
        lib: {
          entry: 'src/provider-entry.tsx',
          name: 'VaultProviderUI',
          formats: ['iife' as const],
          fileName: () => 'provider.js',
          cssFileName: 'provider',
        },
      },
    };
  }
  const extension = mode === 'extension';
  const host = process.env.TAURI_DEV_HOST || '127.0.0.1';
  const port = 1470;
  return {
    base: './',
    define: {
      'import.meta.env.TAURI_ENV_PLATFORM': JSON.stringify(process.env.TAURI_ENV_PLATFORM ?? ''),
      'import.meta.env.TAURI_ENV_ARCH': JSON.stringify(process.env.TAURI_ENV_ARCH ?? ''),
    },
    worker: { format: 'es' },
    optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
    publicDir: extension ? 'extension' : false,
    plugins: [tailwindcss(), extension ? extensionIcons() : offline()],
    server: {
      host,
      port,
      strictPort: true,
      // Mobile WebViews proxy the page through a local origin. Reach Vite directly for live updates.
      ws: process.env.TAURI_DEV_HOST ? { protocol: 'ws', host, clientPort: port } : undefined,
      watch: { ignored: ['**/src-tauri/**'] },
    },
    build: {
      // The hosted pages allow only same-origin images and fonts.
      assetsInlineLimit: (file) => (file.endsWith('vault.svg') || file.endsWith('.woff2') ? false : undefined),
      outDir: extension ? 'dist-extension' : 'dist',
      target: 'es2022',
    },
  };
});

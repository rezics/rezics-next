import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { defineConfig, type Plugin, type UserConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { ensureMessagesReady } from './scripts/messages-ready.ts';

const appRoot = fileURLToPath(new URL('.', import.meta.url));

function offlineAssetManifest(): Plugin {
  return {
    name: 'mobile-offline-asset-manifest',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const paths = Object.keys(bundle).filter((path) => path.startsWith('assets/')).sort();
        if (paths.length === 0) this.error('The offline reader has no packaged assets.');
        this.emitFile({ type: 'asset', fileName: 'asset-manifest.json', source: JSON.stringify(paths) });
      },
    },
  };
}

export default defineConfig(async (): Promise<UserConfig> => {
  if (await ensureMessagesReady(appRoot)) throw new Error('Web messages are unavailable for offline packaging');
  return {
    root: appRoot,
    base: '/__rezics_offline__/',
    publicDir: false,
    plugins: [react(), tailwindcss(), offlineAssetManifest()],
    build: {
      outDir: resolve(appRoot, '../mobile/android/app/src/debug/assets/offline-reader'),
      emptyOutDir: true,
      assetsDir: 'assets',
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
      rolldownOptions: {
        input: resolve(appRoot, 'mobile-offline.html'),
        output: { sanitizeFileName: (name: string) => name.replace(/[^a-zA-Z0-9._-]/g, '_') },
      },
    },
  };
});

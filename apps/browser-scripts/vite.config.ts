import { extensionArtwork, extensionIcons } from '@rezics/brand-tools';
import manifest from './manifest.json';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    {
      name: 'scripts-mark',
      async generateBundle() {
        for (const asset of await extensionArtwork('rezics')) this.emitFile(asset);
        const published = {
          ...manifest,
          icons: extensionIcons,
          action: { ...manifest.action, default_icon: extensionIcons },
        };
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(published, null, 2) });
      },
    },
  ],
  build: {
    target: 'chrome138',
    modulePreload: false,
    rolldownOptions: {
      input: { manager: resolve('index.html'), worker: resolve('src/worker.ts') },
      output: { entryFileNames: '[name].js' },
    },
  },
});

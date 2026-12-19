import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    {
      name: 'scripts-mark',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'mark.png', source: readFileSync('../launcher/assets/rezics.png') });
      },
    },
  ],
  build: {
    target: 'chrome138',
    assetsInlineLimit: 0,
    modulePreload: false,
    rolldownOptions: {
      input: { manager: resolve('index.html'), worker: resolve('src/worker.ts') },
      output: { entryFileNames: '[name].js' },
    },
  },
});

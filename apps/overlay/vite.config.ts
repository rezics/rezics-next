import { ico, renderPng } from '@rezics/brand-tools';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    {
      name: 'rezics-overlay-artwork',
      async generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'favicon.ico',
          source: await ico((size) => renderPng('rezics', size)),
        });
      },
    },
  ],
  build: {
    outDir: '.temp/ui',
    assetsInlineLimit: (path) => path.endsWith('manrope-latin-wght-normal.woff2'),
    rolldownOptions: {
      output: { entryFileNames: 'overlay.js', assetFileNames: 'overlay[extname]' },
    },
  },
});

import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import sharp from 'sharp';
import { defineConfig } from 'vite';

// Chromium needs a raster action icon. Ship the same mark as Web in every profile.
const mark = readFileSync(new URL('../web/public/favicon.svg', import.meta.url));

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    {
      name: 'rezics-browser-mark',
      async buildStart() {
        this.emitFile({ type: 'asset', fileName: 'mark.svg', source: mark });
        this.emitFile({
          type: 'asset',
          fileName: 'mark.png',
          source: await sharp(mark).resize(48, 48).ensureAlpha().png().toBuffer(),
        });
      },
    },
  ],
  build: {
    target: 'esnext',
    // The component permits local fonts only. Keep small subsets out of data URLs.
    assetsInlineLimit: 0,
    modulePreload: false,
    rolldownOptions: {
      input: { index: 'index.html', assistant: 'assistant.html', agent: 'src/agent/worker.js' },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name][extname]',
      },
    },
  },
});

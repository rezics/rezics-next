import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { KeyRound, Sparkles } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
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
        // Native action buttons have no label in the toolbar. Match their in-page controls.
        for (const [name, icon] of Object.entries({ ask: Sparkles, vault: KeyRound })) {
          const svg = renderToStaticMarkup(createElement(icon, { size: 48, color: '#737373', strokeWidth: 2.4 }));
          this.emitFile({
            type: 'asset',
            fileName: name + '.png',
            source: await sharp(Buffer.from(svg)).png().toBuffer(),
          });
        }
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

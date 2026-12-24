import { extensionArtwork, extensionIcons, renderPng } from '@rezics/brand-tools';
import manifest from './manifest.json' with { type: 'json' };
import app from './package.json' with { type: 'json' };
import tailwindcss from '@tailwindcss/vite';
import { Sparkles } from 'lucide-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
    tailwindcss(),
    {
      name: 'rezics-browser-mark',
      async buildStart() {
        for (const asset of await extensionArtwork('browser')) this.emitFile(asset);
        // Preserve the internal extension revision. Show the actual Browser release to people.
        const published = { ...manifest, icons: extensionIcons, version_name: app.version };
        this.emitFile({ type: 'asset', fileName: 'manifest.json', source: JSON.stringify(published, null, 2) });
        this.emitFile({ type: 'asset', fileName: 'vault.png', source: await renderPng('vault', 48) });
        const ask = renderToStaticMarkup(createElement(Sparkles, { size: 48, color: '#737373', strokeWidth: 2.4 }));
        this.emitFile({ type: 'asset', fileName: 'ask.png', source: await sharp(Buffer.from(ask)).png().toBuffer() });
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

import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  define: { __REZICS_MOCK_LOGIN__: JSON.stringify(process.argv.includes('--debug')) },
  plugins: [tailwindcss()],
  build: { outDir: '.temp/app/renderer', assetsInlineLimit: 0, sourcemap: process.argv.includes('--debug') },
});

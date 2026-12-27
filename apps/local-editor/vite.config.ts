import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss()],
  // Resolve the same CommonMark package as Document, including in the outline worker.
  resolve: { tsconfigPaths: true },
  server: { host: '127.0.0.1', port: 1422, strictPort: true },
  build: { outDir: '.temp/ui' },
});

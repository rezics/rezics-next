import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Storybook resolves public assets before viteFinal. Keep Connect's worker and manifest out of the catalogue.
export default defineConfig({
  publicDir: false,
  worker: { format: 'es' },
  define: {
    'import.meta.env.REZICS_WEB_ORIGIN': JSON.stringify('https://rezics.com'),
    'import.meta.env.GOOGLE_DOCS': 'true',
  },
  resolve: { dedupe: ['react', 'react-dom'] },
  plugins: [tailwindcss()],
});

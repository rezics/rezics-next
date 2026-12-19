import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

function offline(): Plugin {
  return {
    name: 'vault-offline',
    apply: 'build',
    enforce: 'post',
    writeBundle(options) {
      if (!options.dir) return;
      const dir = options.dir;
      const assets = readdirSync(dir, { recursive: true })
        .filter((asset) => asset === 'index.html' || /^assets[\\/].+/.test(asset))
        .map((asset) => asset.replaceAll('\\', '/'))
        .sort();
      const version = createHash('sha256')
        .update(assets.join('\n'))
        .update(readFileSync(dir + '/index.html'))
        .digest('hex');
      const source =
        `const assets = ${JSON.stringify(assets)}, version = "${version}";\n` +
        readFileSync(new URL('./offline.js', import.meta.url), 'utf8');
      writeFileSync(dir + '/sw.js', source);
    },
  };
}

export default defineConfig(({ mode }) => {
  const extension = mode === 'extension';
  return {
    base: './',
    worker: { format: 'es' },
    optimizeDeps: { exclude: ['@sqlite.org/sqlite-wasm'] },
    publicDir: extension ? 'extension' : false,
    plugins: [tailwindcss(), !extension && offline()],
    server: { host: '127.0.0.1', port: 1470, strictPort: true },
    build: { outDir: extension ? 'dist-extension' : 'dist', target: 'es2022' },
  };
});

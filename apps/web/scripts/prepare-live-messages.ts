import { createServer } from 'vite';
import {
  appMessagePlugin,
  catalogueLocaleModules,
  paraglideViteOptions,
  prepareCatalogueRuntime,
} from './paraglide-vite.ts';

// Use the installed plugin's own input/output-validated cache. A standalone compile produces a different
// cache identity and cannot prime that cache. No app routes, optimizer, listener or Cloudflare runtime is needed.
const compact = process.env[catalogueLocaleModules] === '1';
const server = await createServer({
  configFile: false,
  root: process.cwd(),
  cacheDir: '.temp/paraglide-vite',
  plugins: appMessagePlugin(process.cwd(), paraglideViteOptions(compact)),
  server: { middlewareMode: true, watch: null, hmr: false },
  optimizeDeps: { noDiscovery: true, include: [] },
});
try {
  await server.environments.client!.pluginContainer.buildStart({});
} finally {
  await server.close();
}

if (compact) await prepareCatalogueRuntime(process.cwd());

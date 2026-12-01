import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';

const specifier = 'use-sync-external-store/shim/with-selector';
const adapterPath = fileURLToPath(new URL('../src/kernel/use-sync-external-store-with-selector.ts', import.meta.url));

/** Resolves installed selector CommonJS shims to the Web ESM adapter in every Vite environment. */
export function clientModuleSelectorEsm(): Plugin {
  const adapterUrl = adapterPath.replace(/\\/g, '/');
  return {
    name: 'web-selector-esm',
    enforce: 'pre',
    resolveId(id) {
      if (id === specifier || id === `${specifier}.js`) return adapterPath;
      return null;
    },
    load(id) {
      const path = (id.split('?')[0] ?? id).replace(/\\/g, '/');
      if (path.endsWith('/use-sync-external-store/shim/index.js'))
        return { code: "export { useSyncExternalStore } from 'react';\n", map: null };
      if (path.endsWith('/use-sync-external-store/shim/with-selector.js'))
        return { code: `export * from ${JSON.stringify(adapterUrl)};\n`, map: null };
      return null;
    },
  };
}

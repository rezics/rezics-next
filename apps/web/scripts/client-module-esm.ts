import type { Plugin } from 'vite';
import { minifySync, transformSync } from 'rolldown/utils';

/** Resolve environment switches in CommonJS entry points before bundled dev follows both require edges. */
export function clientPackageConditions(): Plugin {
  return {
    name: 'web-client-package-conditions',
    enforce: 'pre',
    applyToEnvironment(environment) {
      return environment.name === 'client' && !environment.config.keepProcessEnv;
    },
    transform: {
      filter: { id: /\/node_modules\/.*\.[cm]?js$/, code: /module\.exports\s*=\s*require\(/ },
      handler(code, id) {
        if (!code.includes('process.env.NODE_ENV')) return;
        const { define, mode } = this.environment.config;
        const value = define?.['process.env.NODE_ENV'] ?? JSON.stringify(process.env.NODE_ENV || mode);
        if (typeof value !== 'string') return;
        const defined = transformSync(id, code, {
          define: { 'process.env.NODE_ENV': value },
          sourceType: 'unambiguous',
          sourcemap: true,
        });
        if (defined.errors.length) this.error(defined.errors[0]!.message);
        const folded = minifySync(id, defined.code, {
          ...(defined.map && { inputMap: defined.map }),
          sourcemap: true,
          module: false,
          compress: { dropDebugger: false, keepNames: { function: true, class: true } },
          mangle: false,
          codegen: { removeWhitespace: false, legalComments: 'inline' },
        });
        if (folded.errors.length) this.error(folded.errors[0]!.message);
        return { code: folded.code, map: folded.map ?? null };
      },
    },
  };
}

/** Resolves installed selector CommonJS shims to the Web ESM adapter in every Vite environment. */
export function clientModuleSelectorEsm(specifier: string, adapterPath: string): Plugin {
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
        return { code: `export { useSyncExternalStoreWithSelector } from ${JSON.stringify(adapterUrl)};\n`, map: null };
      return null;
    },
  };
}

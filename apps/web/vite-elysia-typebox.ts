import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
import { esmExports } from './scripts/vite-packages.ts';

const client = createRequire(createRequire(import.meta.url).resolve('@rezics/client'));
const typebox = esmExports(client, 'typebox');
const imports = new Map([...esmExports(client, 'elysia'), ...esmExports(client, '@elysia/eden'), ...typebox]);

// Vite aliases also match subpaths. Resolve the specific entries before the package root.
export const typeboxAliases = [...typebox]
  .map(([find, replacement]) => ({ find, replacement }))
  .sort((a, b) => b.find.length - a.find.length || a.find.localeCompare(b.find));

/** Load Elysia's static TypeBox modules in both Vite graphs. This avoids the lazy Node require path. */
export function elysiaWorkerdTypebox(): Plugin {
  return {
    name: 'elysia-workerd-typebox',
    enforce: 'pre',
    resolveId(id) {
      return imports.get(id) ?? null;
    },
    load(id) {
      const file = id.split('?', 1)[0]!.replaceAll('\\', '/');
      const loader = /\/elysia\/dist\/type\/(typebox-type|typebox-value)\.m?js$/u.exec(file);
      if (!loader) return null;
      return { code: `export * from './${loader[1]}-live.mjs';\n`, map: null };
    },
  };
}

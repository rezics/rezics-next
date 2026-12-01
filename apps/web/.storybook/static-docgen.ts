import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

type Docgen = { actualName?: string; definedInFile?: string } & Record<string, unknown>;
type ComponentManifest = { components: Record<string, { reactDocgen?: Docgen }> };

/** Reuse the selected components' published props for browser Controls and Docs. */
export function staticDocgen(output: string): Plugin {
  const byFile = new Map<string, Map<string, Record<string, unknown>>>();
  return {
    name: 'rezics:storybook-static-docgen',
    enforce: 'pre',
    async buildStart() {
      const file = resolve(output, 'manifests/components.json');
      const manifest = JSON.parse(await readFile(file, 'utf8')) as ComponentManifest;
      for (const { reactDocgen } of Object.values(manifest.components)) {
        if (!reactDocgen) continue;
        const { actualName, definedInFile, ...docs } = reactDocgen;
        if (!definedInFile || !actualName || !/^[$A-Z_a-z][$\w]*$/.test(actualName)) continue;
        const exports = byFile.get(definedInFile) ?? new Map();
        exports.set(actualName, docs);
        byFile.set(definedInFile, exports);
      }
    },
    transform(source, id) {
      const entries = byFile.get(id);
      if (!entries) return;
      const annotations = Array.from(
        entries,
        ([name, docs]) =>
          `if (typeof ${name} === 'function' || (typeof ${name} === 'object' && ${name} !== null)) ${name}.__docgenInfo = ${JSON.stringify(docs)};`,
      );
      return { code: `${source}\n${annotations.join('\n')}\n`, map: null };
    },
  };
}

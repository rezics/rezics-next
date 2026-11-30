import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/** Dev HMR keeps module namespaces alive. Follow Lucide's installed public aliases directly to its icon subpaths. */
export function devIconImports(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('lucide-react/package.json'));
  const barrel = readFileSync(join(root, 'dist/esm/lucide-react.mjs'), 'utf8');
  const paths = new Map<string, string>();
  for (const row of barrel.matchAll(/^export \{ ([^{}]+) \} from '\.\/icons\/([^'/]+)\.mjs';/gm)) {
    for (const binding of row[1]!.split(', ')) {
      const name = /^default as (\w+)$/.exec(binding)?.[1];
      if (name) paths.set(name, 'lucide-react/icons/' + row[2]);
    }
  }
  return {
    name: 'dev-icon-imports',
    enforce: 'post',
    transform(code, id) {
      if (!code.includes('lucide-react') || !/\.[cm]?[jt]sx?(?:$|\?)/.test(id)) return;
      let output = code;
      // Replace import declarations only. Unrestricted namespaces and Lucide's non-icon exports keep normal semantics.
      for (const node of this.parse(code).body.toReversed()) {
        if (node.type !== 'ImportDeclaration' || node.source.value !== 'lucide-react' || !node.specifiers.length)
          continue;
        const imports: string[] = [];
        for (const specifier of node.specifiers) {
          if (specifier.type !== 'ImportSpecifier' || specifier.imported.type !== 'Identifier') break;
          const path = paths.get(specifier.imported.name);
          if (!path) break;
          imports.push('import ' + specifier.local.name + ' from ' + JSON.stringify(path) + ';');
        }
        if (imports.length === node.specifiers.length)
          output = output.slice(0, node.start) + imports.join(' ') + output.slice(node.end);
      }
      if (output !== code) return { code: output, map: null };
    },
  };
}

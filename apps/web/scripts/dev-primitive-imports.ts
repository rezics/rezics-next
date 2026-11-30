import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { Visitor, type ESTree } from 'rolldown/utils';
import type { Plugin } from 'vite';

type Part = { path: string; binding: string };

function publicParts(entry: string, namespace: string): Map<string, Part> {
  const parts = new Map<string, Part>();
  const barrel = readFileSync(entry, 'utf8');
  const exports = [...barrel.matchAll(/^export \* as (\w+) from "([^"]+)";$/gm)];
  const target = exports.find((match) => match[1] === namespace)?.[2];
  if (!target) return parts;
  const index = resolve(dirname(entry), target);
  for (const [, binding, name, path] of readFileSync(index, 'utf8').matchAll(
    /^export \{ (\w+) as (\w+) \} from "([^"]+)";$/gm,
  ))
    parts.set(name!, { binding: binding!, path: resolve(dirname(index), path!) });
  return parts;
}

/** Bundled development retains barrel exports for HMR. Import the public primitive parts used by each UI wrapper. */
export function devPrimitiveImports(): Plugin {
  const catalogues = new Map<string, Map<string, Part>>();
  const modules = new Map<string, string>();
  const prefix = 'virtual:rezics-base-ui/';
  return {
    name: 'dev-primitive-imports',
    enforce: 'post',
    applyToEnvironment: (environment) => environment.name === 'client',
    resolveId(source) {
      if (modules.has(source)) return '\0' + source;
    },
    load(id) {
      if (id.startsWith('\0' + prefix)) return modules.get(id.slice(1));
    },
    async transform(code, id) {
      if (!code.includes('@base-ui/react/') || !/\/[\w.-]+\.[jt]sx?(?:$|\?)/.test(id) || id.includes('/node_modules/'))
        return;
      const ast = this.parse(code);
      const original = code;
      for (const declaration of ast.body.toReversed()) {
        if (declaration.type !== 'ImportDeclaration' || declaration.specifiers.length !== 1) continue;
        const source = declaration.source.value;
        const specifier = declaration.specifiers[0]!;
        if (
          !/^@base-ui\/react\/[a-z-]+$/.test(source) ||
          specifier.type !== 'ImportSpecifier' ||
          specifier.imported.type !== 'Identifier'
        )
          continue;
        const local = specifier.local.name;
        const members = new Set<string>();
        const objects = new Set<number>();
        let unrestricted = false;
        const readsReceiver = (node: ESTree.Node) =>
          node.type === 'MemberExpression' && node.object.type === 'Identifier' && node.object.name === local;
        new Visitor({
          MemberExpression(node) {
            if (
              !node.computed &&
              node.property.type === 'Identifier' &&
              node.object.type === 'Identifier' &&
              node.object.name === local
            ) {
              objects.add(node.object.start);
              members.add(node.property.name);
            }
          },
          CallExpression(node) {
            // A namespace method can inspect its receiver.
            const callee = node.callee;
            if (readsReceiver(callee)) unrestricted = true;
            if (callee.type === 'Identifier' && callee.name === 'eval') unrestricted = true;
          },
          TaggedTemplateExpression(node) {
            if (readsReceiver(node.tag)) unrestricted = true;
          },
          Identifier(node) {
            if (
              node.name === local &&
              (node.start < declaration.start || node.end > declaration.end) &&
              !objects.has(node.start)
            )
              unrestricted = true;
          },
        }).visit(ast as ESTree.Program);
        if (unrestricted || !members.size) continue;
        const entry = await this.resolve(source, id, { skipSelf: true });
        if (!entry?.id.endsWith('.mjs') || entry.external) continue;
        const key = entry.id + '#' + specifier.imported.name;
        let parts = catalogues.get(key);
        if (!parts) {
          const pkg = createRequire(entry.id)('@base-ui/react/package.json');
          if (pkg.sideEffects !== false) continue;
          parts = publicParts(entry.id, specifier.imported.name);
          catalogues.set(key, parts);
        }
        if (![...members].every((name) => parts.has(name))) continue;
        const body = [...members]
          .sort()
          .map((name) => {
            const part = parts.get(name)!;
            return `export { ${part.binding} as ${name} } from ${JSON.stringify(part.path)};`;
          })
          .join('\n');
        const module = prefix + createHash('sha256').update(body).digest('hex');
        modules.set(module, body);
        const replacement = `import * as ${local} from ${JSON.stringify(module)};`;
        code = code.slice(0, declaration.start) + replacement + code.slice(declaration.end);
      }
      if (code !== original) return { code, map: null };
    },
  };
}

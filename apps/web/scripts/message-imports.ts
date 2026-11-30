import { devMessageGroups, devMessagePrefix } from './dev-message-groups.ts';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';

type Syntax = {
  type: string;
  start: number;
  end: number;
  name?: string;
  value?: unknown;
  [key: string]: unknown;
};

const MESSAGE_INDEX_EXPORT = /export\s+\*\s+from\s+['"]\.\/([^'"]+)['"]/g;
const MESSAGE_EXPORT_ALIAS = /^\s*export\s*\{\s*[\w$]+\s+as\s+("(?:\\.|[^"\\])*")\s*\}/gm;
const MESSAGE_EXPORT_BINDING = /^\s*export\s+(?:const|function|class)\s+([\w$]+)/gm;

function visit(node: Syntax, callback: (node: Syntax, parent?: Syntax) => void, parent?: Syntax): void {
  callback(node, parent);
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) if (child && typeof child.type === 'string') visit(child, callback, node);
    } else if (value && typeof value === 'object' && 'type' in value) visit(value as Syntax, callback, node);
  }
}

/** Public Paraglide IDs are declared by leaf exports; generated filenames may be normalized or disambiguated. */
function generatedMessageExports(directory: string): Map<string, string> {
  const index = readFileSync(resolve(directory, '_index.js'), 'utf8');
  const exports = new Map<string, string>();
  MESSAGE_INDEX_EXPORT.lastIndex = 0;
  for (const match of index.matchAll(MESSAGE_INDEX_EXPORT)) {
    const module = match[1]!.endsWith('.js') ? match[1]! : `${match[1]}.js`;
    const source = readFileSync(resolve(directory, module), 'utf8');
    MESSAGE_EXPORT_ALIAS.lastIndex = 0;
    for (const alias of source.matchAll(MESSAGE_EXPORT_ALIAS)) {
      const name: unknown = JSON.parse(alias[1]!);
      if (typeof name !== 'string') throw new Error('Paraglide message export alias is not a string');
      exports.set(name, module);
    }
    MESSAGE_EXPORT_BINDING.lastIndex = 0;
    for (const binding of source.matchAll(MESSAGE_EXPORT_BINDING)) exports.set(binding[1]!, module);
  }
  return exports;
}

/** Dev module runners cannot tree-shake the generated namespace's thousands of re-exports. */
export function messageImports(appRoot: string, groupGeneratedLeaves = false): Plugin {
  const entry = resolve(appRoot, 'src/paraglide/messages.js').replaceAll('\\', '/');
  const directory = resolve(appRoot, 'src/paraglide/messages');
  let messageExports: Map<string, string> | undefined;
  const getMessageExports = () => (messageExports ??= generatedMessageExports(directory));

  let groups: ReturnType<typeof devMessageGroups> | undefined;
  const messageGroups = () => (groups ??= devMessageGroups(appRoot, getMessageExports().values()));
  const prefix = devMessagePrefix;
  return {
    name: 'paraglide-message-imports',
    apply: 'serve',
    enforce: 'post',
    resolveId(id) {
      if (groupGeneratedLeaves && id.startsWith(prefix)) return messageGroups().resolve(id.slice(prefix.length));
    },
    configureServer(server) {
      if (!groupGeneratedLeaves) return;
      // SSR groups and unrestricted imports also need updates for leaves outside the browser graph.
      server.watcher.add([directory, resolve(appRoot, 'messages'), resolve(appRoot, 'project.inlang')]);
      const index = resolve(directory, '_index.js');
      let previousIndex = readFileSync(index, 'utf8');
      const changed = new Set<string>();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let pending = Promise.resolve();
      // Vite's bundled-dev engine owns file HMR and skips hotUpdate hooks. Regenerated physical group files
      // enter its normal watcher; changing the set of keys also invalidates transforms of finite templates.
      const onChange = (_event: string, file: string) => {
        if (!file.startsWith(directory + '/') || !file.endsWith('.js')) return;
        changed.add(file.slice(directory.length + 1));
        clearTimeout(timer);
        timer = setTimeout(() => {
          const leaves = [...changed];
          changed.clear();
          pending = pending
            .then(async () => {
              const nextIndex = readFileSync(index, 'utf8');
              if (nextIndex !== previousIndex) {
                previousIndex = nextIndex;
                groups = undefined;
                messageExports = undefined;
                await server.restart();
              } else await groups?.refresh(leaves.filter((leaf) => leaf !== '_index.js'));
            })
            .catch((error) => server.config.logger.error(String(error)));
        }, 100);
      };
      server.watcher.on('all', onChange);
      server.httpServer?.once('close', () => {
        clearTimeout(timer);
        server.watcher.off('all', onChange);
      });
    },
    hotUpdate({ file }) {
      if (!groupGeneratedLeaves && file === resolve(directory, '_index.js')) messageExports = undefined;
    },
    transform(code, id) {
      if (groupGeneratedLeaves && id === resolve(directory, '_index.js')) return messageGroups().barrel();
      if (!code.includes('paraglide/messages')) return;
      const imports: { node: Syntax; local: string; source: string }[] = [];
      const ast = this.parse(code) as unknown as Syntax;
      // Static import declarations are direct children of the module.
      for (const node of ast.body as Syntax[]) {
        if (node.type !== 'ImportDeclaration') continue;
        const source = (node.source as Syntax).value;
        if (typeof source !== 'string' || !source.startsWith('.')) continue;
        const target = resolve(dirname(id.split('?', 1)[0]!), source).replaceAll('\\', '/');
        if (target !== entry && target !== entry.slice(0, -3)) continue;
        const specifiers = node.specifiers as Syntax[];
        if (specifiers.length !== 1) continue;
        const specifier = specifiers[0]!;
        if (
          specifier.type !== 'ImportNamespaceSpecifier' &&
          !(specifier.type === 'ImportSpecifier' && (specifier.imported as Syntax).name === 'm')
        )
          continue;
        imports.push({ node, local: (specifier.local as Syntax).name!, source: source.replace(/\.js$/, '') });
      }
      if (!imports.length) return;

      const edits: { start: number; end: number; code: string }[] = [];
      for (const binding of imports) {
        const keys = new Set<string>();
        let unrestricted = false;
        visit(ast, (node, parent) => {
          if (unrestricted || node.type !== 'Identifier' || node.name !== binding.local) return;
          if (node.start >= binding.node.start && node.end <= binding.node.end) return;
          // Named property keys do not read the namespace. Shorthand and computed keys do.
          if (parent?.type === 'Property' && parent.key === node && !parent.computed && !parent.shorthand) return;
          if (parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) return;
          if (parent?.type !== 'MemberExpression' || parent.object !== node) {
            unrestricted = true;
            return;
          }
          const property = parent.property as Syntax;
          if (!parent.computed && property.type === 'Identifier') keys.add(property.name!);
          else if (property.type === 'Literal' && typeof property.value === 'string') keys.add(property.value);
          else if (property.type === 'TemplateLiteral') {
            // A template selects the finite public IDs matched by its literal portions.
            const quasis = property.quasis as Syntax[];
            const parts = quasis.map((quasi) => (quasi.value as { cooked: string }).cooked);
            const expression = new RegExp(
              '^' + parts.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$',
            );
            for (const name of getMessageExports().keys()) if (expression.test(name)) keys.add(name);
          } else unrestricted = true;
        });

        const publicExports = unrestricted ? undefined : getMessageExports();
        if (publicExports && [...keys].some((name) => !publicExports.has(name))) unrestricted = true;
        // Passing, enumerating, dynamically indexing or otherwise using the namespace keeps normal module semantics.
        if (unrestricted) continue;

        const byModule = new Map<string, { name: string; local: string }[]>();
        let index = 0;
        for (const name of keys) {
          const module = publicExports!.get(name)!;
          const local = `__paraglide_${binding.local}_${index++}`;
          // The browser bundles these imports itself. Loading a group here also ships every
          // neighboring translation because bundled development retains its exports for HMR.
          const source =
            groupGeneratedLeaves && this.environment.name !== 'client'
              ? messageGroups().specifier(module)
              : `${binding.source}/${module}`;
          const entries = byModule.get(source) ?? [];
          entries.push({ name, local });
          byModule.set(source, entries);
        }
        const importsByModule = [...byModule].map(
          ([source, entries]) =>
            `import { ${entries.map(({ name, local }) => `${JSON.stringify(name)} as ${local}`).join(', ')} } from ${JSON.stringify(source)};`,
        );
        const properties = [...byModule.values()].flat().map(({ name, local }) => `${JSON.stringify(name)}: ${local}`);
        edits.push({
          start: binding.node.start,
          end: binding.node.end,
          code: importsByModule.join('\n') + `\nconst ${binding.local} = Object.freeze({${properties.join(',')}});`,
        });
      }
      if (!edits.length) return;
      for (const edit of edits.sort((left, right) => right.start - left.start))
        code = code.slice(0, edit.start) + edit.code + code.slice(edit.end);
      return { code, map: null };
    },
  };
}

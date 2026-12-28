import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Load the native parser only when a caller needs syntax.
let parser: typeof import('oxc-parser') | undefined;
export function syntaxParser() {
  return (parser ??= createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'))(
    'oxc-parser',
  ) as typeof import('oxc-parser'));
}

// Follow explicit aliases and named re-exports. A wildcard could still provide
// the cited name. Defer to the owning compiler in that case.
export function valueExports(file: string, text: string | undefined) {
  if (text === undefined) return;
  const parsed = syntaxParser().parseSync(file, text);
  if (parsed.errors.length) return;
  const declarations = new Map<string, string>();
  for (const { entries, start, end } of parsed.module.staticExports) {
    const statement = text.slice(start, end);
    for (const entry of entries) {
      if (entry.isType) continue;
      if (entry.importName.kind === 'AllButDefault') return;
      if (entry.exportName.name) declarations.set(entry.exportName.name, statement);
    }
  }
  // Decode the AST only for a changed declaration. Several cases can share one
  // statement, so compare each direct initializer at its own source offsets.
  return {
    declarations,
    initializers() {
      const values = new Map<string, string>();
      for (const node of parsed.program.body) {
        if (node.type !== 'ExportNamedDeclaration') continue;
        const declaration = node.declaration;
        if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
        for (const { id, init } of declaration.declarations) {
          if (id.type === 'Identifier' && init) values.set(id.name, text.slice(init.start, init.end));
        }
      }
      return values;
    },
  };
}

// Restrict claims to names present in syntax. Type positions, evaluation and
// computed namespaces don't determine a direct runtime caller.
export function namedUses(file: string, text: string, use: (path: string, name: string, offset: number) => void) {
  const { Visitor, parseSync } = syntaxParser();
  const parsed = parseSync(file, text);
  if (parsed.errors.length) return;
  for (const { moduleRequest, entries } of parsed.module.staticImports) {
    for (const entry of entries)
      if (!entry.isType && entry.importName.name) use(moduleRequest.value, entry.importName.name, moduleRequest.start);
  }
  for (const { entries } of parsed.module.staticExports) {
    for (const entry of entries)
      if (!entry.isType && entry.moduleRequest && entry.importName.name)
        use(entry.moduleRequest.value, entry.importName.name, entry.start);
  }
  if (!parsed.module.dynamicImports.length) return;
  new Visitor({
    VariableDeclarator({ id, init }) {
      if (id.type !== 'ObjectPattern' || init?.type !== 'AwaitExpression' || init.argument.type !== 'ImportExpression')
        return;
      const { source } = init.argument;
      if (source.type !== 'Literal' || typeof source.value !== 'string') return;
      for (const field of id.properties) {
        if (field.type === 'Property' && !field.computed && field.key.type === 'Identifier')
          use(source.value, field.key.name, field.key.start);
      }
    },
  }).visit(parsed.program);
}

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Node, ObjectPattern, ParamPattern, ParseResult, Span } from 'oxc-parser';

// Load the native parser only when a caller needs syntax.
let parser: typeof import('oxc-parser') | undefined;
export function syntaxParser() {
  return (parser ??= createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'))(
    'oxc-parser',
  ) as typeof import('oxc-parser'));
}

type Use = (path: string, name: string, offset: number, typeOnly?: boolean) => void;

function namedBindings(parsed: ParseResult, use: Use) {
  for (const { moduleRequest, entries } of parsed.module.staticImports)
    for (const { isType, importName } of entries)
      if (importName.name) use(moduleRequest.value, importName.name, moduleRequest.start, isType);
  for (const { entries } of parsed.module.staticExports)
    for (const entry of entries)
      if (entry.moduleRequest && entry.importName.name)
        use(entry.moduleRequest.value, entry.importName.name, entry.start, entry.isType);
}

// Follow explicit aliases and named re-exports. A wildcard could still provide
// the cited name. Defer to the owning compiler in that case.
export function valueExports(file: string, text: string | undefined) {
  if (text === undefined) return;
  return exportedNames(syntaxParser().parseSync(file, text), text);
}

function exportedNames(parsed: ParseResult, text: string) {
  if (parsed.errors.length) return;
  const declarations = new Map<string, string>();
  const types = new Set<string>();
  let wildcardTypes = false;
  for (const { entries, start, end } of parsed.module.staticExports) {
    const statement = text.slice(start, end);
    for (const entry of entries) {
      if (entry.isType) {
        if (entry.importName.kind === 'AllButDefault') wildcardTypes = true;
        if (entry.exportName.name) types.add(entry.exportName.name);
        continue;
      }
      if (entry.importName.kind === 'AllButDefault') return;
      if (entry.exportName.name) declarations.set(entry.exportName.name, statement);
    }
  }
  // Decode the AST only for a changed declaration. Several cases can share one
  // statement, so compare each direct initializer at its own source offsets.
  return {
    declarations,
    types,
    wildcardTypes,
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

export type RemovedBindings = Map<string, 'value' | 'both'>;

// A type-only import can also refer to a class, or use typeof on a function.
// Only flag it when the name is gone from both spaces.
function removedBindings(before: ReturnType<typeof exportedNames>, after: ReturnType<typeof exportedNames>) {
  if (!before || !after) return;
  const removed: RemovedBindings = new Map();
  for (const name of before.declarations.keys()) {
    if (!after.declarations.has(name))
      removed.set(name, after.wildcardTypes || after.types.has(name) ? 'value' : 'both');
  }
  if (!after.wildcardTypes) {
    for (const name of before.types)
      if (!after.declarations.has(name) && !after.types.has(name)) removed.set(name, 'both');
  }
  return removed;
}

// A new import may first meet an unchanged provider when two branches merge.
export function providerBindings(file: string, text: string, incomplete: Set<string>) {
  const parsed = syntaxParser().parseSync(file, text);
  if (parsed.errors.length) incomplete.add(file);
  if (/\b(?:export\s*=|module\.exports\b)/.test(text)) return;
  const names = exportedNames(parsed, text);
  if (names && !names.wildcardTypes) return names;
}

export type AddedBinding = { path: string; name: string; line: number };

// A feature branch can add a caller after a parallel branch has moved its provider.
// Match the imported spelling, so renaming a local variable does not add a dependency.
export function changedImports(file: string, previous: string | undefined, text: string) {
  const parser = syntaxParser();
  const after = parser.parseSync(file, text);
  const before = previous ? parser.parseSync(file, previous) : undefined;
  if (after.errors.length || before?.errors.length) return;
  const seen = new Set<string>();
  if (before) namedBindings(before, (path, name) => seen.add(path + '\0' + name));
  const added: AddedBinding[] = [];
  namedBindings(after, (path, name, offset) => {
    if (name === 'default' || !/^\.\.?\//.test(path) || seen.has(path + '\0' + name)) return;
    added.push({ path, name, line: text.slice(0, offset).split('\n').length });
  });
  return { added, before, after };
}

// Only production callers also need export declarations and the full program trees.
export function changedBindings(file: string, previous: string | undefined, text: string) {
  const changes = changedImports(file, previous, text);
  if (!changes) return;
  const { added, before, after } = changes;
  const removed =
    before && previous !== undefined
      ? removedBindings(exportedNames(before, previous), exportedNames(after, text))
      : undefined;
  return { added, removed, before: before?.program, after: after.program };
}

function literalImport(node: Node | null | undefined) {
  if (node?.type !== 'ImportExpression' || node.phase) return;
  const { source } = node;
  if (source.type === 'Literal' && typeof source.value === 'string') return source.value;
}

// Promise.all preserves input order. Only pair direct object bindings with a
// dense list of literal imports, without spreads or intermediate variables.
function importTuple(value: Node) {
  if (value.type !== 'CallExpression') return;
  const { callee, arguments: args } = value;
  if (
    callee.type !== 'MemberExpression' ||
    callee.computed ||
    callee.object.type !== 'Identifier' ||
    callee.object.name !== 'Promise' ||
    callee.property.type !== 'Identifier' ||
    callee.property.name !== 'all' ||
    args.length !== 1 ||
    args[0]?.type !== 'ArrayExpression'
  )
    return;
  const paths = args[0].elements.map(literalImport);
  if (paths.every((path) => path !== undefined)) return paths;
}

// Restrict claims to names present in syntax. A computed access or a forwarded
// namespace needs the owning compiler.
export function namedUses(file: string, text: string, use: Use) {
  const { Visitor, parseSync } = syntaxParser();
  const parsed = parseSync(file, text, { preserveParens: false });
  if (parsed.errors.length) return false;
  namedBindings(parsed, use);
  const namespaces = new Map<string, string>();
  let globalPromise = true;
  for (const { moduleRequest, entries } of parsed.module.staticImports) {
    for (const { isType, importName, localName } of entries) {
      if (isType) continue;
      if (localName.value === 'Promise') globalPromise = false;
      if (importName.kind === 'NamespaceObject') namespaces.set(localName.value, moduleRequest.value);
    }
  }
  if (!parsed.module.dynamicImports.length && !namespaces.size) return;

  // A later or nested declaration could shadow the binding. Defer just these
  // reads until we know the spelling is unambiguous throughout the file.
  type Name = { name: string; start: number };
  const pending: [binding: string, path: string, key: Name][] = [];
  const shadowed = new Set<string>();

  function shadow(name: string) {
    if (name === 'Promise' || namespaces.has(name)) shadowed.add(name);
  }
  function bind(id: ParamPattern | null) {
    if (!id) return;
    if (id.type === 'Identifier') shadow(id.name);
    else if (id.type === 'AssignmentPattern') bind(id.left);
    else if (id.type === 'RestElement') bind(id.argument);
    else if (id.type === 'TSParameterProperty') bind(id.parameter);
    else if (id.type === 'ArrayPattern') id.elements.forEach(bind);
    else for (const field of id.properties) bind(field.type === 'Property' ? field.value : field.argument);
  }

  // OXC also represents heritage and computed keys in types as member reads.
  let erasedThrough = 0;
  function erased({ end }: Span) {
    erasedThrough = Math.max(erasedThrough, end);
  }
  function member(local: string, key: Name) {
    const path = namespaces.get(local);
    if (path !== undefined && key.start >= erasedThrough) pending.push([local, path, key]);
  }
  function fields(id: ObjectPattern, path: string, tuple = false) {
    for (const field of id.properties) {
      if (field.type !== 'Property' || field.computed || field.key.type !== 'Identifier') continue;
      if (tuple) pending.push(['Promise', path, field.key]);
      else use(path, field.key.name, field.key.start);
    }
  }

  function declaration(node: Span & { id: Node | null; params?: ParamPattern[]; declare?: boolean }) {
    if (node.id?.type === 'Identifier') shadow(node.id.name);
    node.params?.forEach(bind);
    if (node.declare) erased(node);
  }
  new Visitor({
    ArrowFunctionExpression: declaration,
    FunctionDeclaration: declaration,
    FunctionExpression: declaration,
    ClassExpression: declaration,
    ClassDeclaration: declaration,
    TSModuleDeclaration: declaration,
    TSDeclareFunction: declaration,
    TSEnumMember: declaration,
    TSImportEqualsDeclaration: declaration,
    TSEnumDeclaration(node) {
      declaration(node);
      if (node.const) erased(node);
    },
    CatchClause: ({ param }) => bind(param),
    TSInterfaceDeclaration: erased,
    TSClassImplements: erased,
    TSTypeLiteral: erased,
    TSAbstractAccessorProperty: erased,
    TSAbstractMethodDefinition: erased,
    TSAbstractPropertyDefinition: erased,
    PropertyDefinition(node) {
      if (node.declare) erased(node);
    },
    JSXOpeningElement({ name }) {
      if (name.type !== 'JSXMemberExpression') return;
      let first = name;
      while (first.object.type === 'JSXMemberExpression') first = first.object;
      member(first.object.name, first.property);
    },
    MemberExpression({ object, property, computed, start }) {
      if (start < erasedThrough || computed || property.type !== 'Identifier') return;
      if (object.type === 'Identifier') member(object.name, property);
      if (object.type !== 'AwaitExpression') return;
      const path = literalImport(object.argument);
      if (path !== undefined) use(path, property.name, property.start);
    },
    VariableDeclarator({ id, init }) {
      bind(id);
      if (init?.type !== 'AwaitExpression' || init.start < erasedThrough) return;
      const value = init.argument;
      if (id.type === 'ObjectPattern') {
        const path = literalImport(value);
        if (path !== undefined) fields(id, path);
        return;
      }
      if (id.type !== 'ArrayPattern' || !globalPromise) return;
      const paths = importTuple(value);
      if (!paths || paths.length !== id.elements.length || id.elements.some((item) => item?.type !== 'ObjectPattern'))
        return;
      paths.forEach((path, index) => {
        const pattern = id.elements[index];
        if (pattern?.type === 'ObjectPattern') fields(pattern, path, true);
      });
    },
  }).visit(parsed.program);
  for (const [binding, path, key] of pending) if (!shadowed.has(binding)) use(path, key.name, key.start);
}

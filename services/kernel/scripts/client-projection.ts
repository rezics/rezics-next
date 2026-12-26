import { existsSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve, sep } from 'node:path';
import {
  API,
  ModuleKind,
  ModuleResolutionKind,
  SymbolFlags,
  TypeFormatFlags,
  type Symbol,
  type Type,
} from 'typescript/async';
import { isExportDeclaration, isNamedExports, isStringLiteral, isTypeAliasDeclaration } from 'typescript/ast';
import { problemVariants, type OpenApiDocument, type ProblemVariant } from '../src/http/openapi.ts';
import { extensionMembers } from '../src/http/problem-schema.ts';

const entry = 'http/kernel.d.ts';
const flags =
  TypeFormatFlags.NoTruncation |
  TypeFormatFlags.UseStructuralFallback |
  TypeFormatFlags.UseFullyQualifiedType |
  TypeFormatFlags.UseSingleQuotesForStringLiteralType;

type Branch = Map<string, Branch | string>;

function render(branch: Branch, indent = ''): string {
  const child = indent + '  ';
  const lines = ['{'];
  for (const [key, value] of branch) {
    const field = typeof value === 'string' ? value.replaceAll('\n', '\n' + child) : render(value, child);
    lines.push(`${child}${JSON.stringify(key)}: ${field};`);
  }
  return [...lines, indent + '}'].join('\n');
}

// Reconstruct only Eden's public route names. AIP verbs occupy a separate $verb segment.
function segments(path: string) {
  return path
    .slice(1)
    .replace(/:([a-z][a-zA-Z0-9]*)$/, (_, verb) => '/$' + verb)
    .replaceAll(/\{([^}]+)\}/g, ':$1')
    .split('/');
}

function declaration(source: string, specifier: string) {
  const stem = resolve(source, specifier.replace(/(?:\.d)?\.ts$/, ''));
  for (const path of [stem + '.d.ts', resolve(stem, 'index.d.ts')]) {
    if (!existsSync(path)) continue;
    return path;
  }
  throw new Error(`Client model ${specifier} was not emitted`);
}

/** Keep explicit SDK type exports even when an operation inlines the same object. */
async function publicModels(api: API, file: string, root: string) {
  await using model = await api.createSourceFileFromFile(file);
  const roots = new Map<string, string[]>();
  for (const statement of model.sourceFile.statements) {
    if (
      !isExportDeclaration(statement) ||
      !statement.isTypeOnly ||
      !statement.moduleSpecifier ||
      !isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.startsWith('./kernel/') ||
      !statement.exportClause ||
      !isNamedExports(statement.exportClause)
    )
      throw new Error(`${file} must contain named type exports from ./kernel/`);
    const path = declaration(root, statement.moduleSpecifier.text.slice('./kernel/'.length));
    const names = roots.get(path) ?? [];
    for (const item of statement.exportClause.elements) names.push((item.propertyName ?? item.name).text);
    roots.set(path, names);
  }
  return roots;
}

/**
 * Ask the compiler for the types of individual request fields, successful bodies and
 * named models. The raw declaration graph also contains decorators, pools and jobs.
 * It stays in the compiler cache. Errors come from the final mounted operation so
 * framework-only validation errors cannot displace an owner's declared 422.
 */
export async function projectClientDeclarations(
  root: string,
  document: OpenApiDocument,
  modelFile = resolve(import.meta.dir, '../../../packages/client/src/models.ts'),
) {
  const api = new API();
  try {
    const roots = await publicModels(api, modelFile, root);
    // An empty module forces the printer to qualify references instead of relying
    // on private imports in the module that originally defined the route.
    const anchorPath = resolve(root, 'http/client-anchor.d.ts');
    writeFileSync(anchorPath, 'export {};\n');
    const program = await api.createProgram([resolve(root, entry), anchorPath, ...roots.keys()], {
      module: ModuleKind.Preserve,
      moduleResolution: ModuleResolutionKind.Bundler,
      strict: true,
      exactOptionalPropertyTypes: true,
      allowArbitraryExtensions: true,
      skipLibCheck: true,
      types: [],
    });
    const checker = program.getProject().checker;
    const anchor = (await program.getSourceFile(anchorPath))!;
    const exports = new Map<string, Map<string, Symbol>>();
    const output = new Map<string, string>();
    const pending = new Set<string>();
    function enqueue(path: string, name: string) {
      const key = relative(root, path).split(sep).join('/');
      if (key.startsWith('../') || key.includes('.sql.') || key === entry)
        throw new Error(`Non-portable client model ${key}#${name}`);
      pending.add(`${key}#${name}`);
      return key;
    }
    for (const [path, names] of roots) for (const name of names) enqueue(path, name);

    async function exported(file: string, name: string) {
      let symbols = exports.get(file);
      if (!symbols) {
        const source = await program.getSourceFile(resolve(root, file));
        if (!source) throw new Error(`Missing client declaration ${file}`);
        const members = await checker.getExportsOfModule(await api.getSymbol(source));
        symbols = new Map(members.map((symbol) => [symbol.name, symbol]));
        exports.set(file, symbols);
      }
      const symbol = symbols.get(name);
      if (!symbol) throw new Error(`Missing client export ${file}#${name}`);
      return symbol.flags & SymbolFlags.Alias ? await checker.getAliasedSymbol(symbol) : symbol;
    }

    async function print(type: Type, file = entry, extraFlags = 0) {
      const text = await checker.typeToString(type, anchor, flags | extraFlags);
      if (type.isErrorType() || text === 'any' || text.includes('... more ...'))
        throw new Error(`Unresolved type in ${file}: ${text.slice(0, 160)}`);
      // The printer emits relative import types against the anchor. Rebase them
      // at the destination and follow only the named symbol, never its whole file.
      return text.replace(/\bimport\((['"])(\.[^'"]+)\1\)\.([\w$]+)/g, (_, _quote, specifier, name) => {
        const key = enqueue(declaration(dirname(anchorPath), specifier), name);
        if (key === file) return name;
        const path = relative(dirname(file), key)
          .split(sep)
          .join('/')
          .replace(/\.d\.ts$/, '.ts');
        return `import('${path.startsWith('.') ? path : './' + path}').${name}`;
      });
    }

    async function property(type: Type, key: string, id: string) {
      const field = await checker.getTypeOfPropertyOfType(type, key);
      if (!field) throw new Error(`${id} is missing Eden field ${key}`);
      return field;
    }

    async function problem(variant: ProblemVariant, response: Type, status: string, id: string) {
      const { code, properties, required } = variant;
      const base = `ProblemDocument<'${code}'>`;
      const names = Object.keys(extensionMembers(properties));
      if (!names.length) return base;
      const owner = await property(response, status, id);
      const literal = await checker.getStringLiteralType(code);
      for (const member of owner.isUnionType() ? await owner.getTypes() : [owner]) {
        const discriminator = await checker.getTypeOfPropertyOfType(member, 'code');
        if (!discriminator || !(await checker.isTypeAssignableTo(literal, discriminator))) continue;
        const fields = [];
        for (const name of names) {
          const symbol = await checker.getPropertyOfType(member, name);
          if (!symbol) break;
          const type = await checker.getNonMissingTypeOfSymbol(symbol);
          fields.push(`${JSON.stringify(name)}${required.includes(name) ? '' : '?'}: ${await print(type)};`);
        }
        if (fields.length === names.length) return `(${base} & { ${fields.join(' ')} })`;
      }
      throw new Error(`${id} ${status} has no Eden declaration for ${code} extensions ${names.join(', ')}`);
    }

    const kernel = await checker.getDeclaredTypeOfSymbol(await exported(entry, 'ClientKernel'));
    const routes = await property(kernel, '~Routes', entry);
    const tree: Branch = new Map();
    for (const [path, operations] of Object.entries(document.paths)) {
      let route = routes;
      let branch = tree;
      for (const part of segments(path)) {
        route = await property(route, part, path);
        const next: Branch | string = branch.get(part) ?? new Map();
        if (typeof next === 'string') throw new Error(`Eden path collision at ${path}`);
        branch.set(part, next);
        branch = next;
      }
      for (const [method, operation] of Object.entries(operations)) {
        const id = String(operation.operationId);
        const leaf = await property(route, method, id);
        const response = await property(leaf, 'response', id);
        const fields = [];
        for (const key of ['body', 'headers', 'params', 'query'])
          fields.push(`  ${key}: ${await print(await property(leaf, key, id))};`);
        const responses = [];
        for (const [status, definition] of Object.entries(operation.responses ?? {})) {
          if (!/^[2345]\d\d$/.test(status)) throw new Error(`Unsupported status ${id} ${status}`);
          const values = new Set<string>();
          if (Number(status) < 400) values.add(await print(await property(response, status, id)));
          else {
            const schema = definition.content?.['application/problem+json']?.schema;
            const variants = problemVariants(schema, document.components.schemas);
            if (!variants?.length) throw new Error(`Missing problem schema for ${id} ${status}`);
            for (const variant of variants) values.add(await problem(variant, response, status, id));
          }
          responses.push(`    ${status}: ${[...values].join(' | ')};`);
        }
        if (branch.has(method)) throw new Error(`Duplicate Eden method ${id}`);
        branch.set(
          method,
          [`{ // ${id}`, ...fields, '  response: {', ...responses, '  };', '  error: never;', '}'].join('\n'),
        );
      }
    }
    output.set(
      entry,
      `import type { DefaultMetadata, DefaultSingleton, Elysia } from 'elysia';
import type { ProblemDocument } from '@rezics/operations/problem';

export type ClientKernel = Elysia<'', 'local', DefaultSingleton, { typebox: {}; error: [] }, DefaultMetadata, ${render(tree)}>;
`,
    );

    for (const key of pending) {
      const [file, name] = key.split('#') as [string, string];
      const symbol = await exported(file, name);
      let line: string;
      if (symbol.flags & SymbolFlags.Type) {
        const declaration = await symbol.declarations[0]?.resolve();
        if (!declaration || !isTypeAliasDeclaration(declaration))
          throw new Error(`${key} needs a portable data type alias`);
        const parameters = [];
        for (const param of declaration.typeParameters ?? []) {
          let part = param.name.text;
          if (param.constraint)
            part += ' extends ' + (await print(await checker.getTypeFromTypeNode(param.constraint), file));
          if (param.defaultType)
            part += ' = ' + (await print(await checker.getTypeFromTypeNode(param.defaultType), file));
          parameters.push(part);
        }
        const type = await print(await checker.getDeclaredTypeOfSymbol(symbol), file, TypeFormatFlags.InTypeAlias);
        if (type === name) throw new Error(`Recursive client alias ${key}`);
        line = `export type ${name}${parameters.length ? '<' + parameters.join(', ') + '>' : ''} = ${type};`;
      } else {
        line = `export declare const ${name}: ${await print(await checker.getTypeOfSymbol(symbol), file)};`;
      }
      output.set(file, (output.get(file) ?? '') + line + '\n');
    }
    return output;
  } finally {
    await api.close();
  }
}

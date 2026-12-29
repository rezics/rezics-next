import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = resolve(import.meta.dir, '../../..');
const KERNEL = resolve(ROOT, 'services/kernel');
export const CLIENT_DECLARATIONS = resolve(ROOT, 'packages/client/src/kernel');

function sorted(entries: Map<string, string>): Map<string, string> {
  return new Map([...entries].sort(([left], [right]) => left.localeCompare(right)));
}

export function declarationFiles(directory: string, prefix = ''): Map<string, string> {
  const result = new Map<string, string>();
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    const key = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      for (const [nested, content] of declarationFiles(path, key)) result.set(nested, content);
    } else if (entry.isFile() && entry.name.endsWith('.d.ts')) {
      result.set(key, readFileSync(path, 'utf8'));
    }
  }
  return sorted(result);
}

/** Tokenize declaration imports without treating comments or string literal types as code. */
function declarationSpecifiers(content: string): string[] {
  const tokens = [
    ...content.matchAll(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_$][\w$]*|[^\s]/g),
  ]
    .map((match) => match[0])
    .filter((token) => !token.startsWith('//') && !token.startsWith('/*'));
  const specifiers: string[] = [];
  const literal = (token: string | undefined) => token?.startsWith("'") || token?.startsWith('"');
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    let target: string | undefined;
    if (token === 'from' || token === 'import') {
      if (literal(tokens[index + 1])) target = tokens[index + 1];
    }
    if ((token === 'import' || token === 'require') && tokens[index + 1] === '(' && literal(tokens[index + 2]))
      target = tokens[index + 2];
    if (target) specifiers.push(target.slice(1, -1));
  }
  return specifiers;
}

/** Service source must never become a client's transitive compiler input. */
export function assertNoServiceImports(declarations: Map<string, string>, root = ROOT): void {
  const client = JSON.parse(readFileSync(resolve(ROOT, 'packages/client/package.json'), 'utf8'));
  const services = new Set<string>();
  for (const entry of readdirSync(resolve(root, 'services'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const manifest = resolve(root, 'services', entry.name, 'package.json');
    if (!existsSync(manifest)) continue;
    const { name } = JSON.parse(readFileSync(manifest, 'utf8')) as { name?: string };
    if (name) services.add(name);
  }
  for (const [file, content] of declarations) {
    for (const specifier of declarationSpecifiers(content)) {
      const bare = specifier.split(/[?#]/)[0]!;
      const packageName = bare.startsWith('@') ? bare.split('/').slice(0, 2).join('/') : bare.split('/')[0]!;
      if (
        ['pg', '@types/pg', 'reylo', '@dbos-inc/dbos-sdk'].includes(packageName) ||
        /(?:^|\/)node_modules\/|\.sql(?:\.|$)|^([A-Za-z]:|\/)/.test(bare)
      )
        throw new Error(`Client declaration ${file} imports server dependency ${bare}`);
      if (services.has(packageName))
        throw new Error(`Client declaration ${file} imports service package ${packageName}`);
      if (bare.startsWith('.')) {
        const target = relative(CLIENT_DECLARATIONS, resolve(CLIENT_DECLARATIONS, dirname(file), bare));
        if (target === '..' || target.startsWith('..' + sep))
          throw new Error(`Client declaration ${file} imports outside the SDK model tree: ${bare}`);
      } else if (!Object.hasOwn(client.dependencies, packageName)) {
        throw new Error(`Client declaration ${file} imports undeclared client dependency ${packageName}`);
      }
    }
  }
}

const declarationSourceExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.sql', '.json']);

/** Keep emitted files and compiler state stable for content edits, but isolate changes to the source file set. */
export function clientDeclarationCacheDirectory(repositoryRoot = ROOT, kernelDirectory = KERNEL): string {
  const sourceRoot = resolve(kernelDirectory, 'src');
  const sourceRoots = [sourceRoot, resolve(repositoryRoot, 'packages/search-text/src')].filter(existsSync);
  const files = sourceRoots
    .flatMap((directory) =>
      [...new Bun.Glob('**/*').scanSync({ cwd: directory })]
        .filter((file) => declarationSourceExtensions.has(file.slice(file.lastIndexOf('.'))))
        .map((file) => `${relative(repositoryRoot, directory)}\0${file}`),
    )
    .sort();
  const key = createHash('sha256')
    .update(resolve(repositoryRoot))
    .update('\0')
    .update(resolve(kernelDirectory))
    .update('\0')
    .update(readFileSync(resolve(ROOT, 'node_modules/typescript/package.json')))
    .update('\0')
    .update(files.join('\0'))
    .digest('hex')
    .slice(0, 20);
  return resolve(repositoryRoot, '.temp', `kernel-client-${key}`);
}

export function emitClientSource(
  kernelDirectory = KERNEL,
  options: { repositoryRoot?: string; cacheDirectory?: string; compiler?: string } = {},
): string {
  const repositoryRoot = resolve(options.repositoryRoot ?? ROOT);
  const cacheDirectory = resolve(
    options.cacheDirectory ?? clientDeclarationCacheDirectory(repositoryRoot, kernelDirectory),
  );
  const outputDirectory = resolve(cacheDirectory, 'emit');
  mkdirSync(cacheDirectory, { recursive: true });
  mkdirSync(outputDirectory, { recursive: true });
  const compiler = options.compiler ?? resolve(ROOT, 'node_modules/.bin/tsc');
  const compilerConfig = resolve(cacheDirectory, 'tsconfig.json');
  const modules = resolve(kernelDirectory, 'node_modules');
  const linkedModules = resolve(cacheDirectory, 'node_modules');
  if (existsSync(modules)) {
    try {
      lstatSync(linkedModules);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      symlinkSync(modules, linkedModules, 'dir');
    }
  }
  writeFileSync(
    compilerConfig,
    JSON.stringify({
      extends: resolve(kernelDirectory, 'tsconfig.json'),
      compilerOptions: {
        rootDir: repositoryRoot,
        outDir: outputDirectory,
        noEmit: false,
        declaration: true,
        emitDeclarationOnly: true,
        incremental: true,
        tsBuildInfoFile: resolve(cacheDirectory, 'tsconfig.tsbuildinfo'),
      },
      include: [resolve(kernelDirectory, 'src'), resolve(repositoryRoot, 'packages/search-text/src')].filter(
        existsSync,
      ),
    }),
  );
  const result = spawnSync(compiler, ['-p', compilerConfig, '--runExternalCode'], {
    cwd: kernelDirectory,
    // Use the same prepared SQL analysis as the complete-input compiler, including database-free cache reads.
    env: process.env,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${result.stdout}${result.stderr}`);

  return resolve(outputDirectory, relative(repositoryRoot, kernelDirectory), 'src');
}

export async function clientDeclarations(options: { cacheDirectory?: string } = {}) {
  const root = emitClientSource(KERNEL, options);
  const { kernelDocument } = await import('./openapi.ts');
  const { projectClientDeclarations } = await import('./client-projection.ts');
  const declarations = await projectClientDeclarations(root, await kernelDocument());
  assertNoServiceImports(declarations);
  return sorted(declarations);
}

export function committedDeclarations(): Map<string, string> {
  try {
    return declarationFiles(CLIENT_DECLARATIONS);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
    throw error;
  }
}

/**
 * Kernel schema modules the installed package ships as runtime code. Each entry's relative import closure is copied
 * byte for byte to the same relative path under `packages/client/src/kernel`, so relative imports resolve unchanged.
 * Only installed client schema libraries may be imported from outside the closure.
 */
export const CLIENT_RUNTIME_ENTRIES = [
  'access/sidebar-settings.ts',
  'application-data/contract.ts',
  'application-data/game-saves.ts',
  'content/contract/bounds.ts',
  'rating/question-management-schemas.ts',
] as const;
const RUNTIME_PACKAGES: ReadonlySet<string> = new Set(['@rezics/filter', 'elysia', 'typebox', 'typebox/value']);

export function runtimeClosure(
  entries: readonly string[] = CLIENT_RUNTIME_ENTRIES,
  sourceRoot = resolve(KERNEL, 'src'),
): Map<string, string> {
  const result = new Map<string, string>();
  const pending = [...entries];
  while (pending.length > 0) {
    const key = pending.pop()!;
    if (result.has(key)) continue;
    if (!key.endsWith('.ts') || key.endsWith('.d.ts'))
      throw new Error(`Runtime closure entry is not a TypeScript source: ${key}`);
    const content = readFileSync(resolve(sourceRoot, key), 'utf8');
    result.set(key, content);
    for (const specifier of declarationSpecifiers(content)) {
      if (specifier.startsWith('.')) {
        const target = relative(sourceRoot, resolve(sourceRoot, dirname(key), specifier))
          .split(sep)
          .join('/');
        if (target.startsWith('..') || !target.endsWith('.ts'))
          throw new Error(`Runtime closure ${key} imports ${specifier}, outside the Kernel source tree`);
        pending.push(target);
      } else if (!RUNTIME_PACKAGES.has(specifier)) {
        throw new Error(
          `Runtime closure ${key} imports ${specifier}; the installed package provides only ${[...RUNTIME_PACKAGES].join(', ')}`,
        );
      }
    }
  }
  return sorted(result);
}

if (import.meta.main) {
  const declarations = await clientDeclarations();
  console.log(`Kernel client declaration closure: ${declarations.size} members`);
  rmSync(CLIENT_DECLARATIONS, { recursive: true, force: true });
  mkdirSync(CLIENT_DECLARATIONS, { recursive: true });
  for (const [key, content] of declarations) {
    const path = resolve(CLIENT_DECLARATIONS, key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  const runtime = runtimeClosure();
  console.log(`Kernel client runtime closure: ${runtime.size} modules`);
  for (const [key, content] of runtime) {
    const path = resolve(CLIENT_DECLARATIONS, key);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content);
  }
  let totalUtf8Bytes = 0;
  let largestMember = { path: '', utf8Bytes: 0 };
  for (const entries of [declarations, runtime])
    for (const [path, content] of entries) {
      const utf8Bytes = Buffer.byteLength(content);
      totalUtf8Bytes += utf8Bytes;
      if (utf8Bytes > largestMember.utf8Bytes) largestMember = { path, utf8Bytes };
    }
  console.log(
    `Kernel client output inventory: ${JSON.stringify({
      members: declarations.size + runtime.size,
      totalUtf8Bytes,
      largestMember: { ...largestMember, path: largestMember.path.slice(0, 1024) },
    })}`,
  );
}

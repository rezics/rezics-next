import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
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

function declarationFiles(directory: string, prefix = ''): Map<string, string> {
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
      if (services.has(packageName))
        throw new Error(`Client declaration ${file} imports service package ${packageName}`);
    }
  }
}

/**
 * Installed consumers resolve SQL through `.sql.d.ts`. A `.sql` specifier would invoke the consumer's Reylo mapper
 * and look for Kernel SQL sources that are not in the package.
 */
export function rewriteSqlDeclarationSpecifiers(content: string): string {
  return content.replace(
    /(['"])(\.\.?\/[^'"]+)\.sql\1/g,
    (_match, quote: string, stem: string) => `${quote}${stem}.sql.d.ts${quote}`,
  );
}

/** TypeScript 7 writes a content-mapped `.sql` module as `name.d.sql.ts`. Resolution also accepts `name.sql.d.ts`, which is the name this closure walks. */
function publishSqlDeclarations(directory: string): void {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      publishSqlDeclarations(path);
      continue;
    }
    if (!entry.isFile() || !entry.name.endsWith('.d.sql.ts')) continue;
    const stem = entry.name.slice(0, -'.d.sql.ts'.length);
    renameSync(path, resolve(directory, `${stem}.sql.d.ts`));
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

function declarationPath(sourcePath: string, specifier: string): string {
  const path = resolve(dirname(sourcePath), specifier);
  if (path.endsWith('.d.ts')) return path;
  if (path.endsWith('.ts')) return `${path.slice(0, -3)}.d.ts`;
  if (path.endsWith('.js')) return `${path.slice(0, -3)}.d.ts`;
  return `${path}.d.ts`;
}

export function clientDeclarations(
  kernelDirectory = KERNEL,
  options: { repositoryRoot?: string; cacheDirectory?: string; compiler?: string } = {},
): Map<string, string> {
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

  const sourceRoot = resolve(outputDirectory, relative(repositoryRoot, kernelDirectory), 'src');
  publishSqlDeclarations(sourceRoot);
  const pending = ['http/kernel.d.ts', 'http/request.d.ts'];
  // Each public entry can depend on declarations outside the mounted routes.
  const clientManifest = resolve(repositoryRoot, 'packages/client/package.json');
  const entries: Record<string, string> = existsSync(clientManifest)
    ? JSON.parse(readFileSync(clientManifest, 'utf8')).exports
    : {};
  for (const entry of Object.values(entries)) {
    const source = readFileSync(resolve(dirname(clientManifest), entry), 'utf8');
    for (const specifier of declarationSpecifiers(source)) {
      if (specifier.startsWith('./kernel/')) {
        const path = declarationPath(resolve(sourceRoot, 'index.d.ts'), specifier.slice('./kernel/'.length));
        if (!existsSync(path))
          throw new Error(
            `Client public entry imports ${specifier}, but ${relative(sourceRoot, path)} was not emitted.`,
          );
        pending.push(relative(sourceRoot, path).split(sep).join('/'));
      }
    }
  }
  const declarations = new Map<string, string>();
  while (pending.length) {
    const key = pending.pop()!;
    if (declarations.has(key)) continue;
    const sourcePath = resolve(sourceRoot, key);
    const content = rewriteSqlDeclarationSpecifiers(readFileSync(sourcePath, 'utf8'));
    declarations.set(key, content);
    for (const specifier of declarationSpecifiers(content).filter((value) => /^\.{1,2}\//.test(value))) {
      const target = declarationPath(sourcePath, specifier);
      const targetKey = relative(sourceRoot, target).split(sep).join('/');
      if (!targetKey.startsWith('../') && !declarations.has(targetKey)) {
        if (!existsSync(target)) {
          const line = content.split('\n').find((line) => line.includes(specifier));
          throw new Error(`Client declaration ${key} imports ${specifier}, but ${targetKey} was not emitted.\n${line}`);
        }
        pending.push(targetKey);
      }
    }
  }
  assertNoServiceImports(declarations, repositoryRoot);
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
const RUNTIME_PACKAGES: ReadonlySet<string> = new Set(['elysia', 'typebox', 'typebox/value']);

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
  const declarations = clientDeclarations();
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

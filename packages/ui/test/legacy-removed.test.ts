import { expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const root = join(import.meta.dir, '..');
const repository = join(root, '..', '..');
const components = join(root, 'src', 'components');
const shadcn = join(root, 'src', 'shadcn');

const moduleNames = (directory: string) =>
  readdirSync(directory)
    .filter((file) => /\.tsx?$/.test(file) && !file.endsWith('.stories.tsx'))
    .map((file) => file.replace(/\.tsx?$/, ''));

/** Components built on Ark UI that nothing imports, so they are gone with the library. */
const arkOnly = [
  'announcement',
  'bottom-navigation',
  'client-only',
  'data-list',
  'environment',
  'float',
  'format',
  'frame',
  'highlight',
  'hint',
  'image-cropper',
  'json-tree-view',
  'link-overlay',
  'marquee',
  'presence',
  'qr-code',
  'status',
  'steps',
  'swap',
  'timer',
];

/** Legacy components whose control shadcn provides under another name. */
const renamed = ['password-input', 'skip-nav', 'segment-group', 'circular-progress', 'autocomplete', 'number-input'];
const legacy = new Set([...moduleNames(shadcn), ...renamed, ...arkOnly]);

function workspaceSources() {
  const files = Bun.spawnSync(['git', 'ls-files', '-z', 'apps', 'packages', 'services', 'specs'], { cwd: repository });
  if (files.exitCode !== 0) throw new Error(files.stderr.toString());
  return files.stdout
    .toString()
    .split('\0')
    .filter((file) => /\.(tsx?|mts|jsx?|mjs)$/.test(file) && existsSync(join(repository, file)));
}

const scanners = { ts: new Bun.Transpiler({ loader: 'ts' }), tsx: new Bun.Transpiler({ loader: 'tsx' }) };

function importsOf(file: string): string[] {
  const code = readFileSync(join(repository, file), 'utf8');
  try {
    return scanners[file.endsWith('x') ? 'tsx' : 'ts'].scanImports(code).map((item) => item.path);
  } catch {
    return [...code.matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)].map((match) => match[1]!);
  }
}

let scanned: Map<string, string[]> | undefined;
function workspaceImports(): ReadonlyMap<string, string[]> {
  return (scanned ??= new Map(workspaceSources().map((file) => [file, importsOf(file)])));
}

test('packages/ui exports no legacy component that has a shadcn counterpart, and no workspace imports one', () => {
  const exported = Object.keys(
    (JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { exports: Record<string, string> }).exports,
  );
  const present = moduleNames(components).filter((name) => legacy.has(name));
  expect(present).toEqual([]);
  expect(exported.filter((path) => legacy.has(path.slice(2)))).toEqual([]);

  const importers: string[] = [];
  for (const [file, imports] of workspaceImports()) {
    for (const path of imports) {
      let name: string | undefined;
      const alias = path.match(/^@rezics\/ui\/([^/]+)$/);
      if (alias) name = alias[1];
      else if (path.startsWith('.')) {
        const target = resolve(dirname(join(repository, file)), path);
        if (dirname(target) === components) name = basename(target).replace(/\.tsx?$/, '');
      }
      if (name && legacy.has(name)) importers.push(`${file}: ${path}`);
    }
  }
  expect(importers).toEqual([]);
});

test('packages/ui does not depend on @ark-ui/react and no source file in the workspace imports it', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, unknown>;
  const declared = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].filter((field) =>
    Object.keys((manifest[field] ?? {}) as Record<string, string>).some((name) => name.startsWith('@ark-ui/')),
  );
  expect(declared).toEqual([]);
  const arkImporters = [...workspaceImports()]
    .filter(([, imports]) => imports.some((path) => path.startsWith('@ark-ui/')))
    .map(([file]) => file);
  expect(arkImporters).toEqual([]);
});

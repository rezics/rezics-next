import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';

const root = join(import.meta.dir, '..');
const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));

function reachable(file: string, graph = new Map<string, string[]>()): Map<string, string[]> {
  if (graph.has(file)) return graph;
  const imports = new Bun.Transpiler({ loader: 'ts' }).scanImports(readFileSync(file, 'utf8'));
  const specifiers = imports.map((item) => item.path);
  graph.set(file, specifiers);
  for (const specifier of specifiers) {
    if (specifier.startsWith('.')) reachable(resolve(dirname(file), specifier), graph);
  }
  return graph;
}

test('display helpers resolve through the public entry using only local runtime imports', () => {
  const graph = reachable(Bun.resolveSync('@rezics/composition/display', root));
  const external = [...graph.values()].flat().filter((specifier) => !specifier.startsWith('.'));
  expect(external).toEqual([]);
});

test('the package entry reaches no Node built-in module', () => {
  const graph = reachable(join(root, 'src', 'index.ts'));
  expect(graph.size).toBeGreaterThan(5);
  const found = [...graph].flatMap(([file, specifiers]) =>
    specifiers
      .filter((specifier) => specifier.startsWith('node:') || builtins.has(specifier))
      .map((specifier) => `${relative(root, file)}: ${specifier}`),
  );
  expect(found).toEqual([]);
});

test('browser composition reaches the bounded constructor imports through the public type entry', () => {
  const graph = reachable(join(root, 'src', 'index.ts'));
  const typebox = [...graph.values()].flat().filter((id) => id === 'typebox' || id.startsWith('typebox/'));
  expect([...new Set(typebox)]).toEqual(['typebox/type']);
});

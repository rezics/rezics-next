import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';

const root = join(import.meta.dir, '..');
const scanner = new Bun.Transpiler({ loader: 'ts' });
const builtins = new Set(builtinModules.flatMap((name) => [name, `node:${name}`]));

function reachable(file: string, graph = new Map<string, string[]>()): Map<string, string[]> {
  if (graph.has(file)) return graph;
  const imports = scanner.scanImports(readFileSync(file, 'utf8'));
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

test('the package entry avoids Node built-ins and limits TypeBox to the public constructor entry', () => {
  const graph = reachable(Bun.resolveSync('@rezics/composition', root));
  const found = [...graph].flatMap(([file, specifiers]) =>
    specifiers
      .filter((specifier) => specifier.startsWith('node:') || builtins.has(specifier))
      .map((specifier) => `${relative(root, file)}: ${specifier}`),
  );
  expect(found).toEqual([]);
  const typebox = [...graph.values()].flat().filter((id) => id === 'typebox' || id.startsWith('typebox/'));
  expect([...new Set(typebox)]).toEqual(['typebox/type']);
});

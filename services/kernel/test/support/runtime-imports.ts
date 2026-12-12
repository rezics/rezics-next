import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

const src = resolve(import.meta.dir, '../../src');
const transpiler = new Bun.Transpiler({ loader: 'ts', target: 'bun' });

/** Inspect relative TypeScript dependencies without executing module registration code. */
export function runtimeImports(entries: readonly string[], options: { skipMissing?: boolean } = {}) {
  const parents = new Map<string, string | null>(entries.map((entry) => [entry, null] as const));
  const external = new Set<string>();
  const queue = [...entries];
  for (const file of queue) {
    const absolute = resolve(src, file);
    for (const { path } of transpiler.scanImports(readFileSync(absolute, 'utf8'))) {
      if (!path.startsWith('.') || !path.endsWith('.ts')) {
        external.add(path);
        continue;
      }
      const target = resolve(dirname(absolute), path);
      const next = relative(src, target).replaceAll('\\', '/');
      if (parents.has(next) || (options.skipMissing && !existsSync(target))) continue;
      parents.set(next, file);
      queue.push(next);
    }
  }

  function chain(file: string): string | null {
    if (!parents.has(file)) return null;
    const files = [file];
    for (let at = parents.get(file); at; at = parents.get(at)) files.unshift(at);
    return files.join(' -> ');
  }

  return { files: new Set(parents.keys()), external, chain };
}

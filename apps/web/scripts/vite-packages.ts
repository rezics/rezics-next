import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';

export function packageRootOf(resolved: string, name: string): string {
  const needle = `${sep}node_modules${sep}${name.replaceAll('/', sep)}`;
  const index = resolved.lastIndexOf(needle);
  if (index !== -1) return resolved.slice(0, index + needle.length);
  let current = resolved;
  for (;;) {
    try {
      const listed = JSON.parse(readFileSync(join(current, 'package.json'), 'utf8')) as { name?: string };
      if (listed.name === name) return current;
    } catch {
      // Walk toward the filesystem root until the named package directory is found.
    }
    const parent = dirname(current);
    if (parent === current) return dirname(resolved);
    current = parent;
  }
}

// Workerd's resolver does not select the import condition. Use the installed ESM entries for the
// packages whose CommonJS loaders cannot run there, leaving all other conditions unchanged.
export function esmExports(require: NodeJS.Require, name: string): Map<string, string> {
  const root = packageRootOf(realpathSync(require.resolve(name)), name);
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
    exports: Record<string, { import?: string } | string>;
  };
  const entries = new Map<string, string>();
  for (const [key, target] of Object.entries(manifest.exports)) {
    if (key === './package.json') continue;
    if (typeof target === 'string' || !target.import) throw new Error(`Missing ESM export for ${name} ${key}`);
    const specifier = key === '.' ? name : name + key.slice(1);
    entries.set(specifier, realpathSync(join(root, target.import)));
  }
  return entries;
}

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

test('only the shared menu and sheet adapters import the dropdown and drawer primitives', () => {
  const components = join(import.meta.dir, '../src/components');
  const owners: Record<string, string[]> = {};
  for (const file of new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: components })) {
    if (file.endsWith('.stories.tsx')) continue;
    const parser = new Bun.Transpiler({ loader: file.endsWith('.tsx') ? 'tsx' : 'ts' });
    for (const { path } of parser.scanImports(readFileSync(join(components, file), 'utf8'))) {
      const primitive = path.match(/(?:^|\/)shadcn\/(dropdown-menu|drawer)(?:\.tsx?)?$/)?.[1];
      if (primitive) (owners[primitive] ??= []).push(file);
    }
  }
  expect(new Set(owners['dropdown-menu'])).toEqual(new Set(['menu-dropdown-panel.tsx']));
  expect(new Set(owners.drawer)).toEqual(new Set(['bottom-sheet.tsx']));
});

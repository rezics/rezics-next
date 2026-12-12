import { readFileSync } from 'node:fs';
import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

const source = resolve(import.meta.dir, '../src');

test('web source uses the responsive Menu component instead of importing shadcn dropdown or menu drawers', () => {
  const offending: string[] = [];
  for (const file of new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: source })) {
    if (file.endsWith('.d.ts')) continue;
    const text = readFileSync(resolve(source, file), 'utf8');
    const importsDropdown = /from\s+['"][^'"]*shadcn\/dropdown-menu(?:\.tsx?)?['"]/.test(text);
    const importsMenuDrawer =
      /from\s+['"][^'"]*shadcn\/drawer(?:\.tsx?)?['"]/.test(text) &&
      (/aria-haspopup\s*=\s*['"]menu['"]/.test(text) || /data-menu|menuOpen|MenuOpen/.test(text));
    if (importsDropdown || importsMenuDrawer) offending.push(file);
  }
  expect(offending, `Direct menu primitives remain in: ${offending.join(', ')}`).toEqual([]);
});

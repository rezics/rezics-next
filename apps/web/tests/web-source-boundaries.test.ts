import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = join(import.meta.dir, '../src');
const shadcn = join(import.meta.dir, '../../../packages/ui/src/shadcn');
const privateVerificationImports =
  /\/(?:search\/(?:search-recovery-retry|suggestions)|media\/kernel|session\/(?:request|query)|kernel\/platform-closed)(?:\.[jt]sx?)?$/;

test('Web respects package entry points, shared UI and the owners of verification and entry writes', () => {
  const replaced = new Set(
    [...new Bun.Glob('**/*.tsx').scanSync({ cwd: shadcn })].map((file) => `@rezics/ui/${file.slice(0, -4)}`),
  );
  const tsconfig = { compilerOptions: { jsx: 'react' } } as const;
  const ts = new Bun.Transpiler({ loader: 'ts', tsconfig });
  const tsx = new Bun.Transpiler({ loader: 'tsx', tsconfig });
  const violations: string[] = [];
  let scanned = 0;

  for (const file of new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: source })) {
    if (file.endsWith('.d.ts')) continue;
    const code = readFileSync(join(source, file), 'utf8');
    scanned++;
    if (file !== 'library/entries-read.ts' && /\blibraryEntries\([^()]*\)\s*\.(?:put|delete)\b/.test(code))
      violations.push(`${file}: write through the library entry owner`);

    const verification = /^settings\/(?:contract|core|application)\/verification\.ts$/.test(file);
    const scanner = file.endsWith('.tsx') ? tsx : ts;
    for (const { path } of scanner.scanImports(code)) {
      if (path.includes('packages/composition/'))
        violations.push(`${file}: use the composition package entry for ${path}`);
      if (path.startsWith('@ark-ui/') || replaced.has(path)) violations.push(`${file}: retired UI import ${path}`);
      if (verification && privateVerificationImports.test(path))
        violations.push(`${file}: private verification dependency ${path}`);
      if (
        /shadcn\/dropdown-menu(?:\.tsx?)?$/.test(path) ||
        (/shadcn\/drawer(?:\.tsx?)?$/.test(path) &&
          /aria-haspopup\s*=\s*['"]menu['"]|data-menu|menuOpen|MenuOpen/.test(code))
      )
        violations.push(`${file}: use the shared responsive menu for ${path}`);
    }
  }
  expect(scanned).toBeGreaterThan(0);
  expect(violations.sort()).toEqual([]);
});

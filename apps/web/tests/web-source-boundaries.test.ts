import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { collectModuleSpecifiers } from '../../../scripts/workspace-imports.ts';

const source = join(import.meta.dir, '../src');
const shadcn = join(import.meta.dir, '../../../packages/ui/src/shadcn');
const privateVerificationImports =
  /\/(?:search\/(?:search-recovery-retry|suggestions)|media\/kernel|session\/(?:request|query)|kernel\/platform-closed)(?:\.[jt]sx?)?$/;

test('Web respects package entry points, shared UI and the owners of verification and entry writes', () => {
  const replaced = new Set(
    [...new Bun.Glob('**/*.tsx').scanSync({ cwd: shadcn })].map((file) => `@rezics/ui/${file.slice(0, -4)}`),
  );
  const violations: string[] = [];
  const entryWriters: string[] = [];
  const verificationFiles = new Set(
    ['application', 'contract', 'core'].map((layer) => `settings/${layer}/verification.ts`),
  );

  for (const file of new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: source })) {
    if (file.endsWith('.d.ts')) continue;
    const code = readFileSync(join(source, file), 'utf8');
    if (/\blibraryEntries\s*\([^;]*?\)\s*\.\s*(?:put|delete)\b/.test(code)) entryWriters.push(file);

    const verification = verificationFiles.delete(file);
    // Keep type-only imports and re-exports, skipping unrelated modules before building an AST.
    if (
      !verification &&
      !/@ark-ui\/|@rezics\/ui\/|packages\/composition\/|shadcn\/(?:dropdown-menu|drawer)|\\[ux]/.test(code)
    )
      continue;
    for (const path of collectModuleSpecifiers(file, code)) {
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
  expect(entryWriters).toEqual(['library/shelf/entries-read.ts']);
  expect([...verificationFiles]).toEqual([]);
  expect(violations.sort()).toEqual([]);
});

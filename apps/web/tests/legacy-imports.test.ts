import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const source = join(import.meta.dir, '..', 'src');
const read = (file: string) => readFileSync(join(source, file), 'utf8');

function uiImports(code: string, loader: 'ts' | 'tsx'): string[] {
  return new Bun.Transpiler({ loader, tsconfig: { compilerOptions: { jsx: 'react' } } })
    .scanImports(code)
    .map((item) => item.path)
    .filter((path) => path.startsWith('@rezics/ui/'));
}

test('no site source imports a legacy @rezics/ui component that has a shadcn counterpart', () => {
  const files = [...new Bun.Glob('**/*.{ts,tsx}').scanSync({ cwd: source })].filter((file) => !file.endsWith('.d.ts'));
  expect(files.length).toBeGreaterThan(10);
  const legacy = files.flatMap((file) =>
    uiImports(read(file), file.endsWith('.tsx') ? 'tsx' : 'ts')
      .map((path) => path.slice('@rezics/ui/'.length))
      .filter(
        (name) =>
          !name.startsWith('shadcn/') &&
          existsSync(join(import.meta.dir, '../../../packages/ui/src/shadcn', name + '.tsx')),
      )
      .map((name) => `${file}: @rezics/ui/${name}`),
  );
  expect(legacy).toEqual([]);
  // Nothing under the site reaches for Ark UI directly either.
  const ark = files.filter((file) => /@ark-ui\//.test(read(file)));
  expect(ark).toEqual([]);
});

test('byline initials respect the visible name and script', async () => {
  const { initials } = await import('../src/threads/initials.ts');
  expect(initials('Alice Brown')).toBe('AB');
  expect(initials('alice')).toBe('A');
  expect(initials('élodie')).toBe('É');
  expect(initials('陈丹尼')).toBe('陈');
  expect(initials('김민지')).toBe('김');
  expect(initials('Daniel Chen 陈丹尼')).toBe('DC');
  expect(initials('Daniel 陈丹尼')).toBe('D');
  expect(initials('Lin·Mei')).toBe('LM');
  expect(initials('  ')).toBe('?');
  expect(initials('@@')).toBe('?');
  expect(initials('42')).toBe('4');
});

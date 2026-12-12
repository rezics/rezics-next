import { expect, test } from 'bun:test';
import { runtimeImports } from '../support/runtime-imports.ts';

test('search work never loads the HTTP server', () => {
  const { files, chain } = runtimeImports(['search/work.ts']);
  expect(chain('server.ts')).toBeNull();
  expect(files.has('search/runner.ts')).toBe(true);
});

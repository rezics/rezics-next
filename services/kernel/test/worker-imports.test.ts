import { expect, test } from 'bun:test';
import { runtimeImports } from './support/runtime-imports.ts';

test('the kernel worker never loads the HTTP server', () => {
  const { files, chain } = runtimeImports(['worker.ts'], { skipMissing: true });
  expect(chain('server.ts')).toBeNull();
  expect(files.has('composition/work-modules.ts')).toBe(true);
  expect(files.has('composition/content.ts')).toBe(true);
  expect(files.has('composition/community.ts')).toBe(true);
  expect(chain('content/register.ts')).toContain('composition/work-modules.ts');
  expect(chain('community/declaration.ts')).toContain('composition/work-modules.ts');
});

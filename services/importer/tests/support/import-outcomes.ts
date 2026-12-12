import { expect } from 'bun:test';
import { resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

type OutcomeOptions = {
  driver?: string;
  timeoutMs?: number | null;
  cwd?: string;
  tmpdir?: string;
  requiredCases?: readonly string[];
};

/** Run all frozen scenarios in an isolated process and check the completed counts, independent of source formatting. */
export async function runImportOutcomes(
  directory: string,
  name: string,
  count: number,
  { driver, timeoutMs = 30_000, cwd, tmpdir, requiredCases = [] }: OutcomeOptions = {},
) {
  const suite = resolve(import.meta.dir, '../../../../specs/imports-' + name + '.test.ts');
  const binding = 'IMPORT_' + name.toUpperCase().replaceAll('-', '_') + '_DRIVER';
  const timeout = timeoutMs === null ? [] : ['--timeout', String(timeoutMs)];
  const child = Bun.spawn([process.execPath, 'test', ...timeout, suite], {
    ...(cwd ? { cwd } : {}),
    env: {
      ...process.env,
      ...(tmpdir ? { TMPDIR: tmpdir } : {}),
      [binding]: driver ?? resolve(directory, name + '-driver.ts'),
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  const output = stripVTControlCharacters(stdout + stderr);
  if (code !== 0) console.error(output);
  expect(code).toBe(0);
  expect(output).toMatch(new RegExp('^\\s*' + count + ' pass$', 'm'));
  expect(output).toMatch(/^\s*0 fail$/m);
  expect(output).not.toMatch(/^\s*[1-9]\d* (skip|todo)$/im);
  for (const required of requiredCases) expect(output).toContain('(pass) ' + required);
}

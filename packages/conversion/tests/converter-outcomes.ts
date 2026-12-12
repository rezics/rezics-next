import { expect, test } from 'bun:test';
import { resolve } from 'node:path';

// Each specification intercepts process-wide I/O. Give each real converter its own isolated Bun process.
export function converterOutcomes(source: 'bangumi' | 'open-library' | 'vndb' | 'wikidata') {
  test(`${source} outcomes pass with the production converter`, async () => {
    const suite = resolve(import.meta.dir, `../../../specs/imports-${source}.test.ts`);
    const driver = resolve(import.meta.dir, `${source}-driver.ts`);
    const key = `IMPORT_${source.toUpperCase().replace('-', '_')}_DRIVER`;
    const child = Bun.spawn([process.execPath, 'test', '--timeout', '30000', suite], {
      env: { ...process.env, [key]: driver },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    const output = stdout + stderr;
    expect(code, output).toBe(0);
    expect(output).toMatch(/^\s*[1-9]\d* pass$/m);
    expect(output).not.toMatch(/^\s*[1-9]\d* (fail|skip|todo)$/m);
  }, 120_000);
}

import { expect } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

type StoryResult = {
  name: string;
  assertionResults: { status: string; title: string; failureMessages: string[] }[];
};

/**
 * One browser run per selected group. Keep the package cwd for shared Storybook discovery and require
 * actual results from every requested file, even if the child exits successfully.
 */
export async function checkStories(root: string, files: string[], probe = false) {
  expect(files.length).toBeGreaterThan(0);
  const temp = join(root, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const directory = mkdtempSync(join(temp, 'storybook-check-'));
  const report = join(directory, 'stories.json');
  try {
    const child = Bun.spawn(['bun', 'x', 'vitest', 'run', ...files, '--reporter=json', `--outputFile=${report}`], {
      cwd: root,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, CI: '1', REZICS_UI_ACCESSIBILITY_PROBE: probe ? '1' : '0' },
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    const diagnostics = `${stdout.slice(-3000)}\n${stderr.slice(-5000)}`;
    expect(existsSync(report), diagnostics).toBe(true);
    const { testResults } = JSON.parse(readFileSync(report, 'utf8')) as { testResults: StoryResult[] };
    const covered = new Set(
      testResults.filter((file) => file.assertionResults.length).map((file) => resolve(root, file.name)),
    );
    const selected = new Set(files.map((file) => resolve(root, file)));
    expect(covered, diagnostics).toEqual(selected);
    const failures = testResults.flatMap((file) =>
      file.assertionResults
        .filter(({ status }) => status !== 'passed')
        .map(({ title, status, failureMessages }) => ({
          file: file.name,
          title,
          status,
          detail: failureMessages.join('\n').slice(0, 2000),
        })),
    );
    if (probe) {
      expect(code, diagnostics).toBe(1);
      expect(failures).toHaveLength(1);
      expect(failures[0]!.status).toBe('failed');
      expect(failures[0]!.detail).toMatch(/button-name|Buttons must have discernible text/i);
    } else {
      expect(failures).toEqual([]);
      expect(code, diagnostics).toBe(0);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

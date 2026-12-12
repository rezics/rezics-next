import { beforeEach, expect, mock, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { StackRun } from '../../../scripts/stack-run.ts';

const root = resolve(import.meta.dir, '../../..');
const handed: StackRun[] = [];
let exitCode = 0;

// Intercept both entry points before loading any command. Never invoke a native callback here.
async function capture(run: StackRun) {
  handed.push(run);
  return exitCode;
}

mock.module('./check-placement.ts', () => ({ placeWebCheck: capture }));
mock.module('../../../scripts/stack-run.ts', () => ({ stackRun: capture }));
const { placeBrowserCheck } = await import('./check.ts');
const { runScreenshots } = await import('./screenshots.ts');
const { runRecord } = await import('./record.ts');

beforeEach(() => {
  handed.length = 0;
  exitCode = 0;
});

test('browser placement returns its report and propagates a failed host exit without replay', async () => {
  exitCode = 75;
  const result = await placeBrowserCheck(['tests/page-stories.test.ts'], { testScript: 'bun run test' });
  expect(result.code).toBe(75);
  expect(result.failed).toEqual(['browser check exited 75']);
  expect(handed).toHaveLength(1);
  const run = handed[0]!;
  expect(run.returns).toHaveLength(1);
  const report = run.returns![0]!;
  expect(report).toMatch(/^\.temp\/web-check-/);
  expect(run.command).toEqual([
    'bun',
    'scripts/check.ts',
    '--browser',
    '--report',
    report,
    '--test-command',
    'bun run test',
    'tests/page-stories.test.ts',
  ]);
  expect(existsSync(join(root, report))).toBe(false);
});

test('worker screenshot output and artifact return use the same workspace-relative directory', async () => {
  const story = 'pages-subjects-missing-subject--signed-out';
  await runScreenshots(['--story', story, '--out', join(root, '.temp/shots')]);
  await runScreenshots([]);
  expect(handed.map(({ command, returns }) => ({ command, returns }))).toEqual([
    { command: ['bun', 'scripts/screenshots.ts', '--story', story, '--out', '.temp/shots'], returns: ['.temp/shots'] },
    { command: ['bun', 'scripts/screenshots.ts', '--out', '.temp/screenshots'], returns: ['.temp/screenshots'] },
  ]);
  await expect(runScreenshots(['--out', resolve(root, '../outside')])).rejects.toThrow(
    'inside the candidate workspace',
  );
  expect(handed).toHaveLength(2);
});

test('a single My Realms refresh only returns its own file', async () => {
  await runRecord(['offer', 'order-paid']);
  await runRecord(['my-realms']);
  expect(handed.map(({ command, returns }) => ({ command, returns }))).toEqual([
    { command: ['bun', 'scripts/record.ts', 'offer', 'order-paid'], returns: ['apps/web/src/kernel/recorded'] },
    { command: ['bun', 'scripts/record.ts', 'my-realms'], returns: ['apps/web/src/kernel/recorded/my-realms.json'] },
  ]);
});

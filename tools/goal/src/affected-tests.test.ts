import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  affectedTestFiles,
  affectedTestFilesBySource,
  siblingTestFiles,
  workerTestCommands,
} from './affected-tests.ts';
import { checkSettings, loadSettings } from './config.ts';
import defaults from '../defaults.json';
import { createVerifierChecks, projectVerifierLandings } from './dev-verifier-plan.ts';
import { git } from './merge.ts';
import { failingTestFiles } from './merge-train.ts';
import { settle } from './settle.ts';
import { integrationHarness, temporaryDirectory } from './test-support.ts';

test('existing supported sibling tests are discovered once and routed through the appropriate existing runner', () => {
  const directory = temporaryDirectory();
  try {
    const root = directory.path;
    const write = (path: string) => {
      mkdirSync(join(root, dirname(path)), { recursive: true });
      writeFileSync(join(root, path), '');
    };
    [
      'apps/web/scripts/focused.ts',
      'apps/web/src/shelf.ts',
      'apps/web/tests/shelf.spec.tsx',
      'packages/ui/src/button.ts',
      'packages/ui/src/button.tsx',
      'packages/ui/tests/button.test.ts',
      'packages/filter/src/filter.ts',
      'packages/filter/test/filter.test.ts',
      'scripts/check.ts',
      'scripts/check.spec.ts',
      'scripts/check.test.mjs',
      'services/kernel/src/library.ts',
      'services/kernel/test/library.test.ts',
      'services/kernel/test/library/shelf.test.ts',
    ].forEach(write);
    expect(
      siblingTestFiles(
        [
          'apps/web/src/shelf.ts',
          'packages/ui/src/button.ts',
          'packages/ui/src/button.tsx',
          'packages/filter/src/filter.ts',
          'scripts/check.ts',
          'services/kernel/src/library.ts',
        ],
        root,
      ),
    ).toEqual([
      'apps/web/tests/shelf.spec.tsx',
      'packages/filter/test/filter.test.ts',
      'packages/ui/tests/button.test.ts',
      'scripts/check.spec.ts',
      'scripts/check.test.mjs',
    ]);
    expect(
      workerTestCommands(
        ['apps/web/src/shelf.ts', 'packages/filter/src/filter.ts', 'services/kernel/test/library/shelf.test.ts'],
        root,
      ),
    ).toEqual([
      ['bun', 'run', '--cwd', 'services/kernel', 'check', 'test/library/shelf.test.ts'],
      ['bun', 'apps/web/scripts/focused.ts', '--private-network', '--', 'bun', 'test', 'tests/shelf.spec.tsx'],
      ['bun', 'test', 'packages/filter/test/filter.test.ts'],
    ]);
  } finally {
    directory.close();
  }
});

test('changed sources select transitive candidate test consumers without unrelated provider fixtures', () => {
  const files = new Map([
    ['tools/goal/src/ledger.ts', 'export const readLedger = () => 1;'],
    [
      'tools/goal/src/hourly-report.ts',
      "import { readLedger } from './ledger.ts';\nexport const report = () => readLedger();",
    ],
    ['tools/goal/src/hourly-report.test.ts', "import { report } from './hourly-report.ts';\nvoid report;"],
    ['tools/goal/src/provider.ts', 'export const provider = () => 1;'],
    ['tools/goal/src/provider-fixture.test.ts', "import { provider } from './provider.ts';\nvoid provider;"],
    [
      'tools/goal/src/workspace-fixture.test.ts',
      "import { makeWorkspace } from './workspace.ts';\nvoid makeWorkspace;",
    ],
    ['tools/goal/src/workspace.ts', 'export const makeWorkspace = () => ({});'],
  ]);

  expect(affectedTestFiles(['tools/goal/src/ledger.ts'], [...files.keys()], (path) => files.get(path))).toEqual([
    'tools/goal/src/hourly-report.test.ts',
  ]);
});

test('release impact stops at tested consumers, type-only implementation edges and unchanged shared setup', () => {
  const files = new Map([
    ['tools/goal/src/clock.ts', 'export const hour = () => 1;'],
    ['tools/goal/src/report.ts', "import { hour } from './clock.ts'; export const report = () => hour();"],
    ['tools/goal/src/report.test.ts', "import { report } from './report.ts';"],
    ['tools/goal/src/controller.ts', "import { report } from './report.ts'; export const control = report;"],
    ['tools/goal/src/controller.test.ts', "import { control } from './controller.ts';"],
    ['tools/goal/src/untyped.ts', "import { hour } from './clock.ts'; export const tick = hour;"],
    ['tools/goal/src/types-only.ts', "import type { tick } from './untyped.ts'; export type Tick = typeof tick;"],
    ['tools/goal/src/types-only.test.ts', "import type { Tick } from './types-only.ts';"],
    ['tools/goal/src/test-support.ts', "import { hour } from './clock.ts'; export const fixture = hour;"],
    ['tools/goal/src/provider.test.ts', "import { fixture } from './test-support.ts';"],
  ]);
  const affected = (path: string) =>
    affectedTestFilesBySource([path], [...files.keys()], (path) => files.get(path), {
      testedOwnerBoundaries: true,
    }).get(path);
  expect(affected('tools/goal/src/clock.ts')).toEqual(['tools/goal/src/report.test.ts']);
  expect(affected('tools/goal/src/report.ts')).toEqual([
    'tools/goal/src/controller.test.ts',
    'tools/goal/src/report.test.ts',
  ]);
  expect(affected('tools/goal/src/test-support.ts')).toEqual(['tools/goal/src/provider.test.ts']);
});

type Harness = ReturnType<typeof integrationHarness>;
function stabilizeHarness() {
  const h = integrationHarness();
  h.ensureDev();
  git(h.root, 'branch', 'stabilize', 'dev');
  return {
    ...h,
    dispatch: (file: string) => h.dispatch(file, [], ['true'], 'fixture', 'stabilize'),
    advanceBase: (file: string, content = file) => h.advanceBranch('stabilize', file, content),
  };
}

const command = (script: string) => ['bun', '-e', script];
const lines = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : []);
function failureCheck(h: Harness, file: string, output: string, shared = false) {
  const runs = join(h.settings.stateDirectory, 'affected-runs');
  const argv = command(`
    const fs = require('node:fs');
    fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify({ cwd: process.cwd(), affected: process.env.KERNEL_CHECK_AFFECTED }) + '\\n');
    if (${shared} || fs.existsSync(${JSON.stringify(file)})) {
      console.error(${JSON.stringify(output)});
      process.exit(1);
    }
  `);
  h.settings.affectedTests = [{ paths: ['**'], command: argv }];
  return { runs, argv };
}

test('dev lands source and leaves the affected check in the independent verifier plan', async () => {
  const h = integrationHarness();
  try {
    h.ensureDev();
    const base = h.head();
    const { runs, argv } = failureCheck(h, 'absent', 'unused');
    h.settings.verifierChecks = [{ paths: ['feature'], command: argv }];
    const task = h.dispatch('feature');
    await h.start(task);
    expect(lines(runs)).toHaveLength(0);
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    expect(h.queue.next()!.request.affectedTests).toBeUndefined();
    await h.train();
    expect(lines(runs)).toHaveLength(0);
    expect(h.outcomes[0]!.passed).toBe(true);
    const landed = h.head();
    expect(landed).toBe(h.head(task.branch));
    expect(h.store.task(task.id).state).toBe('integrated');
    const history = projectVerifierLandings(h.root, h.store, base, landed);
    expect(createVerifierChecks(h.settings, history)).toContainEqual({ command: argv, closure: ['feature'] });
  } finally {
    h.dispose();
  }
}, 60_000);

test('stabilize refuses introduced affected failures and names their files, but allows shared failures', async () => {
  for (const shared of [false, true]) {
    const h = stabilizeHarness();
    try {
      h.advanceBase('test/access.test.ts');
      const base = h.advanceBase('test/gates.test.ts');
      const { runs, argv } = failureCheck(
        h,
        'broken',
        'Kernel tests failed for 2 file(s):\ntest/access.test.ts\ntest/gates.test.ts',
        shared,
      );
      const task = h.dispatch('broken');
      await h.start(task);
      expect(lines(runs)).toHaveLength(0);
      await h.train(undefined, false);
      expect(lines(runs)).toHaveLength(2);
      expect(h.outcomes[0]!.passed).toBe(shared);
      if (shared) {
        expect(h.head('stabilize')).toBe(h.head(task.branch));
        expect(readFileSync(h.outcomes[0]!.logPath, 'utf8')).toContain('Base already shares');
      } else {
        expect(h.head('stabilize')).toBe(base);
        expect(h.outcomes[0]!.stage).toBe('gate');
        expect(h.outcomes[0]!.failedCommand).toEqual(argv);
        expect(h.outcomes[0]!.failsOnMain).toBe(false);
        expect(h.outcomes[0]!.firstFailure!.assertion).toContain('test/access.test.ts');
        expect(h.outcomes[0]!.firstFailure!.excerpt).toContain('test/gates.test.ts');
      }
      const observations = lines(runs).map((line) => JSON.parse(line));
      expect(observations).toHaveLength(2);
      expect(observations[0].affected).toBe(base);
      expect(observations[1].affected).toBe('');
      expect(observations[1].cwd).not.toBe(task.worktree);
      expect(existsSync(observations[1].cwd)).toBe(false);
    } finally {
      h.dispose();
    }
  }
});

test('stabilize lands with no configured affected check', async () => {
  const h = stabilizeHarness();
  try {
    h.settings.affectedTests = [];
    const task = h.dispatch('accepted');
    await h.start(task);
    expect(h.queue.next()!.request.affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(true);
    expect(h.head('stabilize')).toBe(h.head(task.branch));
  } finally {
    h.dispose();
  }
}, 60_000);

test('stabilize refuses only the new failing file when the base already fails another test', async () => {
  const h = stabilizeHarness();
  try {
    h.advanceBase('test/shared.test.ts');
    h.advanceBase('test/new.test.ts');
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    const argv = command(`
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(runs)}, process.cwd() + '\\n');
      console.error(fs.existsSync('broken')
        ? 'Kernel tests failed for 2 file(s):\\ntest/shared.test.ts\\ntest/new.test.ts'
        : 'Kernel tests failed for 1 file(s):\\ntest/shared.test.ts');
      process.exit(1);
    `);
    h.settings.affectedTests = [{ paths: ['**'], command: argv }];
    for (let index = 0; index < 2; index++) {
      const task = h.dispatch(index === 0 ? 'broken' : 'other');
      await h.start(task);
      await h.train(undefined, false);
    }
    expect(h.outcomes[0]!.passed).toBe(false);
    expect(h.outcomes[0]!.firstFailure!.assertion).toContain('test/new.test.ts');
    expect(h.outcomes[0]!.firstFailure!.assertion).not.toContain('test/shared.test.ts');
    expect(h.outcomes[1]!.passed).toBe(true);
    expect(lines(runs)).toHaveLength(4); // Two attempt checks and one baseline per distinct set of failing files.
  } finally {
    h.dispose();
  }
}, 60_000);

test('the base runs only the files that failed on the branch, and the same files reuse its result', async () => {
  const h = stabilizeHarness();
  try {
    h.advanceBase('test/new.test.ts');
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    const argv = command(`
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify(process.argv) + '\\n');
      if (!fs.existsSync('broken')) process.exit(0);
      console.error('Kernel tests failed for 1 file(s):\\ntest/new.test.ts');
      process.exit(1);
    `);
    h.settings.affectedTests = [{ paths: ['**'], command: argv }];
    for (let index = 0; index < 2; index++) {
      const task = h.dispatch('broken');
      await h.start(task);
      await h.train(undefined, false);
    }
    expect(h.outcomes.map((outcome) => outcome.passed)).toEqual([false, false]);
    const calls = lines(runs).map((line) => JSON.parse(line) as string[]);
    // Two candidate checks without explicit files and one baseline scoped to the failed file.
    expect(calls.filter((args) => args.includes('test/new.test.ts'))).toHaveLength(1);
    expect(calls).toHaveLength(3);
  } finally {
    h.dispose();
  }
}, 60_000);

test('a failure that names no test file is refused with its output and runs no baseline on the base', async () => {
  const h = stabilizeHarness();
  try {
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    const argv = command(`
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(runs)}, process.cwd() + '\\n');
      if (!fs.existsSync('broken')) process.exit(0);
      console.error('error: the check stopped before any test file ran');
      process.exit(1);
    `);
    h.settings.affectedTests = [{ paths: ['**'], command: argv }];
    const task = h.dispatch('broken');
    await h.start(task);
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(false);
    expect(h.outcomes[0]!.failedCommand).toEqual(argv);
    expect(h.outcomes[0]!.firstFailure!.assertion + h.outcomes[0]!.firstFailure!.excerpt).toContain(
      'the check stopped before any test file ran',
    );
    // Only the attempt's own check ran: an unbounded baseline once ran the whole kernel suite inside the train.
    expect(lines(runs)).toHaveLength(1);
  } finally {
    h.dispose();
  }
}, 60_000);

test('a check-host transport failure is retried once, then lands unverified with a log note', async () => {
  const h = stabilizeHarness();
  try {
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    h.settings.affectedTests = [
      {
        paths: ['**'],
        command: command(`
      require('node:fs').appendFileSync(${JSON.stringify(runs)}, 'run\\n');
      console.error('remote-check: connection to host failed during workspace upload before a result');
      process.exit(75);
    `),
      },
    ];
    const task = h.dispatch('feature');
    await h.start(task);
    expect(lines(runs)).toHaveLength(0);
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(lines(runs)).toHaveLength(2);
    expect(h.outcomes[0]!.passed).toBe(true);
    expect(readFileSync(h.outcomes[0]!.logPath, 'utf8')).toContain('unverified (landing allowed)');
  } finally {
    h.dispose();
  }
}, 60_000);

test('kernel database storage exhaustion is recorded unverified without failing files', async () => {
  const h = stabilizeHarness();
  try {
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    const failureLine =
      'kernel check: environment failure: database storage full (SQLSTATE 53100) on check-host; 0 of 100 bytes free';
    h.settings.affectedTests = [
      {
        paths: ['**'],
        command: command(`
      require('node:fs').appendFileSync(${JSON.stringify(runs)}, 'run\\n');
      console.error(${JSON.stringify(failureLine)});
      process.exit(75);
    `),
      },
    ];
    const task = h.dispatch('feature');
    await h.start(task);
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(true);
    expect(lines(runs)).toHaveLength(1);
    expect(readFileSync(h.outcomes[0]!.logPath, 'utf8')).toContain('Affected test unverified (landing allowed)');
  } finally {
    h.dispose();
  }
}, 60_000);

test('the base receives only failing files present there, and branch-added failures are introduced', async () => {
  const h = stabilizeHarness();
  try {
    h.advanceBase('test/shared.test.ts');
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    const sharedFailure = 'Kernel tests failed for 1 file(s):\ntest/shared.test.ts';
    const branchFailures = 'Kernel tests failed for 2 file(s):\ntest/added.test.ts\ntest/shared.test.ts';
    const argv = command(`
      const fs = require('node:fs');
      const files = process.argv.filter((arg) => arg.endsWith('.test.ts'));
      fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify({ files, cwd: process.cwd() }) + '\\n');
      console.error(fs.existsSync('test/added.test.ts') ? ${JSON.stringify(branchFailures)} : ${JSON.stringify(sharedFailure)});
      process.exit(1);
    `);
    h.settings.affectedTests = [{ paths: ['**'], command: argv }];
    const task = h.dispatch('test/added.test.ts');
    await h.start(task);
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(false);
    expect(h.outcomes[0]!.firstFailure!.assertion).toContain('test/added.test.ts');
    expect(h.outcomes[0]!.firstFailure!.assertion).not.toContain('test/shared.test.ts');
    const observations = lines(runs).map((line) => JSON.parse(line) as { files: string[]; cwd: string });
    expect(observations).toHaveLength(2);
    expect(observations[0]!.files).toEqual([]);
    expect(observations[1]!.files).toEqual(['test/shared.test.ts']);
    expect(observations[1]!.cwd).not.toBe(task.worktree);
  } finally {
    h.dispose();
  }
}, 60_000);

test('when every failing file is absent from the base, no base check runs and the added file is refused', async () => {
  const h = stabilizeHarness();
  try {
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    const argv = command(`
      require('node:fs').appendFileSync(${JSON.stringify(runs)}, process.cwd() + '\\n');
      console.error('Kernel tests failed for 1 file(s):\\nadded.test.ts');
      process.exit(1);
    `);
    h.settings.affectedTests = [{ paths: ['**'], command: argv }];
    const task = h.dispatch('added.test.ts');
    await h.start(task);
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(false);
    expect(h.outcomes[0]!.firstFailure!.assertion).toContain('added.test.ts');
    expect(lines(runs)).toHaveLength(1);
  } finally {
    h.dispose();
  }
}, 60_000);

test('a successful transport retry records a passed affected check', async () => {
  const h = stabilizeHarness();
  try {
    const mark = join(h.settings.stateDirectory, 'retried');
    h.settings.affectedTests = [
      {
        paths: ['**'],
        command: command(`
      const fs = require('node:fs');
      if (!fs.existsSync(${JSON.stringify(mark)})) {
        fs.writeFileSync(${JSON.stringify(mark)}, 'retry');
        console.error('remote-check: no check host answered'); process.exit(1);
      }
      console.log('passed after retry');
    `),
      },
    ];
    const task = h.dispatch('feature');
    await h.start(task);
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(true);
    const log = readFileSync(h.outcomes[0]!.logPath, 'utf8');
    expect(log).toContain('Check-host transport failed; retrying once');
    expect(log).toContain('passed after retry');
    expect(log).toContain('Affected test: passed');
    expect(h.outcomes[0]!.firstFailure).toBeUndefined();
  } finally {
    h.dispose();
  }
}, 60_000);

test('an unplaceable affected selection is recorded unverified from its announcement', async () => {
  const h = stabilizeHarness();
  try {
    const announcement = 'Affected mode: unverified, 0 of 4 test files selected (services/kernel/scripts/check.ts)';
    h.settings.affectedTests = [
      { paths: ['**'], command: command(`console.log(${JSON.stringify(announcement)}); process.exitCode = 1`) },
    ];
    const task = h.dispatch('feature');
    await h.start(task);
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(true);
    const log = readFileSync(h.outcomes[0]!.logPath, 'utf8');
    expect(log).toContain(announcement);
    expect(log).toContain('Affected test unverified (landing allowed)');
  } finally {
    h.dispose();
  }
}, 60_000);

test('affected-test settings use defaults, accept local overrides and reject malformed commands', () => {
  const h = integrationHarness();
  try {
    const settings = () => loadSettings({ cwd: h.root, env: {} });
    expect(settings().affectedTests).toEqual(defaults.affectedTests);
    const local = JSON.parse(readFileSync(h.settings.localFile, 'utf8'));
    local.affectedTests = [{ paths: ['**'], command: ['true'] }];
    writeFileSync(h.settings.localFile, JSON.stringify(local));
    expect(settings().affectedTests).toEqual(local.affectedTests);
    local.affectedTests = [];
    writeFileSync(h.settings.localFile, JSON.stringify(local));
    expect(settings().affectedTests).toEqual([]);
    local.affectedTests = [{ paths: ['**'], command: [] }];
    writeFileSync(h.settings.localFile, JSON.stringify(local));
    expect(() => checkSettings({ cwd: h.root, env: {} })).toThrow('affectedTests[0].command');
  } finally {
    h.dispose();
  }
}, 60_000);

test('failed-file extraction ignores passing headings and stack traces and normalizes ordering', () => {
  expect(
    failingTestFiles(
      `test/passed.test.ts:\n(pass) fine\n\x1b[31mtest/z.test.ts: Error: bun test failed\x1b[0m\nFAIL ./test/a.spec.ts\nError: Kernel tests failed for 2 file(s):\ntest/z.test.ts\ntest/a.spec.ts\n  at helper (/test/stack.test.ts:1:1)`,
    ),
  ).toEqual(['test/a.spec.ts', 'test/z.test.ts']);
});

test('stabilize runs a passing affected check once and keeps its candidate integration check', async () => {
  const h = stabilizeHarness();
  try {
    const { runs } = failureCheck(h, 'absent', 'unused');
    const settings = h.settings as typeof h.settings & { integrationChecks: { paths: string[]; command: string[] }[] };
    settings.integrationChecks = [{ paths: ['**'], command: ['sh', '-c', 'test -f feature'] }];
    const task = h.dispatch('feature');
    await h.start(task);
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(true);
    expect(lines(runs)).toHaveLength(1);
    expect(readFileSync(h.outcomes[0]!.logPath, 'utf8')).toContain('(sh -c test -f feature: passed');
  } finally {
    h.dispose();
  }
}, 60_000);

test('an unavailable baseline is retried once and permits landing with a note', async () => {
  const h = stabilizeHarness();
  try {
    h.advanceBase('test/feature.test.ts');
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    h.settings.affectedTests = [
      {
        paths: ['**'],
        command: command(`
      const fs = require('node:fs');
      fs.appendFileSync(${JSON.stringify(runs)}, 'run\\n');
      console.error(fs.existsSync('feature')
        ? 'Kernel tests failed for 1 file(s):\\ntest/feature.test.ts'
        : 'remote-check: no check host answered');
      process.exit(1);
    `),
      },
    ];
    const task = h.dispatch('feature');
    await h.start(task);
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(true);
    expect(lines(runs)).toHaveLength(3);
    expect(readFileSync(h.outcomes[0]!.logPath, 'utf8')).toContain('baseline unverified (landing allowed)');
  } finally {
    h.dispose();
  }
}, 60_000);

test('the final failed-file summary excludes an earlier lane failure that passed its rerun', () => {
  expect(
    failingTestFiles(
      'test/recovered.test.ts: Error: bun test failed\nKernel tests failed for 1 file(s):\ntest/remaining.test.ts\n  at main (check.ts:1:1)',
    ),
  ).toEqual(['test/remaining.test.ts']);
});

test('settlement recovery re-enqueues dev source after an interrupted landing request', async () => {
  const h = integrationHarness();
  try {
    h.ensureDev();
    const { runs } = failureCheck(h, 'absent', 'unused');
    const task = h.dispatch('feature');
    const worker = await h.tasks.retry(task.id, {});
    await expect(
      settle(h.tasks, worker, {
        enqueue() {
          throw new Error('Interrupted enqueue');
        },
      }),
    ).rejects.toThrow('Interrupted enqueue');
    expect(h.queue.next()).toBeUndefined();
    expect(h.store.attempt({ taskId: task.id, attempt: 1 }).affectedTests).toBeUndefined();
    await settle(h.tasks, worker, h.queue);
    expect(lines(runs)).toHaveLength(0);
    expect(h.queue.next()!.request.affectedTests).toBeUndefined();
    await h.train(undefined, false);
    expect(lines(runs)).toHaveLength(0);
    expect(h.outcomes[0]!.passed).toBe(true);
    expect(h.head()).toBe(h.head(task.branch));
  } finally {
    h.dispose();
  }
}, 60_000);

test('plain Bun reporter failures retain their file while passing files are ignored', () => {
  expect(
    failingTestFiles(
      'test/pass.test.ts:\n(pass) works\ntest/fail.test.ts:\n(fail) breaks\ntest/other.test.ts: (fail) breaks',
    ),
  ).toEqual(['test/fail.test.ts', 'test/other.test.ts']);
});

test('a fresh local baseline installs the tools its check needs', async () => {
  const h = stabilizeHarness();
  try {
    h.advanceBase('test/feature.test.ts');
    h.advanceBase(
      'package.json',
      JSON.stringify({
        name: 'fixture',
        private: true,
        scripts: { postinstall: 'mkdir -p .temp && touch .temp/installed' },
      }),
    );
    const runs = join(h.settings.stateDirectory, 'affected-runs');
    h.settings.affectedTests = [
      {
        paths: ['**'],
        command: command(`
      const fs = require('node:fs');
      const installed = fs.existsSync('.temp/installed');
      const candidate = fs.existsSync('feature');
      fs.appendFileSync(${JSON.stringify(runs)}, JSON.stringify({ candidate, installed }) + '\\n');
      if (!installed) { console.error('error: dependencies not installed'); process.exit(1); }
      if (candidate) { console.error('Kernel tests failed for 1 file(s):\\ntest/feature.test.ts'); process.exit(1); }
    `),
      },
    ];
    const task = h.dispatch('feature');
    await h.start(task);
    await h.train(undefined, false);
    expect(h.outcomes[0]!.passed).toBe(false);
    expect(h.outcomes[0]!.firstFailure!.assertion).toContain('test/feature.test.ts');
    expect(lines(runs).map((line) => JSON.parse(line))).toEqual([
      { candidate: true, installed: true },
      { candidate: false, installed: true },
    ]);
  } finally {
    h.dispose();
  }
}, 60_000);

import { expect, spyOn, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { POSTGRES_IMAGE } from '../services/auth/scripts/database.ts';
import { prepareCompilerDatabase } from './compiler-database.ts';
import {
  affectedWorkspaces,
  reclaimAdmittedFileCache,
  typecheck,
  typecheckRunOrder,
  type StartedDatabase,
} from './typecheck.ts';

function fixture(): { root: string; remove: () => void } {
  const repository = join(import.meta.dir, '..');
  mkdirSync(join(repository, '.temp'), { recursive: true });
  const root = mkdtempSync(join(repository, '.temp/typecheck-'));
  writeFileSync(join(root, 'package.json'), JSON.stringify({ packageManager: `bun@${Bun.version}` }));
  mkdirSync(join(root, 'node_modules/.bin'), { recursive: true });
  symlinkSync(process.execPath, join(root, 'node_modules/.bin/bun'));
  return { root, remove: () => rmSync(root, { recursive: true, force: true }) };
}

function writeWorkspace(
  root: string,
  directory: string,
  name: string,
  typecheckScript: string | undefined,
  files: Record<string, string> = {},
): void {
  const workspace = join(root, directory);
  mkdirSync(workspace, { recursive: true });
  const manifest: { name: string; scripts: { check?: string; typecheck?: string } } = {
    name,
    scripts: { check: 'true' },
  };
  if (typecheckScript !== undefined) manifest.scripts.typecheck = typecheckScript;
  writeFileSync(join(workspace, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  for (const [file, content] of Object.entries(files)) writeFileSync(join(workspace, file), content);
}

function collector(): { stdout: { write(chunk: string): void }; text(): string } {
  let text = '';
  return {
    stdout: {
      write(chunk: string) {
        text += chunk;
      },
    },
    text: () => text,
  };
}

function unusedDatabase(): () => Promise<StartedDatabase> {
  return async () => ({ url: 'postgres://typecheck/unused', remove() {} });
}

const passScript = 'await Bun.write("typechecked", "ok")\n';

test("every workspace's typecheck runs and the run passes when all pass", async () => {
  const { root, remove } = fixture();
  try {
    for (const [directory, name] of [
      ['apps/web', '@fixture/app'],
      ['services/kernel', '@fixture/kernel'],
      ['packages/filter', '@fixture/filter'],
    ] as const) {
      writeWorkspace(root, directory, name, 'bun pass.ts', { 'pass.ts': passScript });
    }
    writeWorkspace(root, 'tools/utility', '@fixture/tools', 'bun decoy.ts', {
      'decoy.ts': 'await Bun.write("ran", "tools")\nprocess.exit(1)\n',
    });
    writeWorkspace(root, 'packages/filter/nested', '@fixture/nested', 'bun decoy.ts', {
      'decoy.ts': 'process.exit(1)\n',
    });
    writeWorkspace(root, 'other/stray', '@fixture/stray', 'bun decoy.ts', { 'decoy.ts': 'process.exit(1)\n' });
    const output = collector();

    const code = await typecheck({ root, startDatabase: unusedDatabase(), stdout: output.stdout });

    expect(code).toBe(0);
    for (const directory of ['apps/web', 'services/kernel', 'packages/filter']) {
      expect(existsSync(join(root, directory, 'typechecked'))).toBe(true);
    }
    expect(existsSync(join(root, 'tools/utility/ran'))).toBe(false);
    const text = output.text();
    for (const name of ['@fixture/app', '@fixture/kernel', '@fixture/filter']) {
      expect(text).toMatch(new RegExp(`Workspace ${name} finished \\d+\\.\\d{2}s`));
    }
    expect(text).not.toContain('@fixture/tools');
    expect(text).not.toContain('@fixture/nested');
    expect(text).not.toContain('@fixture/stray');
  } finally {
    remove();
  }
});

test('a failing workspace fails the run and its output is printed under its name', async () => {
  const { root, remove } = fixture();
  try {
    writeWorkspace(root, 'packages/ok', '@fixture/passing', 'bun pass.ts', {
      'pass.ts': 'console.log("passing workspace output")\nawait Bun.write("typechecked", "ok")\n',
    });
    writeWorkspace(root, 'services/bad', '@fixture/failing', 'bun fail.ts', {
      'fail.ts':
        'console.log("type error in widget.ts(1,1): error TS2322: bad")\nconsole.log("  Type X is not assignable")\nprocess.exit(1)\n',
    });
    const output = collector();

    const code = await typecheck({ root, startDatabase: unusedDatabase(), stdout: output.stdout });

    const text = output.text();
    const passing = text.indexOf('Workspace @fixture/passing ');
    const failing = text.indexOf('Workspace @fixture/failing ');
    const diagnostic = text.indexOf('type error in widget.ts(1,1): error TS2322: bad');
    expect(code).toBe(1);
    expect(existsSync(join(root, 'packages/ok/typechecked'))).toBe(true);
    expect(passing).toBeGreaterThanOrEqual(0);
    expect(failing).toBeGreaterThan(passing);
    expect(diagnostic).toBeGreaterThan(failing);
    expect(text.indexOf('  Type X is not assignable')).toBeGreaterThan(diagnostic);
    expect(text).not.toContain('passing workspace output');
    expect(text).toMatch(/Workspace @fixture\/failing type-errors after \d+\.\d{2}s/);
  } finally {
    remove();
  }
});

test('a workspace without a typecheck script falls back to Bun check on its tsconfig', async () => {
  const { root, remove } = fixture();
  try {
    writeWorkspace(root, 'packages/plain', '@fixture/plain', undefined, {
      'tsconfig.json': '{ "files": ["input.ts"] }\n',
      'input.ts': 'export const value: number = 1;',
    });
    writeWorkspace(root, 'apps/scripted', '@fixture/scripted', 'bun pass.ts', { 'pass.ts': passScript });
    const output = collector();

    const code = await typecheck({ root, startDatabase: unusedDatabase(), stdout: output.stdout });

    expect(code).toBe(0);
    expect(existsSync(join(root, 'apps/scripted/typechecked'))).toBe(true);
    expect(output.text()).toMatch(/Workspace @fixture\/plain finished \d+\.\d{2}s/);
    expect(output.text()).toContain('bun check --no-script --all --no-pretty -p tsconfig.json');
  } finally {
    remove();
  }
});

test('workspaces that need a database receive DATABASE_URL and the database is removed afterwards', async () => {
  const { root, remove } = fixture();
  try {
    const url = 'postgres://typecheck/needed';
    const gone = join(root, 'db-gone');
    let starts = 0;
    let removals = 0;
    const recordDatabase = `import { existsSync } from 'node:fs';
if (existsSync(${JSON.stringify(gone)})) {
  console.error('removed too early');
  process.exit(1);
}
const url = process.env.DATABASE_URL ?? '';
if (!url) process.exit(1);
await Bun.write('database-url', url);
console.error('unrelated generation log');
console.error('  91 files loaded in 15.4ms, 1 checked in 0.7ms, 1 queries, 3 KB of stack at the most');
console.error('  slowest files:');
console.error('    0.1ms  example.ts');
`;
    // Kernel and Auth type .sql imports through content mappers, which read the compiler database.
    const mapped = '{ "contentMappers": [{ "package": "reylo", "extensions": [".sql"] }] }\n';
    writeWorkspace(root, 'services/kernel', '@fixture/kernel', 'bun record.ts', {
      'record.ts': recordDatabase,
      'tsconfig.json': mapped,
    });
    writeWorkspace(root, 'services/auth', '@fixture/auth', 'bun record.ts', {
      'record.ts': recordDatabase,
      'tsconfig.json': mapped,
    });
    writeWorkspace(root, 'packages/client', '@fixture/client', 'bun record.ts', { 'record.ts': recordDatabase });
    const output = collector();

    const code = await typecheck({
      root,
      env: { PATH: process.env.PATH ?? '' },
      recognize: () => ({
        outcome: 'admitted',
        runId: 'fixture',
        scope: 'fixture.scope',
        supervisor: { pid: 1, started: '1', group: 1 },
      }),
      place: async () => {
        throw new Error('nested host admission');
      },
      stdout: output.stdout,
      startDatabase: async () => {
        starts += 1;
        return {
          url,
          remove() {
            removals += 1;
            writeFileSync(gone, 'gone');
          },
        };
      },
    });

    expect(code).toBe(0);
    expect(starts).toBe(1);
    expect(removals).toBe(1);
    expect(existsSync(gone)).toBe(true);
    expect(readFileSync(join(root, 'services/kernel/database-url'), 'utf8')).toBe(url);
    expect(readFileSync(join(root, 'services/auth/database-url'), 'utf8')).toBe(url);
    expect(readFileSync(join(root, 'packages/client/database-url'), 'utf8')).toBe(url);
    expect(output.text()).toContain('91 files loaded in 15.4ms');
    expect(output.text()).toContain('0.1ms  example.ts');
    expect(output.text()).not.toContain('unrelated generation log');
    expect(output.text()).toContain('@fixture/kernel');
    expect(output.text()).toContain('@fixture/auth');
  } finally {
    remove();
  }
});

test('a lost owned database keeps the first compiler result and stops later mapper consumers', async () => {
  const { root, remove } = fixture();
  try {
    const mapped = '{ "contentMappers": [{ "package": "reylo", "extensions": [".sql"] }] }\n';
    writeWorkspace(root, 'services/kernel', '@fixture/kernel', 'bun fail.ts', {
      'tsconfig.json': mapped,
      'fail.ts':
        "console.error('src/active.sql(1,1): error reylo5: CONNECTION_CLOSED at 127.0.0.1:39201/rezics'); process.exit(1);\n",
    });
    writeWorkspace(root, 'services/auth', '@fixture/auth', 'bun later.ts', {
      'tsconfig.json': mapped,
      'later.ts': 'await Bun.write("ran-after-database-loss", "unexpected")\n',
    });
    const output = collector();
    let readinessChecks = 0;
    let removals = 0;

    const code = await typecheck({
      root,
      env: { PATH: process.env.PATH ?? '' },
      recognize: () => ({
        outcome: 'admitted',
        runId: 'fixture',
        scope: 'fixture.scope',
        supervisor: { pid: 1, started: '1', group: 1 },
      }),
      place: async () => {
        throw new Error('nested host admission');
      },
      stdout: output.stdout,
      startDatabase: async () => ({
        url: 'postgres://typecheck/owned',
        container: 'compiler-container-exact',
        assertReady() {
          readinessChecks += 1;
          if (readinessChecks === 2) throw new Error('first failure=ECONNREFUSED');
        },
        remove() {
          removals += 1;
        },
      }),
    });

    expect(code).toBe(1);
    expect(readinessChecks).toBe(2);
    expect(removals).toBe(1);
    expect(existsSync(join(root, 'services/auth/ran-after-database-loss'))).toBe(false);
    expect(output.text()).toContain('CONNECTION_CLOSED at 127.0.0.1:39201/rezics');
    expect(output.text()).toContain('compiler-container-exact');
  } finally {
    remove();
  }
});

test('the prepared compiler database holds a kernel table and the Auth relations for credential-effects-stage, rate-limit, session-limits and verification-maintenance', async () => {
  const database = await prepareCompilerDatabase();
  try {
    const relations = relationNames(database.url);
    expect(relations['core.partition']).toBe('core.partition');
    expect(relations.auth_effect_receipt).toBe('auth_effect_receipt');
    expect(relations.auth_attempt_counter).toBe('auth_attempt_counter');
    expect(relations.session).toBe('session');
    expect(relations.verification).toBe('verification');
  } finally {
    await database.remove();
  }
}, 180_000);

function relationNames(url: string): Record<string, string | null> {
  const result = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--network',
      'host',
      POSTGRES_IMAGE,
      'psql',
      url,
      '-v',
      'ON_ERROR_STOP=1',
      '-At',
      '-c',
      `SELECT json_build_object(
        'core.partition', to_regclass('core.partition'),
        'auth_effect_receipt', to_regclass('public.auth_effect_receipt'),
        'auth_attempt_counter', to_regclass('public.auth_attempt_counter'),
        'session', to_regclass('public.session'),
        'verification', to_regclass('public.verification')
      )`,
    ],
    { encoding: 'utf8' },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout) as Record<string, string | null>;
}

test('a workspace without a check script fails the run, because the root gate refuses it', async () => {
  const { root, remove } = fixture();
  try {
    writeWorkspace(root, 'apps/scripted', '@fixture/scripted', 'bun pass.ts', { 'pass.ts': passScript });
    writeWorkspace(root, 'packages/unchecked', '@fixture/unchecked', 'bun pass.ts', { 'pass.ts': passScript });
    writeFileSync(
      join(root, 'packages/unchecked/package.json'),
      JSON.stringify({ name: '@fixture/unchecked', scripts: { typecheck: 'bun pass.ts' } }),
    );
    const output = collector();

    const code = await typecheck({ root, startDatabase: unusedDatabase(), stdout: output.stdout });

    expect(code).toBe(1);
    expect(output.text()).toContain('Workspace @fixture/unchecked');
    expect(output.text()).toContain('error: package.json has no check script');
    expect(existsSync(join(root, 'apps/scripted/typechecked'))).toBe(true);
  } finally {
    remove();
  }
});

test('a change checks the workspaces containing it and their dependents; a root file checks all', () => {
  const root = '/repo';
  const workspaces = [
    { name: '@x/client', directory: '/repo/packages/client', dependencies: [] },
    { name: '@x/ui', directory: '/repo/packages/ui', dependencies: [] },
    { name: '@x/web', directory: '/repo/apps/web', dependencies: ['@x/client', '@x/ui'] },
    { name: '@x/kernel', directory: '/repo/services/kernel', dependencies: [] },
  ];
  const names = (changed: string[] | undefined) => affectedWorkspaces(root, workspaces, changed).map((w) => w.name);
  expect(names(['apps/web/src/a.ts'])).toEqual(['@x/web']);
  expect(names(['packages/ui/src/b.tsx', 'docs/x.md'])).toEqual(['@x/ui', '@x/web']);
  expect(names(['services/kernel/src/c.ts'])).toEqual(['@x/kernel']);
  expect(names(['apps/web/README.md'])).toEqual([]);
  expect(names(['bun.lock'])).toHaveLength(4);
  expect(names(undefined)).toHaveLength(4);
});

test('ordinary compiler cleanup keeps native status; no-diagnostic compiler failures stay infrastructure', async () => {
  const databaseFixture = fixture();
  const error = spyOn(console, 'error').mockImplementation(() => {});
  try {
    writeWorkspace(databaseFixture.root, 'services/kernel', '@fixture/kernel', 'bun pass.ts', {
      'tsconfig.json': '{ "contentMappers": [] }\n',
      'pass.ts': passScript,
    });
    const local = {
      TYPECHECK_LOCAL: '1',
      TYPECHECK_DEV_COMMIT: 'a'.repeat(40),
      TYPECHECK_CANDIDATE_COMMIT: 'b'.repeat(40),
    };
    const cleanupCode = await typecheck({
      root: databaseFixture.root,
      changedFiles: ['services/kernel/src/file.ts'],
      env: local,
      stdout: collector().stdout,
      startDatabase: async () => ({
        url: 'postgres://fixture/shared',
        remove() {
          throw new Error('volume remains');
        },
      }),
    });
    expect(cleanupCode).toBe(0);
    const diagnostic = error.mock.calls.flat().join('\n');
    expect(diagnostic).toContain('phase=database-cleanup');
    expect(diagnostic).toContain('compiler status 0');
    expect(diagnostic).toContain('volume remains');
    expect(readFileSync(new URL('./typecheck.ts', import.meta.url), 'utf8')).toContain('void remove(false)');
  } finally {
    error.mockRestore();
    databaseFixture.remove();
  }

  const commandFixture = fixture();
  try {
    writeWorkspace(commandFixture.root, 'packages/failing', '@fixture/failing', 'bun fail.ts', {
      'fail.ts': 'process.exit(2)\n',
    });
    const output = collector();
    const code = await typecheck({
      root: commandFixture.root,
      changedFiles: ['packages/failing/fail.ts'],
      stdout: output.stdout,
    });
    expect(code).toBe(75);
    expect(output.text()).toContain('infrastructure after');
    expect(output.text()).not.toContain('type-errors after');
  } finally {
    commandFixture.remove();
  }
});

test('mapper-enabled workspaces typecheck one at a time inside an admitted slice', async () => {
  expect(
    typecheckRunOrder([
      { needsDatabase: false, name: 'filter' },
      { needsDatabase: true, name: 'kernel' },
      { needsDatabase: true, name: 'web' },
    ]),
  ).toEqual({
    parallel: [{ needsDatabase: false, name: 'filter' }],
    serial: [
      { needsDatabase: true, name: 'kernel' },
      { needsDatabase: true, name: 'web' },
    ],
  });
  const { root, remove } = fixture();
  try {
    const lock = join(root, 'mapper.lock');
    const overlap = join(root, 'overlap');
    const mapperScript = `import { existsSync, writeFileSync, unlinkSync } from 'node:fs';
if (existsSync(${JSON.stringify(lock)})) writeFileSync(${JSON.stringify(overlap)}, 'yes');
writeFileSync(${JSON.stringify(lock)}, 'held');
await Bun.sleep(80);
unlinkSync(${JSON.stringify(lock)});
await Bun.write('typechecked', 'ok');
`;
    writeWorkspace(root, 'services/kernel', '@fixture/kernel', 'bun pass.ts', {
      'tsconfig.json': '{ "contentMappers": [] }\n',
      'pass.ts': mapperScript,
    });
    writeWorkspace(root, 'apps/web', '@fixture/web', 'bun pass.ts', {
      'tsconfig.json': '{ "contentMappers": [] }\n',
      'pass.ts': mapperScript,
    });
    writeWorkspace(root, 'packages/filter', '@fixture/filter', 'bun pass.ts', { 'pass.ts': passScript });
    expect(
      await typecheck({
        root,
        recognize: () => ({
          outcome: 'admitted',
          runId: 'fixture',
          scope: 'fixture.scope',
          supervisor: { pid: 1, started: '1', group: 1 },
        }),
        place: async () => {
          throw new Error('nested host admission');
        },
        startDatabase: unusedDatabase(),
        stdout: collector().stdout,
      }),
    ).toBe(0);
    expect(existsSync(overlap)).toBe(false);
  } finally {
    remove();
  }
});

test('an admitted run reclaims inactive file pages before mapper compilers and ignores a missing reclaim file', () => {
  const { root, remove } = fixture();
  try {
    const cgroup = join(root, 'cgroup');
    mkdirSync(cgroup);
    writeFileSync(join(cgroup, 'memory.stat'), 'anon 100\nfile 200\ninactive_file 1048576\n');
    writeFileSync(join(cgroup, 'memory.reclaim'), '');
    expect(reclaimAdmittedFileCache({ cgroup })).toBe(1048576);
    expect(readFileSync(join(cgroup, 'memory.reclaim'), 'utf8')).toBe('1048576\n');
    expect(reclaimAdmittedFileCache({ cgroup: join(root, 'missing') })).toBe(0);
    writeFileSync(join(cgroup, 'memory.stat'), 'file 200\n');
    expect(reclaimAdmittedFileCache({ cgroup })).toBe(0);
  } finally {
    remove();
  }
});

test('an admitted explicit root DATABASE_URL reaches the selected compiler without provisioning a replacement', () => {
  const repository = join(import.meta.dir, '..');
  mkdirSync(join(repository, '.temp'), { recursive: true });
  const directory = mkdtempSync(join(repository, '.temp/compiler-explicit-url-'));
  try {
    const fixture = join(directory, 'run.ts');
    writeFileSync(
      fixture,
      `
import assert from 'node:assert/strict';
import { typecheck } from ${JSON.stringify(join(repository, 'scripts/typecheck.ts'))};
let consumers = 0;
Bun.spawn = (command, options) => {
  assert.equal(options.env.DATABASE_URL, process.env.DATABASE_URL);
  consumers++;
  return { exited: Promise.resolve(0), stdout: new Blob([]).stream(), stderr: new Blob([]).stream() };
};
assert.equal(await typecheck({
  root: ${JSON.stringify(repository)},
  recognize: () => ({ outcome: 'admitted', runId: 'fixture', scope: 'fixture.scope', supervisor: { pid: 1, started: '1', group: 1 } }),
  place: async () => { throw new Error('nested host admission'); },
  changedFiles: ['services/kernel/scripts/typecheck.ts'],
  stdout: { write() {} },
  startDatabase: async () => { throw new Error('must not replace a developer database'); },
}), 0);
assert.ok(consumers > 0);
`,
    );
    const result = spawnSync(process.execPath, [fixture], {
      cwd: repository,
      encoding: 'utf8',
      timeout: 10_000,
      env: { ...process.env, DATABASE_URL: 'postgres://developer.test/explicit' },
    });
    expect(result.status).toBe(0);
    expect(result.stderr).toBe('');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

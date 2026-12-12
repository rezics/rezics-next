import { expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  COMPILER_DATABASE,
  DEFAULT_RUN_TIMEOUT,
  KERNEL_TEMPLATE_DATABASE,
  POSTGRES_IMAGE,
  TEMPLATE_DATABASE,
} from '../scripts/database.ts';

const repository = resolve(import.meta.dir, '../../..');
const database = resolve(import.meta.dir, '../scripts/database.ts');

type Event = { args?: string[]; kind: string; timeout?: number; script?: string };

function fixture() {
  mkdirSync(join(repository, '.temp'), { recursive: true });
  const root = mkdtempSync(join(repository, '.temp/auth-placement-'));
  const log = join(root, 'events.jsonl');
  const state = join(root, 'created');
  const preload = join(root, 'preload.ts');
  const hosts = join(root, 'hosts.json');
  writeFileSync(log, '');
  writeFileSync(
    hosts,
    JSON.stringify({
      hosts: [
        {
          name: 'fake',
          address: 'test@fake.test',
          identity: '/unused',
          memoryMaxGiB: 16,
          cpuQuotaPercent: 800,
          slots: 2,
          performance: true,
        },
      ],
    }),
  );
  writeFileSync(
    preload,
    `
import { mock } from 'bun:test';
import * as childProcess from 'node:child_process';
import { appendFileSync } from 'node:fs';
const original = childProcess.spawnSync;
mock.module('node:child_process', () => ({ ...childProcess, spawnSync(program, args, options) {
  if (program === 'docker') appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind: 'wait', args, timeout: options?.timeout }) + '\\n');
  // Exercise a real spawnSync timeout against a hanging fake executable without a two-minute test.
  return original(program, args, program === 'docker' && args[0] === 'run' && process.env.FAKE_HANG === '1' ? { ...options, timeout: 200 } : options);
}}));
// Placement tests must also run on real check hosts. Virtualize only the host-root identity;
// keep stack-run's probing, placement, lease and remote command implementation intact.
const remote = await import(${JSON.stringify(join(repository, 'scripts/remote-check.ts'))});
mock.module(${JSON.stringify(join(repository, 'scripts/remote-check.ts'))}, () => ({ ...remote, ROOT: ${JSON.stringify(join(root, 'host'))} }));
`,
  );
  const scripts = {
    docker: `
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind: 'docker', args }) + '\\n');
if (args[0] === 'run') {
  const label = args.find(arg => arg.startsWith('rezics.auth.check.nonce='));
  writeFileSync(${JSON.stringify(state)}, label ?? 'missing nonce');
  if (process.env.FAKE_HANG === '1') setInterval(() => {}, 1000);
  else if (process.env.FAKE_WAIT_READY === '1') console.log('waiting-container');
  else if (process.env.FAKE_READY === '1') console.log('ready-container');
  else { console.error('created but never started'); process.exit(73); }
} else if (args[0] === 'inspect') {
  if (process.env.FAKE_WAIT_READY === '1') setInterval(() => {}, 1000);
  else if (process.env.FAKE_READY === '1') console.log('running ' + args.at(-1) + ' ' + process.pid + ' ready');
  else process.exit(74);
} else if (args[0] === 'exec' && args.includes('pg_isready')) {
  if (process.env.FAKE_READY === '1') process.exit(0);
  else process.exit(74);
} else if (args[0] === 'ps' && args.includes('-aq')) {
  const filter = args.at(-1);
  if (process.env.FAKE_PID_RESOURCES === '1' && filter.startsWith('label=rezics.auth.check.pid=')) console.log('owned-container');
  else if (existsSync(${JSON.stringify(state)}) && filter.startsWith('label=rezics.auth.check.pid=')) console.log('created-container');
  else if (existsSync(${JSON.stringify(state)}) && filter === 'label=' + readFileSync(${JSON.stringify(state)}, 'utf8')) console.log('created-container');
} else if (args[0] === 'rm') {
  // Delayed removal proves the caller waits, rather than detaching docker rm.
  Bun.sleepSync(100);
  rmSync(${JSON.stringify(state)}, { force: true });
  appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind: 'removed' }) + '\\n');
} else if (args[0] === 'volume' && args[1] === 'ls' && process.env.FAKE_PID_RESOURCES === '1') { console.log('owned-volume');
} else if (!['ps', 'exec', 'volume', 'inspect', 'port'].includes(args[0])) process.exit(74);
`,
    ssh: `
import { appendFileSync } from 'node:fs';
const script = process.argv.at(-1);
const log = kind => appendFileSync(${JSON.stringify(log)}, JSON.stringify({ kind, script }) + '\\n');
if (script.includes('MemAvailable')) {
  log('probe');
  if (process.env.FAKE_DOWN === '1') process.exit(255);
  console.log('MEMORY_CURRENT -\\nMEMORY_MAX -\\nMEMORY_HEADROOM 17179869184\\nMEMORY_RESERVED 0\\nAVAILABLE 17179869184\\nTMP_BYTES 17179869184\\nTMP_INODES 1000000\\nPROCESSORS 16\\nSLICE_PROCESSORS 8\\nLOAD 0\\nORDINARY_SLOTS_USED 0\\nEXPRESS_SLOT_USED 0\\nGATE_WAITING 0\\nMULTI_SLOT_WAITING_SLOTS 0\\nMULTI_SLOT_WAITING_ID -\\nLANDING_WAITING_SLOTS 0\\nLANDING_WAITING_ID -');
} else if (script.includes('REMOTE_CHECK_RESERVATION') || script.includes('REMOTE_CHECK_SLOT_')) {
  log('lease');
  console.log(script.includes('REMOTE_CHECK_RESERVATION') ? 'RESERVATION' : 'SLOTS 1');
  process.stdin.resume();
} else if (script.includes('REMOTE_CHECK_BASE_STATE')) {
  console.log('BASE -\\nAGE -\\nZSTD 0');
} else if (script.includes('systemd-run')) { log('remote'); }
else { log('remote-cleanup'); }
`,
    // Host copies intentionally omit .git; this fixture sends one known file through fake rsync.
    git: `if (process.argv[2] !== 'ls-files') process.exit(74); process.stdout.write('services/auth/scripts/check.ts\\0');`,
    rsync: `await Bun.stdin.text();`,
  };
  for (const [name, script] of Object.entries(scripts)) {
    const file = join(root, name);
    writeFileSync(file, `#!${process.execPath}\n${script}`);
    chmodSync(file, 0o755);
  }
  const env = {
    ...process.env,
    PATH: `${root}:${process.env.PATH ?? ''}`,
    KERNEL_CHECK_REMOTE: hosts,
    REZICS_STACK_LEASE: 'off',
    REZICS_STACK_REMOTE: '',
    REZICS_STACK_SLOT: undefined,
    AUTH_CHECK_CONTAINER: undefined,
    AUTH_CHECK_LANE_OWNER: undefined,
    AUTH_CHECK_LANE_COPIES: undefined,
    AUTH_TEST_DATABASE_URL: undefined,
    DATABASE_URL: undefined,
    REMOTE_CHECK_POLL_MS: '10',
  };
  return {
    root,
    state,
    env,
    events: (): Event[] =>
      readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
    run: (source: string, overrides: NodeJS.ProcessEnv = {}) =>
      Bun.spawnSync([process.execPath, '--preload', preload, '-e', source], {
        cwd: repository,
        env: { ...env, ...overrides },
        timeout: 15_000,
      }),
    close: () => rmSync(root, { recursive: true, force: true }),
  };
}

for (const entry of ['testDatabase()', 'ownDatabase()', "run('docker', ['run', '-d', POSTGRES_IMAGE])"]) {
  test(`direct ${entry} refuses before touching Docker and names the placed command`, () => {
    const f = fixture();
    try {
      for (const worker of ['worker', '']) {
        const result = f.run(
          `import { testDatabase, ownDatabase, run, POSTGRES_IMAGE } from ${JSON.stringify(database)}; ${entry};`,
          { GOAL_TASK_ID: worker },
        );
        expect(result.exitCode).toBe(1);
        expect(result.stderr.toString()).toContain('bun run --cwd services/auth check <file>');
        expect(f.events()).toEqual([]);
      }
    } finally {
      f.close();
    }
  });
}

test('direct bun test refuses the real-Docker regression before its child check can start', () => {
  const f = fixture();
  try {
    const result = f.run(
      `
const child = Bun.spawnSync([process.execPath, 'test', ${JSON.stringify(resolve(import.meta.dir, 'database.test.ts'))}], { env: process.env, timeout: 10_000 });
process.stderr.write(child.stderr);
process.exitCode = child.exitCode;`,
      { GOAL_TASK_ID: 'worker' },
    );
    expect(result.exitCode).toBe(1);
    expect(result.stderr.toString()).toContain('bun run --cwd services/auth check <file>');
    expect(f.events()).toEqual([]);
  } finally {
    f.close();
  }
});

for (const hang of [false, true]) {
  test(`a docker run ${hang ? 'timeout' : 'failure'} reaps created containers by nonce before rethrowing`, () => {
    const f = fixture();
    try {
      const result = f.run(
        `
import { ownDatabase } from ${JSON.stringify(database)};
import { existsSync, appendFileSync } from 'node:fs';
try { ownDatabase(); } catch (error) {
  appendFileSync(${JSON.stringify(join(f.root, 'events.jsonl'))}, JSON.stringify({ kind: 'caught' }) + '\\n');
  if (existsSync(${JSON.stringify(f.state)})) throw new Error('container survived rethrow');
  console.error(error);
  process.exitCode = 79;
}`,
        {
          AUTH_CHECK_CONTAINER: 'lane',
          AUTH_CHECK_LANE_OWNER: String(process.pid),
          DATABASE_URL: 'postgres://fake/lane',
          FAKE_HANG: hang ? '1' : '0',
        },
      );
      expect(result.exitCode).toBe(79);
      expect(result.stderr.toString()).toContain(hang ? 'ETIMEDOUT' : 'created but never started');
      if (hang) {
        expect(result.stderr.toString()).toContain('"run"');
        expect(result.stderr.toString()).toContain('rezics.auth.check.pid=');
        expect(result.stderr.toString()).toContain('rezics.auth.check.nonce=');
        expect(result.stderr.toString()).toContain(POSTGRES_IMAGE);
      }
      expect(existsSync(f.state)).toBe(false);
      const events = f.events();
      if (!hang) {
        expect(events.find((event) => event.kind === 'wait' && event.args?.[0] === 'run')?.timeout).toBe(
          DEFAULT_RUN_TIMEOUT,
        );
      }
      const run = events.find((event) => event.kind === 'docker' && event.args?.[0] === 'run')!.args!;
      expect(run.slice(1, 4)).toEqual(['--stop-timeout', '2', '--rm']);
      const nonce = run.find((arg) => arg.startsWith('rezics.auth.check.nonce='))!;
      expect(events.filter((event) => event.kind === 'docker').map((event) => event.args)).toContainEqual([
        'ps',
        '-aq',
        '--filter',
        `label=${nonce}`,
      ]);
      expect(events.findIndex((event) => event.kind === 'removed')).toBeLessThan(
        events.findIndex((event) => event.kind === 'caught'),
      );
      expect(
        events
          .filter(
            (event) =>
              event.kind === 'wait' &&
              (event.args?.includes('-aq') || ['rm', 'volume'].includes(event.args?.[0] ?? '')),
          )
          .every((event) => event.timeout! > 0 && event.timeout! <= 5_000),
      ).toBe(true);
    } finally {
      f.close();
    }
  });
}

test('a check lane reuses its server and makes further copies without docker run', () => {
  const f = fixture();
  try {
    const result = f.run(
      `
import { testDatabase } from ${JSON.stringify(database)};
const first = testDatabase(); const second = testDatabase();
if (first.container !== 'lane' || first.url !== 'postgres://fake/lane' || second.container !== 'lane' || !second.url.includes('lane_copy_1')) throw new Error('lane was not reused');
first.close(); second.close();`,
      {
        AUTH_CHECK_CONTAINER: 'lane',
        AUTH_CHECK_LANE_OWNER: String(process.pid),
        DATABASE_URL: 'postgres://fake/lane',
      },
    );
    expect(result.exitCode).toBe(0);
    expect(
      f
        .events()
        .filter((event) => event.kind === 'docker')
        .map((event) => event.args?.[0]),
    ).not.toContain('run');
    expect(
      f.events().some((event) => event.args?.includes('CREATE DATABASE lane_copy_1 TEMPLATE rezics_auth_test')),
    ).toBe(true);
  } finally {
    f.close();
  }
});

test('compiler checks migrate Auth on a private copy of the prepared Kernel template', async () => {
  const f = fixture();
  try {
    const result = f.run(
      `
import { COMPILER_DATABASE, withCompilerSchema } from ${JSON.stringify(database)};
let migrated;
const url = await withCompilerSchema(
  { url: ${JSON.stringify(`postgres://fake/${TEMPLATE_DATABASE}?sslmode=disable`)}, container: 'lane', close() {} },
  async (compiler) => compiler,
  (copy) => { migrated = copy; },
);
if (url !== migrated || !url.includes('/' + COMPILER_DATABASE + '?')) throw new Error(url);
`,
      {
        AUTH_CHECK_CONTAINER: 'lane',
        AUTH_CHECK_LANE_OWNER: String(process.pid),
        DATABASE_URL: 'postgres://fake/lane',
      },
    );
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe('');
    const docker = f
      .events()
      .filter((event) => event.kind === 'docker')
      .map((event) => event.args ?? []);
    expect(docker.map((args) => args[0])).not.toContain('run');
    const sql = docker.flatMap((args) => args.filter((arg) => arg.includes(COMPILER_DATABASE)));
    expect(sql[0]).toContain(`DROP DATABASE IF EXISTS ${COMPILER_DATABASE} WITH (FORCE)`);
    expect(sql[1]).toBe(`CREATE DATABASE ${COMPILER_DATABASE} TEMPLATE ${KERNEL_TEMPLATE_DATABASE}`);
    expect(sql.at(-1)).toContain(`DROP DATABASE IF EXISTS ${COMPILER_DATABASE} WITH (FORCE)`);
  } finally {
    f.close();
  }
});

test('AUTH_TEST_DATABASE_URL reuses the labelled fixture when ppid is not the lane owner', () => {
  const f = fixture();
  try {
    const result = f.run(
      `
import { testDatabase } from ${JSON.stringify(database)};
const first = testDatabase();
if (first.container !== 'lane' || first.url !== 'postgres://fake/admitted') throw new Error('admitted URL was not reused');
first.close();`,
      {
        AUTH_CHECK_CONTAINER: 'lane',
        AUTH_CHECK_LANE_OWNER: '1',
        AUTH_TEST_DATABASE_URL: 'postgres://fake/admitted',
        DATABASE_URL: 'postgres://fake/other',
      },
    );
    expect(result.exitCode).toBe(0);
    expect(result.stderr.toString()).toBe('');
    expect(f.events().some((event) => event.kind === 'docker')).toBe(false);
  } finally {
    f.close();
  }
});

test('fixture creation waits for pg_isready on the owned identity before port discovery', () => {
  const f = fixture();
  try {
    const result = f.run(
      `
import { ownDatabase } from ${JSON.stringify(database)};
try { ownDatabase(); } catch (error) {
  console.error(error);
  process.exitCode = 79;
}`,
      {
        AUTH_CHECK_CONTAINER: 'lane',
        AUTH_CHECK_LANE_OWNER: String(process.pid),
        DATABASE_URL: 'postgres://fake/lane',
        FAKE_READY: '1',
      },
    );
    expect(result.exitCode).toBe(79);
    expect(result.stderr.toString()).toContain('Cannot determine Auth test database port');
    const docker = f
      .events()
      .filter((event) => event.kind === 'docker')
      .map((event) => event.args!);
    expect(docker.find((args) => args[0] === 'run')).toContain('--rm');
    const inspect = docker.findIndex((args) => args[0] === 'inspect');
    const ready = docker.findIndex((args) => args.includes('pg_isready'));
    const port = docker.findIndex((args) => args[0] === 'port');
    expect(inspect).toBeGreaterThanOrEqual(0);
    expect(ready).toBeGreaterThan(inspect);
    expect(port).toBeGreaterThan(ready);
    expect(docker[inspect]).toEqual([
      'inspect',
      '-f',
      expect.stringContaining('rezics.auth.check.pid'),
      'ready-container',
    ]);
    expect(docker.some((args) => args[0] === 'rm')).toBe(true);
  } finally {
    f.close();
  }
});

test('process exit removes only pid-labelled containers and volumes', () => {
  const f = fixture();
  try {
    const result = f.run(
      `
import { ownDatabase } from ${JSON.stringify(database)};
try { ownDatabase(); } catch { process.exitCode = 79; }`,
      {
        AUTH_CHECK_CONTAINER: 'lane',
        AUTH_CHECK_LANE_OWNER: String(process.pid),
        DATABASE_URL: 'postgres://fake/lane',
        FAKE_PID_RESOURCES: '1',
      },
    );
    expect(result.exitCode).toBe(79);
    const commands = f
      .events()
      .filter((event) => event.kind === 'docker')
      .map((event) => event.args!);
    expect(commands).toContainEqual([
      'ps',
      '-aq',
      '--filter',
      expect.stringMatching(/^label=rezics.auth.check.pid=\d+$/),
    ]);
    expect(commands).toContainEqual(['rm', '-f', '-v', 'owned-container']);
    expect(commands).toContainEqual([
      'volume',
      'ls',
      '-q',
      '--filter',
      expect.stringMatching(/^label=rezics.auth.check.pid=\d+$/),
    ]);
    expect(commands).toContainEqual(['volume', 'rm', '-f', 'owned-volume']);
    expect(
      commands
        .filter((args) => args[0] === 'rm')
        .every((args) => args.includes('created-container') || args.includes('owned-container')),
    ).toBe(true);
  } finally {
    f.close();
  }
});

for (const [signal, code] of [
  ['SIGTERM', 143],
  ['SIGINT', 130],
] as const) {
  test(`${signal} removes the owned throwaway fixture`, async () => {
    const f = fixture();
    try {
      const child = Bun.spawn(
        [
          process.execPath,
          '--preload',
          join(f.root, 'preload.ts'),
          '-e',
          `import { run, POSTGRES_IMAGE } from ${JSON.stringify(database)}; run('docker', ['run', '-d', POSTGRES_IMAGE]); await Bun.sleep(1 << 30);`,
        ],
        {
          cwd: repository,
          env: {
            ...f.env,
            AUTH_CHECK_CONTAINER: 'lane',
            AUTH_CHECK_LANE_OWNER: String(process.pid),
            DATABASE_URL: 'postgres://fake/lane',
            FAKE_WAIT_READY: '1',
          },
          stderr: 'pipe',
          stdout: 'pipe',
        },
      );
      const started = Date.now() + 8_000;
      while (
        Date.now() < started &&
        !f.events().some((event) => event.args?.[0] === 'run' && event.args.includes('-d'))
      )
        await Bun.sleep(20);
      expect(f.events().some((event) => event.args?.[0] === 'run')).toBe(true);
      await Bun.sleep(100);
      child.kill(signal);
      expect(await child.exited).toBe(code);
      const deadline = Date.now() + 2_000;
      while (Date.now() < deadline && !f.events().some((event) => event.args?.[0] === 'rm' || event.kind === 'removed'))
        await Bun.sleep(20);
      expect(f.events().find((event) => event.kind === 'docker' && event.args?.[0] === 'run')?.args).toContain('--rm');
      expect(f.events().some((event) => event.args?.[0] === 'rm' || event.kind === 'removed')).toBe(true);
    } finally {
      f.close();
    }
  }, 15_000);
}

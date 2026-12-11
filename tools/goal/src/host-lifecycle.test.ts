import { expect, test } from 'bun:test';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { dirname, join, relative } from 'node:path';
import type { Attempt } from './types.ts';
import { createInterface } from 'node:readline';
import { registerResidentSupermanager } from './managers.ts';
import { openDb } from './db.ts';
import { ensureFlow } from './flow.ts';
import { SqliteManagerInbox } from './inbox.ts';
import { processIdentity, sameProcess, type ProcessIdentity } from './process.ts';
import { brief, harness, prepareKernelCompilerFixture, temporaryDirectory } from './test-support.ts';
import { createManagerTerminalOwnerLookup, stoppedTaskSweepRetainsOrdinaryProof } from './manager-host.ts';
import { authorizeProof } from './verification.ts';
import { git } from './tasks.ts';
import { hostRequest } from './integration-cli.ts';
import { createTerminalProcessSweep } from './attempt-resources.ts';
import { physicalHistoryPath } from '../../../scripts/check-custody.ts';
import {
  grantWorkerTypingRecovery,
  workerCheckBudgetDirectory,
  workerCheckHostContentTree,
} from './worker-check-budget.ts';

const runtime = join(import.meta.dir, 'fixtures/cli-runtime.ts');
const short = (path: string) => relative(process.cwd(), path);
function fixture(extra: NodeJS.ProcessEnv = {}) {
  const temporary = temporaryDirectory();
  mkdirSync(temporary.path, { recursive: true });
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    FAKE_GOAL_STATE: short(temporary.path),
    FAKE_GOAL_MAIN: temporary.path,
    ...extra,
  };
  const command = async (...args: string[]) => {
    const child = Bun.spawn([process.execPath, runtime, ...args], { env, stdout: 'pipe', stderr: 'pipe' });
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ]);
    return { code, stdout, stderr };
  };
  return { ...temporary, env, command };
}

type Hosted = { child: ChildProcess; exited: Promise<void>; ready: Promise<void>; pid: number; diagnostics?(): string };
function startHost(env: NodeJS.ProcessEnv): Hosted {
  const child = spawn(process.execPath, [runtime, '_manager-host'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let diagnostics = '';
  child.stderr?.on('data', (chunk) => {
    diagnostics = `${diagnostics}${String(chunk)}`.slice(-4096);
  });
  const exited = new Promise<void>((resolve) => child.once('close', () => resolve()));
  const ready = new Promise<void>((resolve, reject) => {
    const lines = createInterface({ input: child.stdout! });
    lines.once('line', (line) => {
      lines.close();
      if (line === 'ready') resolve();
      else reject(new Error(line));
    });
    child.once('exit', (code) => reject(new Error(`host exited before ready (${code})`)));
  });
  return { child, exited, ready, pid: child.pid!, diagnostics: () => diagnostics };
}

function children(pid: number): ProcessIdentity[] {
  try {
    return readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(Number)
      .map((child) => processIdentity(child))
      .filter((child): child is ProcessIdentity => child !== null);
  } catch {
    return [];
  }
}

function hostIdentity(stateDirectory: string): ProcessIdentity | undefined {
  const lease = join(stateDirectory, 'manager.sock.lease');
  try {
    const file = readdirSync(lease).find((name) => name.endsWith('.json'));
    return file ? (JSON.parse(readFileSync(join(lease, file), 'utf8')) as ProcessIdentity) : undefined;
  } catch {
    return undefined;
  }
}

function signal(identity: ProcessIdentity | undefined, value: NodeJS.Signals): void {
  if (identity && sameProcess(identity)) {
    try {
      process.kill(identity.pid, value);
    } catch {}
  }
}

async function cleanHosted(
  stateDirectory: string,
  host?: Hosted,
  knownChildren: ProcessIdentity[] = [],
): Promise<void> {
  const owner = hostIdentity(stateDirectory);
  const childrenBeforeExit = [...knownChildren, ...(host ? children(host.pid) : owner ? children(owner.pid) : [])];
  if (host && host.child.exitCode === null && host.child.signalCode === null) {
    host.child.kill('SIGTERM');
    await Promise.race([host.exited, new Promise((resolve) => setTimeout(resolve, 5000))]);
    if (host.child.exitCode === null && host.child.signalCode === null) host.child.kill('SIGKILL');
    await host.exited;
  } else if (!host && owner && sameProcess(owner)) {
    signal(owner, 'SIGTERM');
    const deadline = Date.now() + 5000;
    while (sameProcess(owner) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 20));
    signal(owner, 'SIGKILL');
  }
  for (const child of childrenBeforeExit) signal(child, 'SIGKILL');
}

test('a replacement host adopts a worker launched after slice tuning fails and can stop that same attempt', async () => {
  const h = harness(`#!/usr/bin/env bun
console.log(JSON.stringify({type:'thread.started',thread_id:'restart-survivor'}));
setInterval(() => {}, 1000);
`);
  const task = h.tasks.dispatch(h.briefFile);
  const bin = join(h.root, '.temp/systemd/bin');
  mkdirSync(bin, { recursive: true });
  const scopeArgs = join(h.root, '.temp/systemd/scope.args');
  writeFileSync(
    join(bin, 'systemctl'),
    '#!/bin/sh\nif [ "$1" = show ]; then printf "0\\n"; exit 0; fi\necho "slice tuning unavailable" >&2\nexit 1\n',
  );
  writeFileSync(
    join(bin, 'systemd-run'),
    `#!/bin/sh
printf '%s\\n' "$@" >> ${JSON.stringify(scopeArgs)}
while [ "$#" -gt 0 ]; do
  case "$1" in
    --user|--scope|--collect|--quiet|--slice=*|--unit=*|--property=MemoryMax=*) shift ;;
    *) break ;;
  esac
done
"$@"
exit 1
`,
  );
  chmodSync(join(bin, 'systemctl'), 0o755);
  chmodSync(join(bin, 'systemd-run'), 0o755);
  const ready = join(h.root, '.temp/goal/host-ready.json');
  const recovered = join(h.root, '.temp/goal/host-recovered.json');
  const done = join(h.root, '.temp/goal/host-done');
  const hostScript = join(h.root, '.temp/worker-host.ts');
  const module = (name: string) => JSON.stringify(join(import.meta.dir, name));
  writeFileSync(
    hostScript,
    `import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadSettings } from ${module('config.ts')};
import { openDb } from ${module('db.ts')};
import { fixtureProcessOwnershipAdapter } from ${module('fixture-process-ownership.ts')};
import { WorkerJob } from ${module('job.ts')};
import { installProcessOwnershipAdapter } from ${module('process.ts')};
import { WorkerStore } from ${module('store.ts')};
import { WorkerTasks } from ${module('tasks.ts')};
installProcessOwnershipAdapter(fixtureProcessOwnershipAdapter);
const [root, mode, taskId, readyPath, donePath] = process.argv.slice(2);
const settings = loadSettings({ cwd: root!, env: {} });
const store = new WorkerStore(openDb(join(settings.stateDirectory, 'goal.sqlite')));
const tasks = new WorkerTasks(settings, store);
const job = new WorkerJob(tasks, { enqueue() {} }, { deliver() {} });
const current = () => { const task = store.task(taskId!); return store.attempt({ taskId: taskId!, attempt: task.currentAttempt }); };
const publishReady = (attempt) => {
  const temporary = readyPath + '.tmp';
  writeFileSync(temporary, JSON.stringify({ hostPid: process.pid, attempt: attempt.attempt, process: attempt.process, logPath: attempt.logPath }));
  renameSync(temporary, readyPath!);
};
let attempt;
if (mode === 'launch') {
  let launchFailure;
  const work = job.start(taskId!).catch((error) => { launchFailure = error; });
  for (let n = 0; n < 1000; n++) {
    if (launchFailure) throw launchFailure;
    const task = store.task(taskId!);
    if (task.currentAttempt) {
      const candidate = current();
      if (candidate.process && candidate.state === 'running' && existsSync(candidate.logPath) && readFileSync(candidate.logPath, 'utf8').includes('restart-survivor')) { attempt = candidate; break; }
    }
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  if (!attempt) throw new Error('worker did not start');
  publishReady(attempt);
  await work;
  if (launchFailure) throw launchFailure;
} else {
  attempt = current();
  const work = job.recover(taskId!);
  publishReady(attempt);
  await work;
}
writeFileSync(donePath!, 'settled');
store.db.close();
`,
  );

  const environment = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` };
  const startWorkerHost = (mode: string, readyPath: string) => {
    const child = spawn(process.execPath, [hostScript, h.root, mode, task.id, readyPath, done], {
      env: environment,
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    let diagnostics = '';
    child.stderr!.on('data', (chunk) => {
      diagnostics = (diagnostics + String(chunk)).slice(-4096);
    });
    return { child, diagnostics: () => diagnostics };
  };
  const readWhenReady = async (path: string, host: ReturnType<typeof startWorkerHost>) => {
    for (let n = 0; n < 1000; n++) {
      if (existsSync(path))
        return JSON.parse(readFileSync(path, 'utf8')) as {
          hostPid: number;
          attempt: number;
          process: ProcessIdentity;
          logPath: string;
        };
      if (host.child.exitCode !== null || host.child.signalCode !== null)
        throw new Error(
          `worker host exited before readiness (${host.child.exitCode ?? host.child.signalCode}): ${host.diagnostics()}`,
        );
      await Bun.sleep(10);
    }
    throw new Error(`timed out waiting for worker host readiness: ${host.diagnostics()}`);
  };
  const waitForDone = async () => {
    for (let n = 0; n < 1000; n++) {
      if (existsSync(done)) return readFileSync(done, 'utf8');
      await Bun.sleep(10);
    }
    throw new Error('timed out waiting for worker recovery to settle');
  };
  const stopHost = async (host?: ChildProcess) => {
    if (!host || host.exitCode !== null || host.signalCode !== null) return;
    const exited = new Promise<void>((resolve) => host.once('exit', () => resolve()));
    host.kill('SIGKILL');
    await exited;
  };

  let first: ReturnType<typeof startWorkerHost> | undefined;
  let replacement: ReturnType<typeof startWorkerHost> | undefined;
  try {
    first = startWorkerHost('launch', ready);
    const launched = await readWhenReady(ready, first);
    expect(launched.attempt).toBe(1);
    expect(launched.hostPid).toBe(first.child.pid!);
    expect(readFileSync(scopeArgs, 'utf8').split('\n')).toContain('--scope');
    expect(sameProcess(launched.process)).toBe(true);
    expect(readFileSync(launched.logPath, 'utf8')).toContain('restart-survivor');

    await stopHost(first.child);
    expect(sameProcess(launched.process)).toBe(true);

    replacement = startWorkerHost('recover', recovered);
    const adopted = await readWhenReady(recovered, replacement);
    expect(adopted.hostPid).toBe(replacement.child.pid!);
    expect(adopted.attempt).toBe(launched.attempt);
    expect(adopted.process).toEqual(launched.process);
    expect(sameProcess(adopted.process)).toBe(true);
    expect(adopted.logPath).toBe(launched.logPath);
    expect(readFileSync(adopted.logPath, 'utf8')).toContain('restart-survivor');
    expect(
      readFileSync(scopeArgs, 'utf8')
        .split('\n')
        .filter((line) => line.startsWith('--unit=')),
    ).toHaveLength(1);

    await h.tasks.stop(task.id);
    expect(sameProcess(launched.process)).toBe(false);
    expect(await waitForDone()).toBe('settled');
    expect(h.store.task(task.id).state).toBe('stopped');
  } finally {
    await stopHost(replacement?.child);
    await stopHost(first?.child);
    await h.disposeAsync();
  }
}, 30_000);

test('host restart leaves historical manager threads, pending inbox work and provider processes alone', async () => {
  const f = fixture();
  const db = openDb(join(f.path, 'state.sqlite'));
  const inbox = new SqliteManagerInbox(db, f.path);
  const resident = randomUUID();
  const record = JSON.stringify({
    id: 'books',
    engine: 'codex',
    status: 'running',
    threadId: randomUUID(),
    goal: 'content',
  });
  registerResidentSupermanager(db, 'supermanager', resident, { provider: 'codex' });
  db.query('INSERT INTO manager_sessions VALUES (?, ?)').run('books', record);
  inbox.deliver({ managerId: 'books', kind: 'instruction', summary: 'Pending old assignment' });
  const before = inbox.pending('books');
  const registry = join(f.path, 'manager-app-servers.json');
  writeFileSync(registry, 'retired');
  let host: Hosted | undefined;
  try {
    host = startHost(f.env);
    await host.ready;
    const socket = short(join(f.path, 'manager.sock'));
    await expect(hostRequest(socket, { command: 'renew', manager: 'books' } as never, 1000)).rejects.toThrow(
      'Unknown manager host command',
    );
    expect(
      await hostRequest(
        socket,
        { command: 'register-supermanager', residentProvider: 'codex', sessionId: resident },
        1000,
      ),
    ).toMatchObject({ kind: 'resident-supermanager' });
    host.child.kill('SIGTERM');
    await host.exited;
    expect(db.query("SELECT state FROM manager_sessions WHERE id='books'").get()).toEqual({ state: record });
    expect(inbox.pending('books')).toEqual(before);
    expect(readFileSync(registry, 'utf8')).toBe('retired');
    expect(existsSync(join(f.path, 'manager-app-servers-handoff.json'))).toBe(false);
  } finally {
    await cleanHosted(f.path, host);
    db.close();
    f.close();
  }
}, 10000);

test('a host whose state directory is gone exits', async () => {
  const f = fixture({ FAKE_GOAL_HOST_SWEEP_MS: '25' });
  let host: Hosted | undefined;
  try {
    host = startHost(f.env);
    await host.ready;
    rmSync(f.path, { recursive: true, force: true });
    const exited = await Promise.race([
      host.exited.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 500)),
    ]);
    expect(exited).toBe(true);
  } finally {
    await cleanHosted(f.path, host);
    f.close();
  }
}, 10_000);

test('supported manager commands report systemd activation failures and retired start skips activation', async () => {
  const f = fixture();
  const bin = join(f.path, 'bin');
  mkdirSync(bin);
  const calls = join(f.path, 'systemctl.args');
  writeFileSync(
    join(bin, 'systemctl'),
    '#!/bin/sh\nprintf "%s\\n" "$*" >> "' + calls + '"\necho "fixture user bus unavailable" >&2\nexit 1\n',
  );
  chmodSync(join(bin, 'systemctl'), 0o755);
  f.env.PATH = bin + ':' + process.env.PATH;
  try {
    const start = await f.command('manager', 'start', 'accounts', '--engine', 'codex', '--budget', '1000');
    expect(start.code).toBe(1);
    expect(start.stderr).toContain('Managed manager launches and assignments are retired');
    expect(existsSync(calls)).toBe(false);
    for (const command of ['stop', 'complete', 'turn-start', 'turn-end']) {
      const retired = await f.command('manager', command, 'accounts');
      expect(retired.stderr).toContain('are retired');
      expect(existsSync(calls)).toBe(false);
    }
    {
      const result = await f.command('manager', 'decision', 'accounts');
      expect(result.code).toBe(1);
      expect(result.stderr).toContain('fixture user bus unavailable');
      expect(hostIdentity(f.path)).toBeUndefined();
    }
    expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual(['--user start rezics-goal-host.service']);
  } finally {
    f.close();
  }
});

test('an idle daily audit does not hold the resident socket or watchdog behind another SQLite writer', async () => {
  const f = fixture();
  const waiting = join(f.path, 'audit-waiting');
  const locked = join(f.path, 'database-locked');
  const released = join(f.path, 'database-released');
  const heartbeat = join(f.path, 'watchdog-ping');
  const hostScript = join(f.path, 'audit-host.ts');
  const lockScript = join(f.path, 'database-writer.ts');
  const dbPath = join(f.path, 'state.sqlite');
  const auditAt = new Date();
  let host: Hosted | undefined;
  let writer: ChildProcess | undefined;
  try {
    const db = openDb(dbPath);
    ensureFlow(db);
    db.query('INSERT INTO flow_audit_runs(day, task_id) VALUES (?, ?)').run(
      auditAt.toISOString().slice(0, 10),
      'existing-audit',
    );
    db.close();
    const module = (name: string) => JSON.stringify(join(import.meta.dir, name));
    writeFileSync(
      lockScript,
      `import { Database } from 'bun:sqlite';
import { writeFileSync } from 'node:fs';
const db = new Database(${JSON.stringify(dbPath)});
db.exec('BEGIN IMMEDIATE');
writeFileSync(${JSON.stringify(locked)}, '1');
await new Promise(resolve => setTimeout(resolve, 1500));
writeFileSync(${JSON.stringify(released)}, '1');
db.exec('ROLLBACK');
db.close();
`,
    );
    writeFileSync(
      hostScript,
      `import { existsSync, writeFileSync } from 'node:fs';
import { createIntegrationRuntime } from ${module('fixtures/cli-runtime.ts')};
import { serveManagers } from ${module('manager-host.ts')};
import { dispatchDailyStepAudit } from ${module('flow.ts')};
const runtime = createIntegrationRuntime();
runtime.dispatchDailyStepAudit = async () => {
  writeFileSync(${JSON.stringify(waiting)}, '1');
  while (!existsSync(${JSON.stringify(locked)})) await new Promise(resolve => setTimeout(resolve, 10));
  dispatchDailyStepAudit(runtime.db, [], () => { throw new Error('existing audit must not be dispatched'); }, new Date(${JSON.stringify(auditAt.toISOString())}));
};
await serveManagers(runtime);
runtime.db.close();
`,
    );
    const bin = join(f.path, 'bin');
    mkdirSync(bin);
    const notify = join(bin, 'systemd-notify');
    writeFileSync(
      notify,
      `#!/bin/sh
case "$*" in *WATCHDOG=1*) touch ${JSON.stringify(heartbeat)} ;; esac
exit 0
`,
    );
    chmodSync(notify, 0o755);
    f.env.PATH = `${bin}:${process.env.PATH ?? ''}`;
    f.env.NOTIFY_SOCKET = '/fixture/notify';
    f.env.WATCHDOG_USEC = '200000';
    host = {
      child: spawn(process.execPath, [hostScript], { env: f.env, stdio: ['ignore', 'pipe', 'pipe'] }),
      exited: Promise.resolve(),
      ready: Promise.resolve(),
      pid: 0,
    };
    host.exited = new Promise<void>((resolve) => host!.child.once('exit', () => resolve()));
    host.pid = host.child.pid!;
    host.ready = new Promise<void>((resolve, reject) => {
      const lines = createInterface({ input: host!.child.stdout! });
      lines.once('line', (line) => {
        lines.close();
        line === 'ready' ? resolve() : reject(new Error(line));
      });
      host!.child.once('exit', (code) => reject(new Error(`audit host exited before ready (${code})`)));
    });
    await host.ready;
    await waitForFlag(waiting, host.child, 'audit wait');
    writer = spawn(process.execPath, [lockScript], { env: f.env, stdio: 'ignore' });
    await waitForFlag(locked, writer, 'database lock');
    const started = performance.now();
    await expect(
      hostRequest(join(f.path, 'manager.sock'), { command: 'decision', manager: 'absent' }, 1000),
    ).rejects.toThrow('Unknown manager');
    expect(performance.now() - started).toBeLessThan(500);
    await waitForFlag(heartbeat, host.child, 'watchdog ping');
    expect(existsSync(released)).toBe(false);
  } finally {
    if (writer && writer.exitCode === null && writer.signalCode === null) {
      const exited = new Promise<void>((resolve) => writer!.once('exit', () => resolve()));
      writer.kill('SIGKILL');
      await exited;
    }
    await cleanHosted(f.path, host);
    f.close();
  }
}, 10_000);

test('daily audit validation and dispatch failures are durable and reported once without escaping the real host', async () => {
  for (const failure of ['parse', 'dispatch']) {
    const f = fixture();
    const script = join(f.path, 'audit-host.ts');
    const source = (name: string) => JSON.stringify(join(import.meta.dir, name));
    writeFileSync(
      script,
      `
      import { createIntegrationRuntime } from ${source('fixtures/cli-runtime.ts')};
      import { serveManagers } from ${source('integration-cli.ts')};
      import { dispatchDailyStepAudit } from ${source('flow.ts')};
      import { parseBrief, readRiskOwnership } from ${source('briefs.ts')};
      import { SqliteManagerInbox } from ${source('inbox.ts')};
      import { readFileSync } from 'node:fs';
      const runtime = createIntegrationRuntime();
      const inbox = new SqliteManagerInbox(runtime.db, runtime.stateDirectory);
      runtime.dispatchDailyStepAudit = () => dispatchDailyStepAudit(runtime.db, [], () => {
        ${
          failure === 'parse'
            ? `parseBrief(readFileSync(${JSON.stringify(join(import.meta.dir, '../templates/daily-step-audit.md'))}, 'utf8').replace('daily-step-audit-*.md', '**'), readRiskOwnership(${JSON.stringify(join(import.meta.dir, '../risk-areas.json'))}));`
            : ''
        }
        throw new Error('fixture dispatch failure: original cause');
      }, new Date('2026-10-30T00:00:00Z'), summary => inbox.deliver({ managerId: 'supermanager', kind: 'environment', summary }));
      await serveManagers(runtime);
      runtime.db.close();
    `,
    );
    let child: ChildProcess | undefined;
    const start = async () => {
      child = spawn(process.execPath, [script], { env: f.env, stdio: ['ignore', 'pipe', 'pipe'] });
      await new Promise<void>((resolve, reject) => {
        const lines = createInterface({ input: child!.stdout! });
        lines.once('line', (line) => {
          lines.close();
          line === 'ready' ? resolve() : reject(new Error(line));
        });
        child!.once('exit', (code) => reject(new Error(`audit host exited before ready (${code})`)));
      });
    };
    const stopChild = async () => {
      if (!child || child.exitCode !== null || child.signalCode !== null) return;
      const exited = new Promise((resolve) => child!.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    };
    try {
      await start();
      // A real socket response demonstrates that the host still serves after the thrown audit operation.
      await expect(
        hostRequest(join(f.path, 'manager.sock'), { command: 'decision', manager: 'absent' }, 1000),
      ).rejects.toThrow('Unknown manager');
      await stopChild();
      await start();
      const db = openDb(join(f.path, 'state.sqlite'));
      try {
        const notices = new SqliteManagerInbox(db, f.path).pending('supermanager');
        expect(notices).toHaveLength(1);
        expect(notices[0]!.event.summary).toContain(failure === 'parse' ? 'undeclared risk area' : 'original cause');
        const rows = db.query('SELECT cause, reported_at FROM flow_audit_failures').all() as {
          cause: string;
          reported_at: string | null;
        }[];
        expect(rows).toHaveLength(1);
        expect(rows[0]!.reported_at).not.toBeNull();
        expect(rows[0]!.cause).toContain(
          failure === 'parse' ? 'undeclared risk area' : 'fixture dispatch failure: original cause',
        );
      } finally {
        db.close();
      }
    } finally {
      await stopChild();
      await cleanHosted(f.path);
      f.close();
    }
  }
}, 15_000);

function extractedHostScript(path: string, extras = '', serveOptions = '', afterServe = '') {
  const source = (name: string) => JSON.stringify(join(import.meta.dir, name));
  writeFileSync(
    path,
    `
      import { existsSync, writeFileSync } from 'node:fs';
      import { createIntegrationRuntime } from ${source('fixtures/cli-runtime.ts')};
      import { serveManagers } from ${source('manager-host.ts')};
      const runtime = createIntegrationRuntime();
      ${extras}
      await serveManagers(runtime${serveOptions ? `, ${serveOptions}` : ''});
      ${afterServe}
      runtime.db.close();
    `,
  );
}

async function waitForFlag(path: string, child: ChildProcess, label: string): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!existsSync(path)) {
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(`extracted host exited before ${label} (${child.exitCode ?? child.signalCode})`);
    if (Date.now() >= deadline) throw new Error(`timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

test('host serves socket requests while a chunked terminal process inventory is in progress', async () => {
  const f = fixture({ FAKE_GOAL_HOST_SWEEP_MS: '25' });
  const script = join(f.path, 'resource-host.ts');
  const inventoryStarted = join(f.path, 'inventory-started');
  const inventoryBlocked = join(f.path, 'inventory-blocked');
  const inventoryRelease = join(f.path, 'inventory-release');
  const signalReceived = join(f.path, 'signal-received');
  const hostFinished = join(f.path, 'host-finished');
  extractedHostScript(
    script,
    `
      const { defaultPolicy } = await import(${JSON.stringify(join(import.meta.dir, 'policy.ts'))});
      runtime.policy = {
        ...defaultPolicy,
        host: { ...defaultPolicy.host, recoveryIntervalMs: 20 },
        containers: { ...defaultPolicy.containers, cleanupIntervalMs: 60000 },
      };
      runtime.db.exec('CREATE TABLE IF NOT EXISTS worker_tasks (id TEXT PRIMARY KEY, sequence INTEGER NOT NULL UNIQUE, current_attempt INTEGER NOT NULL, body TEXT NOT NULL)');
      runtime.db.query('INSERT INTO worker_tasks (id, sequence, current_attempt, body) VALUES (?, 1, 0, ?)').run(
        'terminal-fixture',
        JSON.stringify({ id: 'terminal-fixture', state: 'integrated', worktree: '/tmp/terminal-fixture' }),
      );
      const terminalProcessSweep = {
        inventory: async owners => {
          writeFileSync(${JSON.stringify(inventoryStarted)}, String(owners.length));
          for (let index = 0; index < 128; index++) await new Promise(resolve => setImmediate(resolve));
          writeFileSync(${JSON.stringify(inventoryBlocked)}, '1');
          while (!existsSync(${JSON.stringify(inventoryRelease)})) await new Promise(resolve => setImmediate(resolve));
          return [];
        },
        stop: async () => [],
      };
      process.on('SIGTERM', () => writeFileSync(${JSON.stringify(signalReceived)}, '1'));
    `,
    '{ terminalProcessSweep }',
    `writeFileSync(${JSON.stringify(hostFinished)}, '1');`,
  );
  let child: ChildProcess | undefined;
  let exited: Promise<void> | undefined;
  try {
    child = spawn(process.execPath, [script], { env: f.env, stdio: ['ignore', 'pipe', 'pipe'] });
    exited = new Promise<void>((resolve) => child!.once('exit', () => resolve()));
    await new Promise<void>((resolve, reject) => {
      const lines = createInterface({ input: child!.stdout! });
      lines.once('line', (line) => {
        lines.close();
        line === 'ready' ? resolve() : reject(new Error(line));
      });
      child!.once('exit', (code) => reject(new Error(`resource host exited before ready (${code})`)));
    });
    await waitForFlag(inventoryStarted, child, 'terminal process inventory');
    expect(readFileSync(inventoryStarted, 'utf8')).toBe('1');
    await waitForFlag(inventoryBlocked, child, 'blocked terminal process inventory');
    await expect(
      hostRequest(join(f.path, 'manager.sock'), { command: 'decision', manager: 'absent' }, 1000),
    ).rejects.toThrow('Unknown manager');
    child!.kill('SIGTERM');
    await waitForFlag(signalReceived, child, 'host shutdown signal handler');
    const exitedBeforeReaper = await Promise.race([
      exited!.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 50)),
    ]);
    expect(exitedBeforeReaper).toBe(false);
    writeFileSync(inventoryRelease, '1');
    await exited!;
    expect(existsSync(hostFinished)).toBe(true);
  } finally {
    writeFileSync(inventoryRelease, '1');
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      await exited;
    }
    await cleanHosted(f.path);
    f.close();
  }
}, 10_000);

test('a host that loaded one tools/goal revision retires once main publishes another, and exits so systemd restarts it', async () => {
  const f = fixture();
  const script = join(f.path, 'retiring-host.ts');
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: f.path, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    return result.stdout.trim();
  };
  const publish = (text: string, message: string) => {
    writeFileSync(join(f.path, 'tools/goal/src/a.ts'), text);
    git('add', 'tools/goal');
    git('commit', '-qm', message);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'user.name', 'Test');
  mkdirSync(join(f.path, 'tools/goal/src'), { recursive: true });
  publish('export const revision = 1;\n', 'Loaded revision');
  extractedHostScript(
    script,
    `
      const { captureLoadedCodeVersion } = await import(${JSON.stringify(join(import.meta.dir, 'runtime-version.ts'))});
      const { defaultPolicy } = await import(${JSON.stringify(join(import.meta.dir, 'policy.ts'))});
      runtime.loadedCodeVersion = captureLoadedCodeVersion(runtime.mainCheckout);
      runtime.codeRetirement = { retiring: false };
      runtime.policy = {
        ...defaultPolicy,
        host: { ...defaultPolicy.host, restartIntervalMs: 0, codePollMs: 25 },
      };
    `,
  );
  let child: ChildProcess | undefined;
  let output = '';
  try {
    child = spawn(process.execPath, [script], { env: f.env, stdio: ['ignore', 'pipe', 'pipe'] });
    const closed = new Promise<number | null>((resolve) => child!.once('close', (code) => resolve(code)));
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => {
      output += chunk;
    });
    await new Promise<void>((resolve, reject) => {
      const lines = createInterface({ input: child!.stdout! });
      lines.once('line', (line) => {
        lines.close();
        line === 'ready' ? resolve() : reject(new Error(line));
      });
      child!.once('exit', (code) => reject(new Error(`retiring host exited before ready (${code})`)));
    });
    publish('export const revision = 2;\n', 'Published revision');
    const code = await Promise.race([
      closed,
      new Promise<'still running'>((resolve) => setTimeout(() => resolve('still running'), 10_000)),
    ]);
    expect(code).toBe(0);
    expect(output).toContain('tools/goal is published as');
    expect(existsSync(join(f.path, 'manager.sock'))).toBe(false);
    expect(existsSync(join(f.path, 'manager-app-servers-handoff.json'))).toBe(false);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await cleanHosted(f.path);
    f.close();
  }
}, 20_000);

test('the stopped-task sweep retains only the live owned ordinary-proof runner', () => {
  const h = harness();
  try {
    const identity = processIdentity();
    if (!identity) throw new Error('test process identity unavailable');
    const commit = git(h.root, ['rev-parse', 'HEAD']);
    git(h.root, ['branch', 'dev', commit]);
    h.store.db.exec('CREATE TABLE manager_sessions (id TEXT PRIMARY KEY, state TEXT NOT NULL)');
    const actor = { id: 'operations', sessionId: 'proof-owner-session' };
    h.store.db
      .query('INSERT INTO manager_sessions VALUES (?,?)')
      .run(actor.id, JSON.stringify({ status: 'running', threadId: actor.sessionId }));
    const sourceBrief = brief();
    sourceBrief.acceptance.command = ['bun', 'test', 'fixture.test.ts'];
    const source = h.store.createTask(
      sourceBrief,
      { briefPath: h.briefFile, worktree: h.root, branch: 'main', base: commit },
      'implementation',
    );
    h.store.updateTask({ taskId: source.id, attempt: 0 }, (task) => {
      task.state = 'integrated';
      task.integratedCommit = commit;
    });
    const proofBrief = {
      ...sourceBrief,
      kind: 'verification' as const,
      paths: [],
      proof: { journey: 'Original journey', sourceTasks: [source.id], sourceCommit: commit },
    };
    const authorization = authorizeProof(h.store, h.root, proofBrief, actor, 'operations', 'dev');
    const proof = h.store.createTask(
      proofBrief,
      { briefPath: h.briefFile, worktree: h.root, branch: 'worker/proof', base: commit },
      'implementation',
    );
    const attempt = h.store.nextAttempt({ taskId: proof.id, attempt: 0 }, (n): Attempt => ({
      taskId: proof.id,
      attempt: n,
      state: 'exited',
      profile: { cli: 'codex', model: 'gpt-6-luna', effort: 'high', poolClass: 'codex' },
      pool: 'fixture',
      tableVersion: 'fixture',
      experiment: null,
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      process: null,
      driver: null,
      session: 'proof-session',
      logPath: join(h.settings.stateDirectory, 'runs', proof.id, `${n}.jsonl`),
      evidencePath: join(h.settings.stateDirectory, 'evidence', proof.id, String(n)),
      auxiliaryProcesses: [],
      fixRound: 0,
      consulted: false,
      previousFailure: null,
      failure: null,
      escalation: null,
      before: null,
      after: null,
      exitCode: 0,
      result: '',
      blocker: null,
      approaches: [],
    }));
    h.store.updateTask(attempt, (task) => {
      task.proofAuthorization = authorization;
      task.state = 'stopped';
    });
    const checkId = randomUUID();
    mkdirSync(join(h.root, '.temp/goal/checks/results'), { recursive: true });
    writeFileSync(
      join(h.root, '.temp/goal/checks/results', `${checkId}.json`),
      JSON.stringify({
        id: checkId,
        cwd: h.root,
        argv: ['bun', 'test', 'fixture.test.ts'],
        ownership: { taskId: proof.id, attempt: 1 },
        status: 'running',
        runnerHost: hostname(),
        runnerPid: identity.pid,
        runnerIdentity: identity,
        physicalRunId: randomUUID(),
        log: '.temp/goal/checks/original.log',
      }),
    );
    expect(stoppedTaskSweepRetainsOrdinaryProof(h.store.db, proof.id, h.root, identity)).toBe(true);
    expect(
      stoppedTaskSweepRetainsOrdinaryProof(h.store.db, proof.id, h.root, {
        ...identity,
        group: identity.group + 1,
        pid: identity.pid + 1,
      }),
    ).toBe(false);
    h.store.updateAttempt(attempt, (current) => {
      current.terminationIntent = {
        operation: 'stop',
        requestedAt: new Date().toISOString(),
        state: 'complete',
        processIdentity: 'known',
        process: identity,
        auxiliaryProcesses: [],
        settledAt: new Date().toISOString(),
      };
    });
    expect(stoppedTaskSweepRetainsOrdinaryProof(h.store.db, proof.id, h.root, identity)).toBe(false);
  } finally {
    h.dispose();
  }
});

test('the native terminal sweep retains both exact groups and reaps unmatched and superseded groups', async () => {
  const h = harness();
  const runners: { child: ChildProcess; identity: ProcessIdentity; exited: Promise<void> }[] = [];
  try {
    const task = h.tasks.dispatch(h.briefFile);
    prepareKernelCompilerFixture(task.worktree, true);
    mkdirSync(join(task.worktree, 'apps/web/scripts'), { recursive: true });
    mkdirSync(join(task.worktree, 'apps/web/src'), { recursive: true });
    writeFileSync(
      join(task.worktree, 'apps/web/package.json'),
      JSON.stringify({ name: '@rezics/web', scripts: { typecheck: 'bun scripts/typecheck.ts' } }),
    );
    writeFileSync(join(task.worktree, 'apps/web/tsconfig.json'), '{"include":["src/**/*.ts"]}');
    writeFileSync(join(task.worktree, 'apps/web/scripts/typecheck.ts'), 'export {}\n');
    writeFileSync(join(task.worktree, 'apps/web/src/reader.ts'), 'export const reader = true\n');
    git(task.worktree, ['add', 'apps/web']);
    git(task.worktree, ['commit', '-m', 'Prepare Web recovery compiler fixture']);

    const ref = { taskId: task.id, attempt: 1 };
    h.store.db
      .query(
        "UPDATE worker_tasks SET current_attempt=1, body=json_set(body, '$.currentAttempt', 1, '$.state', 'stopped') WHERE id=?",
      )
      .run(task.id);
    h.store.db
      .query('INSERT INTO worker_attempts(task_id, attempt, body) VALUES (?, 1, ?)')
      .run(task.id, JSON.stringify({ taskId: task.id, attempt: 1, state: 'exited' }));
    const actor = { id: task.brief.manager, sessionId: 'native-recovery-session' };
    const budget = workerCheckBudgetDirectory(h.settings.stateDirectory, task.id, ref.attempt);
    mkdirSync(join(budget, 'typing-recovery'), { recursive: true });
    const content = workerCheckHostContentTree(task.worktree);

    const startRunner = async () => {
      const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
        cwd: task.worktree,
        detached: true,
        stdio: 'ignore',
      });
      const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
      await new Promise<void>((resolve, reject) => {
        child.once('spawn', resolve);
        child.once('error', reject);
      });
      const identity = processIdentity(child.pid!);
      if (!identity) throw new Error('native recovery runner has no process identity');
      const runner = { child, identity, exited };
      runners.push(runner);
      return runner;
    };

    const writeRecovery = (
      grant: ReturnType<typeof grantWorkerTypingRecovery>,
      stamp: string,
      runner: ProcessIdentity,
      runnerHost = hostname(),
    ): void => {
      const command = grant.command as string[];
      writeFileSync(
        join(budget, stamp),
        JSON.stringify({
          content,
          includedTypecheck: true,
          exitCode: 0,
          typingRequest: {
            physicalRunId: grant.physicalRunId,
            command,
            localPrepared: [],
            capture: 'physical-command',
          },
          typingRecovery: {
            token: grant.token,
            checkId: grant.checkId,
            physicalRunId: grant.physicalRunId,
          },
        }),
      );
      writeFileSync(join(budget, 'typing-recovery', `${grant.token}.json`), JSON.stringify({ ...grant, stamp }));
      h.store.db.query('INSERT INTO worker_events(task_id,attempt,kind,at,body) VALUES (?,?,?,?,?)').run(
        task.id,
        ref.attempt,
        'typing-recovery-authorized',
        new Date().toISOString(),
        JSON.stringify({
          actor: grant.actor,
          token: grant.token,
          identity: grant.identity,
          command,
          checkId: grant.checkId,
        }),
      );
      const record = {
        version: 1,
        id: grant.checkId,
        cwd: task.worktree,
        argv: command,
        ownership: { taskId: task.id, attempt: ref.attempt },
        physicalRunId: grant.physicalRunId,
        runnerHost,
        runnerPid: runner.pid,
        runnerIdentity: runner,
        status: 'running',
      };
      const resultPath = join(task.worktree, '.temp/goal/checks/results', `${grant.checkId}.json`);
      const physicalPath = physicalHistoryPath(task.worktree, grant.checkId, grant.physicalRunId);
      mkdirSync(dirname(resultPath), { recursive: true });
      mkdirSync(dirname(physicalPath), { recursive: true });
      writeFileSync(resultPath, JSON.stringify(record));
      writeFileSync(physicalPath, JSON.stringify({ ...record, remoteExpected: false }));
    };

    const kernelGrant = grantWorkerTypingRecovery({
      stateDirectory: h.settings.stateDirectory,
      database: h.store.db.filename,
      taskId: task.id,
      attempt: ref.attempt,
      worktree: task.worktree,
      command: ['bun', 'services/kernel/scripts/typecheck.ts'],
      actor,
    });
    const webGrant = grantWorkerTypingRecovery({
      stateDirectory: h.settings.stateDirectory,
      database: h.store.db.filename,
      taskId: task.id,
      attempt: ref.attempt,
      worktree: task.worktree,
      command: ['bun', 'run', '--cwd', 'apps/web', 'typecheck'],
      actor,
    });
    const kernelRunner = await startRunner();
    const webRunner = await startRunner();
    const foreignRunner = await startRunner();
    const unrelatedRunner = await startRunner();
    writeRecovery(kernelGrant, '1', kernelRunner.identity);
    writeRecovery(webGrant, '2', webRunner.identity);

    const foreignGrant = {
      ...kernelGrant,
      token: randomUUID(),
      checkId: randomUUID(),
      physicalRunId: randomUUID(),
    };
    writeRecovery(foreignGrant, '3', foreignRunner.identity, 'foreign-runner');

    const sweep = createTerminalProcessSweep();
    const lookup = createManagerTerminalOwnerLookup(h.store.db, h.settings.stateDirectory);
    const owners = [{ id: task.id, worktree: task.worktree }];
    const first = await sweep.stop(await sweep.inventory(owners), lookup);
    expect(first.map(({ identity }) => identity.pid).sort((a, b) => a - b)).toEqual(
      [foreignRunner, unrelatedRunner].map(({ identity }) => identity.pid).sort((a, b) => a - b),
    );
    expect(sameProcess(kernelRunner.identity)).toBe(true);
    expect(sameProcess(webRunner.identity)).toBe(true);

    const terminalAt = new Date().toISOString();
    for (const path of [
      join(task.worktree, '.temp/goal/checks/results', `${webGrant.checkId}.json`),
      physicalHistoryPath(task.worktree, webGrant.checkId, webGrant.physicalRunId),
    ]) {
      const record = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
      writeFileSync(path, JSON.stringify({ ...record, status: 'finished', exitCode: 0, endedAt: terminalAt }));
    }
    const terminal = await sweep.stop(await sweep.inventory(owners), lookup);
    expect(terminal.map(({ identity }) => identity.pid)).toEqual([webRunner.identity.pid]);
    expect(sameProcess(kernelRunner.identity)).toBe(true);
    expect(sameProcess(webRunner.identity)).toBe(false);

    h.store.db
      .query(
        "UPDATE worker_attempts SET body=json_set(body, '$.terminationIntent', json(?)) WHERE task_id=? AND attempt=1",
      )
      .run(JSON.stringify({ operation: 'cancel' }), task.id);
    expect(lookup(task.id, task.worktree, kernelRunner.identity)).toBe(true);
    h.store.db
      .query("UPDATE worker_attempts SET body=json_remove(body, '$.terminationIntent') WHERE task_id=? AND attempt=1")
      .run(task.id);

    h.store.db
      .query('INSERT INTO worker_attempts(task_id, attempt, body) VALUES (?, 2, ?)')
      .run(task.id, JSON.stringify({ taskId: task.id, attempt: 2, state: 'exited' }));
    h.store.db
      .query(
        "UPDATE worker_tasks SET current_attempt=2, body=json_set(body, '$.currentAttempt', 2, '$.state', 'stopped') WHERE id=?",
      )
      .run(task.id);
    const third = await sweep.stop(await sweep.inventory(owners), lookup);
    expect(third.map(({ identity }) => identity.pid)).toEqual([kernelRunner.identity.pid]);
    expect(sameProcess(kernelRunner.identity)).toBe(false);
    expect(sameProcess(webRunner.identity)).toBe(false);
  } finally {
    for (const runner of runners) {
      if (sameProcess(runner.identity)) runner.child.kill('SIGKILL');
    }
    await Promise.all(runners.map(({ exited }) => exited));
    await h.disposeAsync();
  }
});

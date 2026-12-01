import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'bun:test';
import { SqliteManagerInbox } from './inbox.ts';
import { WorkerJob } from './job.ts';
import { SqliteLandingQueue } from './land.ts';
import { acquireDirectoryLease } from './lease.ts';
import { openDb } from './db.ts';
import { hasLiveProcessUnderAsync } from './process.ts';
import { WorkerStore } from './store.ts';
import { harness } from './test-support.ts';
import { git } from './tasks.ts';
import { gitListsWorktree, removeOwnedTree } from './task-workspace.ts';
import {
  removeFinishedWorktree,
  IO_PRESSURE_LIMIT,
  IO_PRESSURE_WAIT_ATTEMPTS,
  type LifetimeRuntime,
} from './worktree-lifetime.ts';

function publishDev(h: ReturnType<typeof harness>, revision: string): void {
  const origin = join(h.root, '.temp', 'closeout-origin.git');
  if (!existsSync(origin)) {
    git(h.root, ['init', '--bare', origin]);
    git(h.root, ['remote', 'add', 'origin', origin]);
  }
  git(h.root, ['push', 'origin', `${revision}:refs/heads/${h.settings.integrationBranch}`]);
}

function setup(
  state: 'integrated' | 'merged' | 'cancelled' | 'running' | 'landing' | 'ready' | 'held' | 'stopped' = 'integrated',
) {
  const h = harness();
  const task = h.tasks.dispatch(h.briefFile);
  const integrated = state === 'integrated' || state === 'merged' ? git(task.worktree, ['rev-parse', 'HEAD']) : undefined;
  h.store.updateTask({ taskId: task.id, attempt: 0 }, (row) => {
    row.state = state;
    if (integrated) row.integratedCommit = integrated;
  });
  if (integrated) publishDev(h, integrated);
  return { h, task: h.store.task(task.id) };
}
async function maxLoopGap<T>(work: () => Promise<T>, intervalMs = 5): Promise<{ gap: number; result: T }> {
  let last = performance.now();
  let maximum = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    maximum = Math.max(maximum, now - last);
    last = now;
  }, intervalMs);
  try {
    const result = await work();
    return { gap: maximum, result };
  } finally {
    clearInterval(timer);
  }
}
function fake(overrides: Partial<LifetimeRuntime> = {}): LifetimeRuntime {
  return {
    pressure: () => null,
    sleep: async () => {},
    command: (command, args, cwd) => {
      const gitIndex = args.indexOf('git');
      const actual = args.slice(gitIndex + 1);
      const result = Bun.spawnSync(['git', ...actual], { cwd, stdout: 'pipe', stderr: 'pipe' });
      if (result.exitCode !== 0 && !(actual[0] === 'worktree' && actual[1] === 'remove' && !existsSync(actual.at(-1)!)))
        throw new Error(new TextDecoder().decode(result.stderr));
      void command;
    },
    ...overrides,
  };
}

function failingRemoval(
  taskWorktree: string,
  blocker: string,
  count: { value: number },
  fail: () => boolean,
): LifetimeRuntime {
  const real = fake();
  return fake({
    command: (command, args, cwd) => {
      const gitIndex = args.indexOf('git');
      const actual = args.slice(gitIndex + 1);
      if (actual[0] === 'worktree' && actual[1] === 'remove' && actual.at(-1) === taskWorktree) {
        count.value++;
        if (fail()) throw new Error(`fatal: could not remove '${blocker}': Permission denied`);
      }
      real.command(command, args, cwd);
    },
    removeTree: (path) => {
      if (path === taskWorktree && fail()) {
        const error = new Error(`EACCES: permission denied, unlink '${blocker}'`) as NodeJS.ErrnoException;
        error.code = 'EACCES';
        throw error;
      }
      return removeOwnedTree(path);
    },
  });
}

function deliverCleanupNotice(inbox: SqliteManagerInbox): Parameters<typeof removeFinishedWorktree>[3] {
  return (task, disposition) => {
    const owner = disposition.owner ? `${disposition.owner.uid}:${disposition.owner.gid}` : 'unknown';
    inbox.deliver({
      managerId: task.brief.manager,
      kind: 'environment',
      taskId: task.id,
      summary: `environment: finished worktree cleanup is blocked at ${disposition.path} (owner ${owner}).`,
    });
  };
}

test('dev worktree closeout requires live publication and preserves staged, unstaged and untracked work', async () => {
  const { h, task } = setup('running');
  const ref = { taskId: task.id, attempt: task.currentAttempt };
  const taskRef = `refs/heads/${task.branch}`;
  try {
    const before = git(task.worktree, ['rev-parse', 'HEAD']);
    writeFileSync(join(task.worktree, 'result.txt'), 'exact task source');
    git(task.worktree, ['add', 'result.txt']);
    git(task.worktree, ['commit', '-m', 'Integrate task source']);
    const source = git(task.worktree, ['rev-parse', 'HEAD']);
    git(h.root, ['merge', '--ff-only', source]);
    git(h.root, ['commit', '--allow-empty', '-m', 'Record the exact landing']);
    const landed = git(h.root, ['rev-parse', 'HEAD']);
    h.store.updateTask(ref, (row) => {
      row.state = 'integrated';
      row.integratedCommit = landed;
    });
    publishDev(h, before);
    git(h.root, ['update-ref', `refs/remotes/origin/${h.settings.integrationBranch}`, source]);
    expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBeNull();
    expect(git(h.root, ['rev-parse', taskRef])).toBe(source);
    expect(existsSync(task.worktree)).toBe(true);

    publishDev(h, source);
    for (let pass = 0; pass < 2; pass++) expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBeNull();
    expect(existsSync(task.worktree)).toBe(true);
    publishDev(h, landed);
    writeFileSync(join(task.worktree, 'result.txt'), 'staged change');
    git(task.worktree, ['add', 'result.txt']);
    writeFileSync(join(task.worktree, 'README.md'), 'unstaged change');
    writeFileSync(join(task.worktree, 'untracked.txt'), 'untracked change');
    for (let pass = 0; pass < 2; pass++) expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBeNull();
    expect(git(task.worktree, ['diff', '--cached', '--name-only'])).toBe('result.txt');
    expect(readFileSync(join(task.worktree, 'README.md'), 'utf8')).toBe('unstaged change');
    expect(readFileSync(join(task.worktree, 'untracked.txt'), 'utf8')).toBe('untracked change');

    git(task.worktree, ['restore', '--source=HEAD', '--staged', '--worktree', 'result.txt', 'README.md']);
    rmSync(join(task.worktree, 'untracked.txt'));
    const frozen = join(task.worktree, '.temp', 'frozen-check', 'workspace');
    git(h.root, ['worktree', 'add', '--detach', frozen, landed]);
    for (let pass = 0; pass < 2; pass++) expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBeNull();
    expect(gitListsWorktree(h.root, frozen)).toBe(true);
    expect(existsSync(frozen)).toBe(true);
    git(h.root, ['worktree', 'remove', frozen]);

    const real = fake();
    let releases = 0;
    const io = fake({
      command: (command, args, cwd) => {
        if (command === 'git' && args[0] === 'update-ref') {
          expect(args).toEqual(['update-ref', '--no-deref', '-d', taskRef, source]);
          if (++releases === 1) throw new Error('retryable ref lock without landing queue evidence');
        }
        return real.command(command, args, cwd);
      },
    });
    await removeFinishedWorktree(h.settings, h.store, fake()); // The bounded cursor wraps to this ticket.
    expect(await removeFinishedWorktree(h.settings, h.store, io)).toBe(task.id);
    expect(existsSync(task.worktree)).toBe(false);
    expect(gitListsWorktree(h.root, task.worktree)).toBe(false);
    expect(git(h.root, ['rev-parse', taskRef])).toBe(source);
    const closeoutDirectory = join(h.settings.stateDirectory, 'worktree-closeout');
    expect(readdirSync(closeoutDirectory)).toHaveLength(1);
    // A new maintenance call must finish from the exact saved source, independently of the landing queue.
    await removeFinishedWorktree(h.settings, h.store, io);
    await removeFinishedWorktree(h.settings, h.store, io);
    expect(releases).toBe(2);
    expect(() => git(h.root, ['rev-parse', '--verify', taskRef])).toThrow();
    expect(readdirSync(closeoutDirectory)).toEqual([]);
  } finally {
    h.dispose();
  }
}, 30_000);

test('closeout retries an interrupted branch CAS for the acknowledged squashed source', async () => {
  const { h, task } = setup('running');
  const ref = { taskId: task.id, attempt: task.currentAttempt };
  const taskRef = `refs/heads/${task.branch}`;
  try {
    writeFileSync(join(task.worktree, 'result.txt'), 'squashed source');
    git(task.worktree, ['add', 'result.txt']);
    git(task.worktree, ['commit', '-m', 'Worker source']);
    const source = git(task.worktree, ['rev-parse', 'HEAD']);
    git(h.root, ['merge', '--squash', source]);
    git(h.root, ['commit', '-m', 'Verified landing']);
    const landed = git(h.root, ['rev-parse', 'HEAD']);
    expect(() => git(h.root, ['merge-base', '--is-ancestor', source, landed])).toThrow();
    publishDev(h, landed);
    const queue = new SqliteLandingQueue(h.store.db, h.store);
    queue.enqueue({
      ...ref,
      branch: task.branch,
      worktree: task.worktree,
      workerCommit: source,
      declaredPaths: [],
      gate: [],
    });
    const entry = queue.entry(ref)!;
    queue.candidate(entry.id, landed);
    queue.finish(entry.id, {
      ...ref,
      passed: true,
      stage: 'merge',
      mergedCommit: landed,
      changedFiles: ['result.txt'],
      diffLines: 1,
      logPath: '',
      hostMs: 0,
    });
    h.store.updateTask(ref, (row) => {
      row.state = 'integrated';
      row.integratedCommit = landed;
    });
    expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBeNull();
    expect(existsSync(task.worktree)).toBe(true); // The landing was written, but not yet delivered.
    queue.acknowledge(entry.id);

    const real = fake();
    let releaseAttempts = 0;
    const io = fake({
      command: (command, args, cwd) => {
        if (command === 'git' && args[0] === 'update-ref') {
          expect(args).toEqual(['update-ref', '--no-deref', '-d', taskRef, source]);
          expect(gitListsWorktree(h.root, task.worktree)).toBe(false);
          if (++releaseAttempts === 1) throw new Error('retryable ref lock');
        }
        return real.command(command, args, cwd);
      },
    });
    await removeFinishedWorktree(h.settings, h.store, io);
    expect(await removeFinishedWorktree(h.settings, h.store, io)).toBe(task.id);
    expect(existsSync(task.worktree)).toBe(false);
    expect(git(h.root, ['rev-parse', taskRef])).toBe(source);
    await removeFinishedWorktree(h.settings, h.store, io);
    await removeFinishedWorktree(h.settings, h.store, io);
    expect(releaseAttempts).toBe(2);
    expect(() => git(h.root, ['rev-parse', '--verify', taskRef])).toThrow();
  } finally {
    h.dispose();
  }
}, 30_000);

test('registered cancelled dev tasks retain their source and main-controller tasks keep their branch', async () => {
  const { h, task: cancelled } = setup('cancelled');
  try {
    git(cancelled.worktree, ['commit', '--allow-empty', '-m', 'Cancelled source']);
    const source = git(cancelled.worktree, ['rev-parse', 'HEAD']);
    const main = h.tasks.dispatch(h.writeBrief('Main controller closeout.'));
    h.store.updateTask({ taskId: main.id, attempt: main.currentAttempt }, (row) => {
      row.state = 'merged';
      row.brief.target = 'main';
    });
    expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBe(main.id);
    expect(existsSync(cancelled.worktree)).toBe(true);
    expect(git(h.root, ['rev-parse', cancelled.branch])).toBe(source);
    expect(existsSync(main.worktree)).toBe(false);
    expect(git(h.root, ['rev-parse', main.branch])).toBeTruthy();
  } finally {
    h.dispose();
  }
});

test('finished cleanup drains a deep missing-path backlog in fixed candidate batches', async () => {
  const h = harness();
  const count = 40;
  const insert = h.store.db.query('INSERT INTO worker_tasks(id, sequence, current_attempt, body) VALUES (?, ?, 0, ?)');
  h.store.db.transaction(() => {
    for (let sequence = 1; sequence <= count; sequence++) {
      const id = `old-${String(sequence).padStart(3, '0')}`;
      insert.run(
        id,
        sequence,
        JSON.stringify({
          id,
          sequence,
          state: 'integrated',
          currentAttempt: 0,
          worktree: join(h.settings.worktreeRoot, id),
          brief: { after: [] },
          createdAt: '2000-01-01T00:00:00.000Z',
        }),
      );
    }
  }).immediate();
  const units: Record<string, number> = {};
  const io = fake({
    command: () => {
      units.prune = (units.prune ?? 0) + 1;
    },
    observe: (unit) => {
      units[unit] = (units[unit] ?? 0) + 1;
    },
  });
  try {
    for (let pass = 0; pass < 3; pass++) await removeFinishedWorktree(h.settings, h.store, io);
    expect(h.store.maintenanceTasksBootstrapped()).toBe(true);
    expect(h.store.hasPendingWorktreeCandidates()).toBe(false);
    expect(units['candidate-path-stat']).toBe(count);
    expect(units.prune).toBe(1);
    await removeFinishedWorktree(h.settings, h.store, io);
    await removeFinishedWorktree(h.settings, h.store, io);
    expect(units['candidate-path-stat']).toBe(count);
    expect(units.prune).toBe(1);
  } finally {
    h.dispose();
  }
}, 30_000);

test('orphan worktree cleanup yields and sweeps a no-task root directory after its process exits', async () => {
  const { h, task } = setup('integrated');
  const heavy = join(task.worktree, '.temp/orphan-cleanup');
  const stray = join(h.settings.worktreeRoot, 'orphan-live-cwd');
  for (let directory = 0; directory < 80; directory++) {
    const path = join(heavy, String(directory));
    mkdirSync(path, { recursive: true });
    for (let file = 0; file < 125; file++) writeFileSync(join(path, `${file}.txt`), 'owned');
    chmodSync(path, 0o555);
  }
  mkdirSync(stray, { recursive: true });
  writeFileSync(join(stray, 'payload'), 'keep while a process owns this cwd');
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
    cwd: stray,
    stdio: 'ignore',
  });
  try {
    await new Promise<void>((resolveSpawn, reject) => {
      child.once('spawn', resolveSpawn);
      child.once('error', reject);
    });
    expect(await hasLiveProcessUnderAsync(stray)).toBe(true);

    const { gap, result: removed } = await maxLoopGap(() => removeFinishedWorktree(h.settings, h.store));
    expect(removed).toBe(task.id);
    expect(gap).toBeLessThan(200);
    expect(existsSync(task.worktree)).toBe(false);
    expect(existsSync(stray)).toBe(true);

    const exited = new Promise<void>((resolveExit) => child.once('exit', () => resolveExit()));
    child.kill('SIGTERM');
    await exited;
    for (let pass = 0; pass < 4 && existsSync(stray); pass++) await removeFinishedWorktree(h.settings, h.store);
    expect(existsSync(stray)).toBe(false);
    expect(h.store.task(task.id).state).toBe('integrated');
    expect(gitListsWorktree(h.root, task.worktree)).toBe(false);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise<void>((resolveExit) => child.once('exit', () => resolveExit()));
      child.kill('SIGTERM');
      await exited;
    }
    for (let directory = 0; directory < 80; directory++) {
      const path = join(heavy, String(directory));
      if (existsSync(path)) chmodSync(path, 0o755);
    }
    h.dispose();
  }
}, 30_000);

test('worktrees of running, landing, ready, held and stopped tasks are never removed', async () => {
  const { h, task } = setup('running');
  try {
    for (const state of ['running', 'landing', 'ready', 'held', 'stopped'] as const) {
      h.store.updateTask({ taskId: task.id, attempt: 0 }, (row) => {
        row.state = state;
      });
      await removeFinishedWorktree(h.settings, h.store, fake());
      expect(existsSync(task.worktree)).toBe(true);
    }
  } finally {
    h.dispose();
  }
}, 30_000);

test('removal takes one worktree at a time and waits while disk pressure is above the limit', async () => {
  const { h, task } = setup('integrated');
  const second = h.tasks.dispatch(h.briefFile);
  h.store.updateTask({ taskId: second.id, attempt: 0 }, (row) => {
    row.state = 'cancelled';
  });
  const observed: number[] = [];
  let pressure = IO_PRESSURE_LIMIT + 1;
  try {
    const io = fake({
      pressure: () => pressure,
      sleep: async () => {
        observed.push(pressure);
        pressure = IO_PRESSURE_LIMIT;
      },
    });
    expect(await removeFinishedWorktree(h.settings, h.store, io)).toBe(task.id);
    expect(observed).toEqual([IO_PRESSURE_LIMIT + 1]);
    expect(existsSync(second.worktree)).toBe(true);
  } finally {
    h.dispose();
  }
});

test('finished-worktree cleanup defers within a finite pass under sustained I/O pressure and later resumes safely', async () => {
  const { h, task } = setup('integrated');
  let waits = 0;
  let commands = 0;
  const pressured = fake({
    pressure: () => IO_PRESSURE_LIMIT + 1,
    sleep: async (ms) => {
      expect(ms).toBe(1000);
      expect(++waits).toBeLessThanOrEqual(IO_PRESSURE_WAIT_ATTEMPTS);
    },
    command: () => {
      commands++;
    },
  });
  try {
    expect(await removeFinishedWorktree(h.settings, h.store, pressured)).toBeNull();
    expect(waits).toBe(IO_PRESSURE_WAIT_ATTEMPTS);
    expect(commands).toBe(0);
    expect(existsSync(task.worktree)).toBe(true);
    expect(h.store.worktreeCleanup(task.id)).toBeUndefined();

    expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBeNull();
    expect(existsSync(task.worktree)).toBe(true);

    expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBe(task.id);
    expect(existsSync(task.worktree)).toBe(false);
  } finally {
    h.dispose();
  }
});

test('a retry recreates a removed task worktree from its task branch and installs dependencies before launch', async () => {
  const h = harness(`#!/usr/bin/env bun
await new Promise((resolve) => setTimeout(resolve, 600_000));
`);
  const task = h.tasks.dispatch(h.briefFile);
  h.store.updateTask({ taskId: task.id, attempt: 0 }, (row) => {
    row.state = 'stopped';
  });
  writeFileSync(join(task.worktree, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0' }));
  const install = Bun.spawnSync(['bun', 'install'], { cwd: task.worktree, stdout: 'pipe', stderr: 'pipe' });
  if (install.exitCode !== 0) throw new Error(new TextDecoder().decode(install.stderr));
  git(task.worktree, ['add', '-A']);
  git(task.worktree, ['commit', '-m', 'Add dependency manifest']);
  const original = git(task.worktree, ['rev-parse', 'HEAD']);
  git(h.root, ['worktree', 'remove', '--force', task.worktree]);
  try {
    await h.tasks.retry(task.id);
    expect(existsSync(task.worktree)).toBe(true);
    // Retry may commit install leftovers after checkout; the recreated tree must still descend from the task branch.
    expect(git(task.worktree, ['merge-base', original, 'HEAD'])).toBe(original);
    expect(existsSync(join(task.worktree, 'node_modules'))).toBe(true);
  } finally {
    await h.disposeAsync();
  }
});

test('a finished task with a missing directory prunes Git worktree metadata without an error or retry', async () => {
  const { h, task } = setup('merged');
  try {
    rmSync(task.worktree, { recursive: true, force: true });
    await expect(removeFinishedWorktree(h.settings, h.store, fake())).resolves.toBeNull();
    const listed = git(h.root, ['worktree', 'list', '--porcelain']);
    expect(listed).not.toContain(task.worktree);
  } finally {
    h.dispose();
  }
});

test('a finished worktree EACCES records its actual owner once across sweeps and store restart', async () => {
  const { h, task } = setup('integrated');
  const blocker = join(task.worktree, '.temp/container-owned-output');
  mkdirSync(dirname(blocker), { recursive: true });
  writeFileSync(blocker, 'owned by the filesystem fixture');
  chmodSync(task.worktree, 0o555);
  const count = { value: 0 };
  const io = failingRemoval(task.worktree, blocker, count, () => true);
  const inbox = new SqliteManagerInbox(h.store.db, h.settings.integration.inboxDirectory);
  let restarted: WorkerStore | undefined;
  try {
    await removeFinishedWorktree(h.settings, h.store, io, deliverCleanupNotice(inbox));
    const disposition = h.store.worktreeCleanup(task.id)!;
    const owner = lstatSync(disposition.path);
    expect(disposition.path === task.worktree || disposition.path.startsWith(`${task.worktree}/`)).toBe(true);
    expect(disposition.owner).toEqual({ uid: owner.uid, gid: owner.gid });
    expect(disposition.detail.toLowerCase()).toContain('permission denied');
    expect(inbox.pending(task.brief.manager)).toHaveLength(1);
    expect(count.value).toBe(1);

    await removeFinishedWorktree(h.settings, h.store, io, deliverCleanupNotice(inbox));
    expect(count.value).toBe(1);
    expect(inbox.pending(task.brief.manager)).toHaveLength(1);

    const databasePath = join(h.settings.stateDirectory, 'goal.sqlite');
    h.store.db.close();
    restarted = new WorkerStore(openDb(databasePath));
    const restartedInbox = new SqliteManagerInbox(restarted.db, h.settings.integration.inboxDirectory);
    await removeFinishedWorktree(h.settings, restarted, io, deliverCleanupNotice(restartedInbox));
    expect(restarted.worktreeCleanup(task.id)).toEqual(disposition);
    expect(count.value).toBe(1);
    expect(restartedInbox.pending(task.brief.manager)).toHaveLength(1);
  } finally {
    if (existsSync(task.worktree)) chmodSync(task.worktree, 0o755);
    restarted?.db.close();
    h.dispose();
  }
});

test('a blocked cleanup does not stop controller recovery from removing an independent finished worktree', async () => {
  const { h, task: blocked } = setup('integrated');
  const independent = h.tasks.dispatch(h.briefFile);
  h.store.updateTask({ taskId: independent.id, attempt: 0 }, (row) => {
    row.state = 'merged';
    row.brief.target = 'main';
  });
  const blocker = join(blocked.worktree, '.temp/container-owned-output');
  mkdirSync(dirname(blocker), { recursive: true });
  writeFileSync(blocker, 'permission failure fixture');
  const count = { value: 0 };
  const io = failingRemoval(blocked.worktree, blocker, count, () => true);
  const inbox = new SqliteManagerInbox(h.store.db, h.settings.integration.inboxDirectory);
  const job = new WorkerJob(h.tasks, { enqueue() {} }, inbox, undefined, undefined, undefined, io);
  try {
    await job.recoverOrphans();
    await job.drain();
    expect(existsSync(blocked.worktree)).toBe(true);
    expect(h.store.worktreeCleanup(blocked.id)?.path).toBe(blocker);
    expect(existsSync(independent.worktree)).toBe(false);
    expect(count.value).toBe(1);
    expect(inbox.pending(blocked.brief.manager)).toHaveLength(1);
    expect(git(h.root, ['rev-parse', independent.branch])).toBeTruthy();
  } finally {
    h.dispose();
  }
});

test('a malformed cleanup lease preserves its worktree while recovery removes an independent finished worktree', async () => {
  const { h, task: blocked } = setup('integrated');
  try {
    const independent = h.tasks.dispatch(h.writeBrief('Independent finished worktree with a valid lease.'));
    h.store.updateTask({ taskId: independent.id, attempt: 0 }, (row) => {
      row.state = 'merged';
      row.brief.target = 'main';
    });
    const leases = join(h.settings.stateDirectory, 'leases');
    const blockedLease = join(leases, blocked.id);
    const owner = join(blockedLease, 'owner.json');
    const malformedOwner = '{"pid":"not a process"}';
    mkdirSync(blockedLease, { recursive: true });
    writeFileSync(owner, malformedOwner);
    const sentinel = join(blocked.worktree, 'sentinel');
    writeFileSync(sentinel, 'preserved');
    const inbox = new SqliteManagerInbox(h.store.db, h.settings.integration.inboxDirectory);
    const job = new WorkerJob(h.tasks, { enqueue() {} }, inbox, undefined, undefined, undefined, fake());

    const globalLease = acquireDirectoryLease(join(leases, 'worktree-lifetime'));
    try {
      await job.recoverOrphans();
      await job.drain();
      expect(existsSync(independent.worktree)).toBe(true);
      expect(inbox.pending(h.settings.integration.supermanager)).toHaveLength(0);
    } finally {
      globalLease.release();
    }

    await job.recoverOrphans();
    await job.drain();
    expect(existsSync(independent.worktree)).toBe(false);
    expect(gitListsWorktree(h.root, independent.worktree)).toBe(false);
    // The durable cursor wraps before it revisits the blocked task.
    for (let pass = 0; pass < 2; pass++) {
      await job.recoverOrphans();
      await job.drain();
    }
    const reports = inbox.pending(h.settings.integration.supermanager);
    expect(reports).toHaveLength(1);
    expect(reports[0]?.event).toMatchObject({
      taskId: blocked.id,
      summary: expect.stringContaining('Unrecognised lease owner'),
    });
    expect(readFileSync(owner, 'utf8')).toBe(malformedOwner);
    expect(readFileSync(sentinel, 'utf8')).toBe('preserved');
  } finally {
    h.dispose();
  }
});

test('a changed offending path generation permits one bounded retry after operator remediation', async () => {
  const { h, task } = setup('integrated');
  const blocker = join(task.worktree, '.temp/container-owned-output');
  mkdirSync(dirname(blocker), { recursive: true });
  writeFileSync(blocker, 'permission failure fixture');
  chmodSync(task.worktree, 0o555);
  const count = { value: 0 };
  let denied = true;
  const io = failingRemoval(task.worktree, task.worktree, count, () => denied);
  try {
    await removeFinishedWorktree(h.settings, h.store, io);
    const first = h.store.worktreeCleanup(task.id)!;
    expect(first.generation).toHaveLength(64);
    await removeFinishedWorktree(h.settings, h.store, io);
    expect(count.value).toBe(1);

    const oldMode = lstatSync(task.worktree).mode;
    chmodSync(task.worktree, 0o775);
    expect(lstatSync(task.worktree).mode).not.toBe(oldMode);
    denied = false;
    expect(await removeFinishedWorktree(h.settings, h.store, io)).toBe(task.id);
    expect(count.value).toBe(2);
    expect(existsSync(task.worktree)).toBe(false);
    expect(h.store.worktreeCleanup(task.id)).toBeUndefined();
  } finally {
    if (existsSync(task.worktree)) chmodSync(task.worktree, 0o755);
    h.dispose();
  }
});

test('cleanup leaves active worktrees, shared stores and symlink targets intact, and sweeps no-.git leftovers', async () => {
  const { h, task } = setup('integrated');
  const active = h.tasks.dispatch(h.briefFile);
  h.store.updateTask({ taskId: active.id, attempt: 0 }, (row) => {
    row.state = 'running';
  });
  const unrelated = join(h.settings.worktreeRoot, 'unrelated-directory');
  mkdirSync(unrelated, { recursive: true });
  writeFileSync(join(unrelated, 'sentinel'), 'leave me');

  const storeRoot = join(dirname(task.worktree), '..', 'dependency-stores');
  const storeNames = ['1'.repeat(64), '2'.repeat(64), '3'.repeat(64), 'f'.repeat(64)];
  const stores = storeNames.map((name) => join(storeRoot, name));
  for (const [index, store] of stores.entries()) {
    mkdirSync(store, { recursive: true });
    writeFileSync(join(store, 'sentinel'), `immutable store ${index}`);
    const old = new Date(Date.now() - (48 + index) * 60 * 60 * 1000);
    utimesSync(store, old, old);
  }
  const dependencyLink = join(task.worktree, 'node_modules', '.bun');
  expect(lstatSync(dependencyLink).isSymbolicLink()).toBe(true);
  const linkedStore = resolve(dirname(dependencyLink), readlinkSync(dependencyLink));
  const linkedStoreIdentity = lstatSync(linkedStore);
  const linkedStoreEntries = readdirSync(linkedStore).sort();
  const outside = join(h.root, 'outside-target');
  writeFileSync(outside, 'external data');
  mkdirSync(join(task.worktree, '.temp'), { recursive: true });
  symlinkSync(outside, join(task.worktree, '.temp/external-link'));

  try {
    expect(await removeFinishedWorktree(h.settings, h.store, fake())).toBe(task.id);
    for (let pass = 0; pass < 5 && existsSync(unrelated); pass++)
      await removeFinishedWorktree(h.settings, h.store, fake());
    expect(existsSync(active.worktree)).toBe(true);
    expect(existsSync(unrelated)).toBe(false);
    expect(readFileSync(outside, 'utf8')).toBe('external data');
    const remainingStore = lstatSync(linkedStore);
    expect(remainingStore.dev).toBe(linkedStoreIdentity.dev);
    expect(remainingStore.ino).toBe(linkedStoreIdentity.ino);
    expect(readdirSync(linkedStore).sort()).toEqual(linkedStoreEntries);
    for (const store of stores) expect(existsSync(join(store, 'sentinel'))).toBe(true);
  } finally {
    h.dispose();
  }
});

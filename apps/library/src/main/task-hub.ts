import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { PackageInstallControl } from '@rezics/launcher-contract';
import {
  activeTask,
  retryableRepair,
  taskNames,
  type LocalTask,
  type TaskKind,
  type TaskSnapshot,
} from '../shared/task-hub';

type Request = { kind: TaskKind; instanceId?: string | undefined; signal?: AbortSignal | undefined };
type RepairGame<T> = (instanceId: string, control: PackageInstallControl) => Promise<T>;
type TaskControl = {
  signal: AbortSignal;
  progress(completed: number, total: number, liveTitle?: string, phase?: LocalTask['livePhase']): void;
  commit(): void;
};
type Pending = {
  task: LocalTask;
  controller: AbortController;
  start: () => void;
  settled: Promise<void>;
};

const concurrency = 2;
const maxPending = 24;
const maxHistory = 50;
const instancePattern = /^[\w-]{1,160}$/u;

export class TaskCancelled extends Error {
  constructor() {
    super('Task cancelled.');
  }
}

export class TaskHub {
  private db?: DatabaseSync;
  private persistent = true;
  private revision = 0;
  private gameDownloadsRevision = 0;
  private closing = false;
  private readonly pending = new Map<string, Pending>();
  private readonly listeners = new Set<(snapshot: TaskSnapshot, finished?: LocalTask) => void>();
  private history: LocalTask[] = [];

  constructor(dataDir: string) {
    try {
      this.db = new DatabaseSync(join(dataDir, 'tasks.sqlite'));
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS tasks (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL, instance TEXT, state TEXT NOT NULL,
          updated INTEGER NOT NULL, completed INTEGER, total INTEGER, recovery TEXT
        ) STRICT;
        UPDATE tasks SET state='interrupted' WHERE state IN ('queued','running','cancelling','committing');
      `);
      this.trim();
      const rows = this.db.prepare('SELECT * FROM tasks ORDER BY updated DESC, rowid DESC LIMIT ?').all(maxHistory);
      for (const { id, kind, instance, state, updated, completed, total, recovery } of rows) {
        if (
          typeof id !== 'string' ||
          !/^[a-f0-9-]{36}$/u.test(id) ||
          typeof kind !== 'string' ||
          !Object.hasOwn(taskNames, kind) ||
          typeof updated !== 'number' ||
          !Number.isSafeInteger(updated) ||
          !Number.isFinite(new Date(updated).getTime()) ||
          (instance !== null && (typeof instance !== 'string' || !instancePattern.test(instance))) ||
          (state !== 'completed' && state !== 'failed' && state !== 'cancelled' && state !== 'interrupted')
        )
          continue;
        this.history.push({
          id,
          kind: kind as TaskKind,
          state,
          updatedAt: updated,
          ...(instance && { instanceId: instance }),
          ...(kind === 'restore' &&
            state === 'completed' &&
            typeof recovery === 'string' &&
            /^snapshot-[a-f0-9-]{36}$/u.test(recovery) && { recoverySnapshotId: recovery }),
          ...(typeof completed === 'number' &&
            typeof total === 'number' &&
            completed >= 0 &&
            total > 0 &&
            completed <= total && { progress: { completed, total } }),
        });
      }
    } catch {
      // A damaged activity log must not lock a player out of their library.
      this.persistent = false;
    }
  }

  private trim() {
    this.db
      ?.prepare(`DELETE FROM tasks WHERE rowid IN (
      SELECT rowid FROM tasks WHERE state IN ('completed','cancelled','failed','interrupted')
      ORDER BY updated DESC, rowid DESC LIMIT -1 OFFSET ?
    )`)
      .run(maxHistory);
  }

  snapshot(): TaskSnapshot {
    return {
      revision: this.revision,
      gameDownloadsRevision: this.gameDownloadsRevision,
      persistent: this.persistent,
      tasks: [...Array.from(this.pending.values(), ({ task }) => ({ ...task })), ...this.history],
    };
  }

  subscribe(listener: (snapshot: TaskSnapshot, finished?: LocalTask) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private publish(finished?: LocalTask) {
    this.revision++;
    for (const listener of this.listeners) {
      try {
        listener(this.snapshot(), finished);
      } catch {
        // Closing the window must not change the outcome of an operation.
      }
    }
  }

  private record(task: LocalTask) {
    task.updatedAt = Date.now();
    const done = !activeTask(task);
    if (done) {
      if (task.kind === 'game-install' || task.kind === 'game-repair') this.gameDownloadsRevision++;
      delete task.liveTitle;
      delete task.livePhase;
      this.pending.delete(task.id);
    }
    // Each picker, review and recheck can produce a read. Keep failures and interruptions
    // actionable without letting routine reads displace installations and backups.
    const keep = task.kind !== 'mod-verify' || task.state !== 'completed';
    if (done && keep) {
      this.history.unshift(task);
      this.history.length = Math.min(this.history.length, maxHistory);
    }
    if (this.persistent) {
      try {
        if (!keep) this.db?.prepare('DELETE FROM tasks WHERE id=?').run(task.id);
        else
          this.db
            ?.prepare('INSERT OR REPLACE INTO tasks VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .run(
              task.id,
              task.kind,
              task.instanceId ?? null,
              task.state,
              task.updatedAt,
              task.progress?.completed ?? null,
              task.progress?.total ?? null,
              task.recoverySnapshotId ?? null,
            );
        if (done && keep) this.trim();
      } catch {
        this.persistent = false;
      }
    }
    this.publish(done && keep ? task : undefined);
  }

  dismiss(id: string) {
    this.history = this.history.filter((task) => task.id !== id);
    if (this.persistent) {
      try {
        this.db
          ?.prepare("DELETE FROM tasks WHERE id=? AND state IN ('completed','cancelled','failed','interrupted')")
          .run(id);
      } catch {
        this.persistent = false;
      }
    }
    this.publish();
  }

  gameDownloadsChanged() {
    this.gameDownloadsRevision++;
    this.publish();
  }

  installGame<T>(install: (control: PackageInstallControl) => Promise<T>, signal?: AbortSignal) {
    return this.runGame({ kind: 'game-install', signal }, install);
  }

  repairGame<T>(instanceId: string, repair: RepairGame<T>, signal?: AbortSignal) {
    return this.runGame({ kind: 'game-repair', instanceId, signal }, (control) => repair(instanceId, control));
  }

  private runGame<T>(request: Request, transfer: (control: PackageInstallControl) => Promise<T>) {
    return this.run(request, ({ signal, commit, progress }) =>
      transfer({
        signal,
        beginCommit: commit,
        report(value) {
          if ('bytes' in value) progress(value.bytes, value.totalBytes, value.title, value.phase);
        },
      }),
    );
  }

  retryRepair(id: string, repair: RepairGame<unknown>) {
    const task = this.history.find((item) => item.id === id);
    const instanceId = task?.instanceId;
    if (!task || !instanceId || !retryableRepair(task, this.snapshot().tasks)) {
      throw new Error('Review the current operation before trying again.');
    }
    return this.repairGame(instanceId, repair);
  }

  cancel(id: string) {
    const pending = this.pending.get(id);
    if (!pending || (pending.task.state !== 'queued' && pending.task.state !== 'running')) return false;
    const queued = pending.task.state === 'queued';
    pending.task.state = 'cancelling';
    pending.controller.abort(new TaskCancelled());
    if (queued) pending.start();
    this.record(pending.task);
    return true;
  }

  private pump() {
    if (this.closing) return;
    const pending = [...this.pending.values()];
    let slots = concurrency - pending.filter(({ task }) => task.state !== 'queued').length;
    for (const { task, start } of pending) {
      if (slots <= 0) break;
      if (task.state !== 'queued') continue;
      slots--;
      task.state = 'running';
      this.record(task);
      start();
    }
  }

  async run<T>(request: Request, work: (control: TaskControl) => Promise<T>): Promise<T> {
    if (this.closing) throw new Error('REZICS Library is closing.');
    if (this.pending.size >= maxPending) throw new Error('The task queue is full. Wait for a task to finish.');
    if (request.signal?.aborted) throw new TaskCancelled();
    const id = randomUUID();
    const task: LocalTask = {
      id,
      kind: request.kind,
      state: 'queued',
      updatedAt: Date.now(),
      ...(request.instanceId && instancePattern.test(request.instanceId) && { instanceId: request.instanceId }),
    };
    const controller = new AbortController();
    const { signal } = controller;
    const ready = Promise.withResolvers<void>();
    const done = Promise.withResolvers<void>();
    const abort = () => this.cancel(id);
    this.pending.set(id, { task, controller, start: ready.resolve, settled: done.promise });
    request.signal?.addEventListener('abort', abort, { once: true });
    this.record(task);
    this.pump();
    let lastProgress = 0;
    try {
      await ready.promise;
      signal.throwIfAborted();
      const result = await work({
        signal,
        progress: (completed, total, liveTitle, phase) => {
          if (
            task.state !== 'running' ||
            !Number.isSafeInteger(completed) ||
            !Number.isSafeInteger(total) ||
            completed < 0 ||
            total <= 0 ||
            completed > total
          )
            return;
          task.progress = { completed, total };
          const previousPhase = task.livePhase;
          if ((task.kind === 'game-install' || task.kind === 'game-repair') && liveTitle && phase) {
            // The first progress event means the host has claimed any saved download.
            if (!previousPhase) this.gameDownloadsRevision++;
            task.liveTitle = liveTitle;
            task.livePhase = phase;
          }
          const now = Date.now();
          if (task.livePhase !== previousPhase || now - lastProgress >= 250) {
            lastProgress = now;
            this.record(task);
          }
        },
        commit: () => {
          signal.throwIfAborted();
          if (task.state !== 'running') return;
          task.state = 'committing';
          this.record(task);
        },
      });
      // If publication won a race with cancellation, preserve the successful result.
      if (
        task.kind === 'restore' &&
        result &&
        typeof result === 'object' &&
        'recoverySnapshotId' in result &&
        typeof result.recoverySnapshotId === 'string'
      )
        task.recoverySnapshotId = result.recoverySnapshotId;
      task.state = 'completed';
      return result;
    } catch (error) {
      task.state = signal.aborted ? 'cancelled' : 'failed';
      if (signal.aborted) throw signal.reason;
      throw error;
    } finally {
      request.signal?.removeEventListener('abort', abort);
      this.record(task);
      done.resolve();
      this.pump();
    }
  }

  async close() {
    this.closing = true;
    for (const id of this.pending.keys()) this.cancel(id);
    await Promise.all(Array.from(this.pending.values(), ({ settled }) => settled));
    this.listeners.clear();
    this.db?.close();
  }
}

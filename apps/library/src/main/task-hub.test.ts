import { expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { PackageInstallControl } from '@rezics/launcher-contract';
import { TaskCancelled, TaskHub } from './task-hub';

async function withHub(run: (hub: TaskHub, dataDir: string) => Promise<void>) {
  const temporary = resolve(import.meta.dir, '../../.temp');
  await mkdir(temporary, { recursive: true });
  const dataDir = await mkdtemp(join(temporary, 'task-hub-'));
  const hub = new TaskHub(dataDir);
  try {
    await run(hub, dataDir);
  } finally {
    await hub.close();
    await rm(dataDir, { recursive: true, force: true });
  }
}

test('bounds work and drops a queued transfer when the account changes', () =>
  withHub(async (hub) => {
    const release = Promise.withResolvers<void>();
    const account = new AbortController();
    const starts: number[] = [];
    const pending = Array.from({ length: 24 }, (_, i) =>
      hub.run({ kind: 'sync', signal: i === 2 ? account.signal : undefined }, async () => {
        starts.push(i);
        await release.promise;
      }),
    );
    try {
      await expect(hub.run({ kind: 'sync' }, async () => {})).rejects.toThrow('queue is full');
      expect(starts).toEqual([0, 1]);
      account.abort();
      await expect(pending[2]!).rejects.toBeInstanceOf(TaskCancelled);
      expect(starts).toEqual([0, 1]);
    } finally {
      release.resolve();
      await Promise.allSettled(pending);
    }
    expect(starts).toEqual([0, 1, ...Array.from({ length: 21 }, (_, i) => i + 3)]);
    expect(hub.snapshot().tasks.filter(({ state }) => state === 'cancelled')).toHaveLength(1);
  }));

test('reports progress, waits for cancellation cleanup and refuses to cancel publication', () =>
  withHub(async (hub) => {
    const recover = Promise.withResolvers<void>();
    const publish = Promise.withResolvers<void>();
    const first = hub.run({ kind: 'backup' }, async ({ signal, progress }) => {
      progress(2, 7);
      progress(8, 7);
      await recover.promise;
      signal.throwIfAborted();
    });
    const second = hub.run({ kind: 'restore' }, async ({ commit }) => {
      commit();
      await publish.promise;
    });
    await Promise.resolve();
    const [backup, restore] = hub.snapshot().tasks;
    try {
      expect(backup?.progress).toEqual({ completed: 2, total: 7 });
      expect(hub.cancel(restore!.id)).toBeFalse();
      expect(hub.cancel(backup!.id)).toBeTrue();
      expect(hub.snapshot().tasks.map(({ state }) => state)).toEqual(['cancelling', 'committing']);
    } finally {
      recover.resolve();
      publish.resolve();
      await Promise.allSettled([first, second]);
    }
    await expect(first).rejects.toBeInstanceOf(TaskCancelled);
    expect(hub.cancel(backup!.id)).toBeFalse();
    expect(hub.snapshot().tasks.find(({ id }) => id === restore!.id)?.state).toBe('completed');
  }));

test('recovers without replay and retries only the latest repair of the original game', () =>
  withHub(async (hub, dataDir) => {
    const db = new DatabaseSync(join(dataDir, 'tasks.sqlite'));
    const repairId = randomUUID();
    const uploadId = randomUUID();
    try {
      const insert = db.prepare("INSERT INTO tasks VALUES (?, ?, 'game-a', ?, 1, 3, 9, NULL)");
      insert.run(repairId, 'game-repair', 'running');
      insert.run(uploadId, 'upload', 'committing');
    } finally {
      db.close();
    }
    const recovered = new TaskHub(dataDir);
    try {
      const repair = mock(async (_id: string, control: PackageInstallControl) => {
        const transfer = { title: 'Voyage', position: 1, total: 1, totalBytes: 18 * 1024 ** 3 };
        control.report?.({ ...transfer, phase: 'downloading', bytes: 7 * 1024 ** 3 });
        expect(recovered.snapshot().tasks[0]?.progress?.completed).toBe(7 * 1024 ** 3);
        expect(recovered.snapshot().gameDownloadsRevision).toBe(1);
        control.report?.({ ...transfer, phase: 'downloading', bytes: 8 * 1024 ** 3 });
        control.report?.({ ...transfer, phase: 'verifying', bytes: transfer.totalBytes });
        expect(recovered.snapshot().tasks[0]?.livePhase).toBe('verifying');
        expect(recovered.snapshot().gameDownloadsRevision).toBe(1);
        control.beginCommit?.();
      });
      expect(recovered.snapshot().tasks.map(({ state }) => state)).toEqual(['interrupted', 'interrupted']);
      expect(() => recovered.retryRepair(uploadId, repair)).toThrow('Review');
      expect(repair).not.toHaveBeenCalled();
      const retry = recovered.retryRepair(repairId, repair);
      expect(() => recovered.retryRepair(repairId, repair)).toThrow('Review');
      await retry;
      expect(recovered.snapshot().gameDownloadsRevision).toBe(2);
      expect(repair.mock.calls).toHaveLength(1);
      expect(repair.mock.calls[0]?.[0]).toBe('game-a');
      expect(recovered.snapshot().tasks[0]?.liveTitle).toBeUndefined();
      expect(recovered.snapshot().tasks[0]?.livePhase).toBeUndefined();
      expect(() => recovered.retryRepair(repairId, repair)).toThrow('Review');
      recovered.dismiss(uploadId);
      expect(recovered.snapshot().tasks.map(({ state }) => state)).toEqual(['completed', 'interrupted']);
    } finally {
      await recovered.close();
    }
    expect(hub.snapshot().tasks).toHaveLength(0);
  }));

test('each completed restore reopens its exact displaced snapshot after restart', () =>
  withHub(async (hub, dataDir) => {
    const ids = ['snapshot-' + randomUUID(), 'snapshot-' + randomUUID(), null];
    for (const recoverySnapshotId of ids) {
      await hub.run({ kind: 'restore', instanceId: 'ridge' }, async () => ({ recoverySnapshotId }));
    }
    const reopened = new TaskHub(dataDir);
    try {
      expect(reopened.snapshot().tasks.map((task) => task.recoverySnapshotId)).toEqual([undefined, ids[1], ids[0]]);
    } finally {
      await reopened.close();
    }
  }));

test('retains bounded history without account secrets or filesystem errors', () =>
  withHub(async (hub, dataDir) => {
    for (let i = 0; i < 52; i++) await hub.run({ kind: 'backup' }, async () => {});
    await expect(
      hub.run({ kind: 'upload', instanceId: '/sensitive/slot' }, async () => {
        throw new Error('access-token-or-local-path');
      }),
    ).rejects.toThrow('access-token-or-local-path');
    const retained = hub.snapshot().tasks;
    await hub.run({ kind: 'mod-verify', instanceId: 'game-a' }, async () => {});
    expect(hub.snapshot().tasks).toEqual(retained);
    expect(hub.snapshot().persistent).toBeTrue();
    expect(hub.snapshot().tasks).toHaveLength(50);
    const bytes = await readFile(join(dataDir, 'tasks.sqlite'));
    expect(bytes.includes('access-token-or-local-path')).toBeFalse();
    expect(bytes.includes('/sensitive/slot')).toBeFalse();
    const reopened = new TaskHub(dataDir);
    try {
      expect(reopened.snapshot().tasks).toHaveLength(50);
      expect(reopened.snapshot().tasks[0]?.state).toBe('failed');
    } finally {
      await reopened.close();
    }
  }));

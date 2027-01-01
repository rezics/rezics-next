import { expect, mock, test } from 'bun:test';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ArtifactTransferError, ArtifactVerificationError } from '@rezics/distribution/artifacts';
import { CatalogRequestError } from '@rezics/launcher-core';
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

test('game priority keeps the backup lane free and session rate returns to the stored plan', () =>
  withHub(async (hub, dataDir) => {
    const plan = { parallel: 1 as const, limitKiB: 2048, playingKiB: 256, fromHour: 0, untilHour: 0 };
    hub.setGameTransferPlan(plan);
    const order: string[] = [];
    const release = Promise.withResolvers<void>();
    const game = (releaseId: string) =>
      hub.installGame(
        async (control) => {
          order.push(releaseId);
          if (releaseId === 'a') await release.promise;
          await control.receiveBytes?.(128);
        },
        undefined,
        { packageId: 'studio.voyage', releaseId },
      );
    const games = [game('a'), game('b'), game('patch')];
    try {
      const patch = hub.snapshot().tasks.find((task) => task.release?.releaseId === 'patch')!;
      hub.prioritizeGameDownload(patch.id);
      await hub.run({ kind: 'backup' }, async () => {
        order.push('backup');
      });
      await expect(game('patch')).rejects.toThrow('already queued');
      hub.setPlaying(true);
      expect(hub.snapshot().transfers.limitKiB).toBe(256);
      hub.setPlaying(false);
      expect(hub.snapshot().transfers.limitKiB).toBe(2048);
      expect(order).toEqual(['a', 'backup']);
    } finally {
      release.resolve();
      await Promise.all(games);
    }
    expect(order).toEqual(['a', 'backup', 'patch', 'b']);
    const restarted = new TaskHub(dataDir);
    try {
      expect(restarted.snapshot().transfers.plan).toEqual(plan);
      expect(restarted.snapshot().tasks.every((task) => !task.release && !task.liveTitle)).toBe(true);
    } finally {
      await restarted.close();
    }
  }));

test('a release recheck after staging distinguishes an outage from withdrawal and disk failure', () =>
  withHub(async (hub) => {
    for (const [error, issue] of [
      [new CatalogRequestError(503), 'network'],
      [new CatalogRequestError(404), 'review'],
      [new ArtifactTransferError('The artifact transfer stalled.'), 'network'],
      [new ArtifactVerificationError('Unexpected content'), 'verification'],
    ] as const) {
      const result = hub.installGame(async (control) => {
        control.report?.({ phase: 'staging' });
        throw error;
      });
      await expect(result).rejects.toThrow(error.message);
      expect(hub.snapshot().tasks[0]?.issue).toBe(issue);
    }
  }));

test('a closed window holds game work until the player changes it and a stopped queue cannot publish', () =>
  withHub(async (hub) => {
    const hour = new Date().getHours();
    const plan = {
      parallel: 1 as const,
      limitKiB: 0,
      playingKiB: 0,
      fromHour: (hour + 6) % 24,
      untilHour: (hour + 7) % 24,
    };
    hub.setGameTransferPlan(plan);
    const execute = mock(async () => {});
    const denied = hub.installGame(execute);
    const permitted = hub.installGame(async () => {
      throw new Error('Free more space for the game');
    });
    const task = hub.snapshot().tasks[0]!;
    expect(task.state).toBe('queued');
    expect(hub.cancel(task.id)).toBe(true);
    await expect(denied).rejects.toBeInstanceOf(TaskCancelled);
    hub.setGameTransferPlan({ ...plan, untilHour: plan.fromHour });
    await expect(permitted).rejects.toThrow('space');
    expect(execute).not.toHaveBeenCalled();
    expect(hub.snapshot().tasks[0]?.issue).toBe('space');
  }));

import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { TaskHub } from './task-hub';
import { createPackageInstallations } from './package-installations';

test('cancels only the selected attempt and drains the operation that has begun committing', async () => {
  const temporary = resolve(import.meta.dir, '../../.temp');
  await mkdir(temporary, { recursive: true });
  const dataDir = await mkdtemp(join(temporary, 'task-package-'));
  const hub = new TaskHub(dataDir);
  const installs = createPackageInstallations(hub);
  const staged = Promise.withResolvers<void>();
  const cancelCleanup = Promise.withResolvers<void>();
  const commit = Promise.withResolvers<void>();
  const published = Promise.withResolvers<void>();
  try {
    const downloading = installs.runWithResult('download', async ({ signal, report }) => {
      report?.({ phase: 'downloading', title: 'Voyage', position: 1, total: 1, bytes: 7, totalBytes: 20 });
      staged.resolve();
      await cancelCleanup.promise;
      signal?.throwIfAborted();
    });
    const committing = installs.run('commit', async ({ signal, beginCommit }) => {
      beginCommit?.();
      commit.resolve();
      await published.promise;
      expect(signal?.aborted).toBeFalse();
    });
    await Promise.all([staged.promise, commit.promise]);

    expect(hub.snapshot().tasks[0]?.progress).toEqual({ completed: 7, total: 20 });
    expect(hub.snapshot().tasks[0]?.liveTitle).toBe('Voyage');
    expect(installs.cancel('stale')).toBeFalse();
    expect(installs.cancel('commit')).toBeFalse();
    expect(installs.cancel('download')).toBeTrue();
    let finished = false;
    const drained = installs.abandon().then(() => {
      finished = true;
    });
    cancelCleanup.resolve();
    expect(await downloading).toBeFalse();
    expect(installs.cancel('download')).toBeFalse();
    expect(finished).toBeFalse();
    published.resolve();
    expect(await committing).toBeTrue();
    await drained;
    expect(hub.snapshot().tasks.map(({ state }) => state)).toEqual(['completed', 'cancelled']);
    expect(hub.snapshot().tasks[1]?.liveTitle).toBeUndefined();
  } finally {
    cancelCleanup.resolve();
    published.resolve();
    await hub.close();
    await rm(dataDir, { recursive: true, force: true });
  }
});

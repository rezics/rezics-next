import type { PackageInstallControl, PackageInstallProgress } from '@rezics/launcher-contract';
import { TaskCancelled, type TaskHub } from './task-hub';

export function createPackageInstallations(
  tasks: TaskHub,
  publish?: (attemptId: string, progress: PackageInstallProgress) => void,
) {
  const active = new Map<string, { controller: AbortController; cancellable: boolean; settled: Promise<void> }>();

  function cancel(attemptId: string) {
    const attempt = active.get(attemptId);
    if (!attempt?.cancellable) return false;
    attempt.cancellable = false;
    attempt.controller.abort(new Error('Package installation cancelled.'));
    return true;
  }

  async function runWithResult<T>(
    attemptId: string,
    install: (control: PackageInstallControl) => Promise<T>,
    target: {
      kind: 'package' | 'mod-install' | 'game-install';
      instanceId?: string | undefined;
      release?: import('@rezics/launcher-contract').ReleaseRef;
    } = {
      kind: 'game-install',
    },
  ) {
    if (active.has(attemptId)) throw new Error('That package installation is already running.');
    const controller = new AbortController();
    const finished = Promise.withResolvers<void>();
    const attempt = { controller, cancellable: true, settled: finished.promise };
    active.set(attemptId, attempt);
    try {
      return await tasks.run(
        { ...target, signal: controller.signal },
        async ({ signal, commit, progress, receiveBytes, staging }) => {
          signal.addEventListener(
            'abort',
            () => {
              attempt.cancellable = false;
            },
            { once: true },
          );
          return install({
            signal,
            ...(target.kind === 'game-install' && { receiveBytes }),
            beginCommit() {
              commit();
              attempt.cancellable = false;
            },
            report(value) {
              if (signal.aborted) return;
              if (value.phase === 'staging' && target.kind === 'game-install') staging();
              if ('bytes' in value)
                progress(value.bytes, value.totalBytes, value.title, value.phase, value.reusedBytes);
              publish?.(attemptId, value);
            },
          });
        },
      );
    } catch (error) {
      if (error instanceof TaskCancelled) return false as const;
      throw error;
    } finally {
      active.delete(attemptId);
      finished.resolve();
    }
  }

  return {
    async run(attemptId: string, install: (control: PackageInstallControl) => Promise<void>, instanceId?: string) {
      const kind = instanceId ? 'mod-install' : 'package';
      return (await runWithResult(attemptId, install, { kind, instanceId })) !== false;
    },
    runWithResult,
    cancel,
    async abandon() {
      const pending = [...active];
      for (const [id] of pending) cancel(id);
      await Promise.all(pending.map(([, attempt]) => attempt.settled));
    },
  };
}

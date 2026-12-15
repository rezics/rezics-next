import { Worker } from 'node:worker_threads';
import type { KeyRing } from './tokens/seal.ts';
import type { WorkService } from './work/registry.ts';

export type RelationRuntime = Readonly<{
  databaseUrl: string;
  sessions: number;
  receiptKeys: KeyRing;
  routeKey: Uint8Array;
}>;

/** The port is lifecycle-only. The two consumers continue to use the native
 * log, home gates and checkpoints independently of the parent executor. */
export async function startRelationService(config: RelationRuntime, onFailure: () => void): Promise<WorkService> {
  const child = new Worker(new URL('./relation-thread.ts', import.meta.url), { workerData: config });
  let ready = false;
  let stopping = false;
  let drained = false;
  let failed = false;
  let resolveReady!: () => void;
  let rejectReady!: (reason: Error) => void;
  const started = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const fail = () => {
    if (failed) return;
    failed = true;
    if (!ready) rejectReady(new Error('Relation service startup failed'));
    else if (!stopping) onFailure();
  };
  const exited = new Promise<boolean>((resolve) => {
    child.once('exit', (code) => {
      if (!stopping || !drained || code !== 0) fail();
      resolve(!failed);
    });
  });
  child.on('error', fail);
  child.on('messageerror', fail);
  child.on('message', (message: unknown) => {
    if (message === 'ready' && !ready && !failed) {
      ready = true;
      resolveReady();
    } else if (message === 'drained' && stopping && !drained) {
      drained = true;
    } else fail();
  });
  try {
    await started;
  } catch (error) {
    await child.terminate();
    await exited;
    throw error;
  }
  return {
    async stop() {
      if (!stopping) {
        stopping = true;
        if (!failed) child.postMessage('stop');
        else await child.terminate();
      }
      if (!(await exited)) throw new Error('Relation service stopped without a clean drain');
    },
  };
}

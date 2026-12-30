import { Worker } from 'node:worker_threads';
import type { WorkerStatusTarget } from './composition/worker-health.ts';
import { RELATION_SUBJECT_BUDGET, subjectSupervisor, type SubjectExecutor } from './search/subject-placement.ts';
import type { KeyRing } from './tokens/seal.ts';
import type { WorkService } from './work/registry.ts';

export type RelationRuntime = Readonly<{
  databaseUrl: string;
  sessions: number;
  status?: WorkerStatusTarget;
  subject?: { url: string; prefix: string };
  receiptKeys: KeyRing;
  routeKey: Uint8Array;
}>;

/** The port carries lifecycle and catalogue wakes only. The two consumers continue to use the native
 * log, home gates and checkpoints independently of the parent executor. */
export async function startRelationService(
  config: RelationRuntime,
  onFailure: () => void,
): Promise<WorkService & { subject?: SubjectExecutor }> {
  if (config.subject && config.sessions !== RELATION_SUBJECT_BUDGET.reserved)
    throw new Error('Invalid Subject executor session reservation');
  const child = new Worker(new URL('./relation-thread.ts', import.meta.url), { workerData: config });
  let ready = false;
  let stopping = false;
  let drained = false;
  let failed = false;
  let subject: ReturnType<typeof subjectSupervisor> | undefined;
  let resolveReady!: () => void;
  let rejectReady!: (reason: Error) => void;
  const started = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const fail = () => {
    if (failed) return;
    failed = true;
    subject?.close();
    if (!ready) rejectReady(new Error('Relation service startup failed'));
    else if (!stopping) onFailure();
  };
  if (config.subject) subject = subjectSupervisor(child, fail);
  const exited = new Promise<boolean>((resolve) => {
    child.once('exit', (code) => {
      if (!stopping || !drained || code !== 0) fail();
      subject?.close();
      resolve(!failed);
    });
  });
  child.on('error', fail);
  child.on('messageerror', fail);
  child.on('message', (message: unknown) => {
    if (ready && !drained && subject?.accept(message)) return;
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
    ...(subject && { subject }),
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

import { erasureWorkModule } from '../../../src/access/erasure-work.ts';
import { achievementErasureWorkModule } from '../../../src/achievement/erasure-work.ts';
import { installNativeHistoryPreload } from '../../../src/composition/preload.ts';
import { readWorkerConfig, startWorker, workerShutdownDeadline } from '../../../src/worker.ts';

installNativeHistoryPreload();
const worker = await startWorker({ ...readWorkerConfig(process.env), handleSignals: false }, (modules) => {
  const selected = [erasureWorkModule, achievementErasureWorkModule];
  for (const registration of selected) {
    const matches = modules.filter((module) => module.name === registration.name);
    if (matches.length !== 1 || matches[0] !== registration)
      throw new Error(`The default Kernel Worker must provide exactly one ${registration.name} registration`);
  }
  return modules.filter((module) => selected.includes(module));
});
try {
  console.info('ACHIEVEMENT_ERASURE_LOCATOR_WORKER_READY');
  for await (const _ of Bun.stdin.stream()) break;
} finally {
  await worker.stop(workerShutdownDeadline());
}

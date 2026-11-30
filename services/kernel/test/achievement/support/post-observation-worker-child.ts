import { installNativeHistoryPreload } from '../../../src/composition/preload.ts';
import { readWorkerConfig, startWorker, workerShutdownDeadline } from '../../../src/worker.ts';

installNativeHistoryPreload();
const worker = await startWorker({ ...readWorkerConfig(process.env), handleSignals: false }, (modules) => {
  const selected = modules.filter(({ name }) => name === 'incentive' || name === 'achievement-post-observation');
  if (selected.length !== 2) throw new Error('The normal Worker must mount both private contribution modules');
  return selected;
});
try {
  console.info('ACHIEVEMENT_POST_WORKER_READY');
  for await (const _ of Bun.stdin.stream()) break;
} finally {
  await worker.stop(workerShutdownDeadline());
}

import { installNativeHistoryPreload } from '../../../src/composition/preload.ts';
import { readWorkerConfig, startWorker, workerShutdownDeadline } from '../../../src/worker.ts';

installNativeHistoryPreload();
const worker = await startWorker({ ...readWorkerConfig(process.env), handleSignals: false }, (modules) =>
  modules.filter(({ name }) => name === 'incentive'),
);
try {
  console.info('FIRST_POST_WORKER_READY');
  for await (const _ of Bun.stdin.stream()) break;
} finally {
  await worker.stop(workerShutdownDeadline());
}

import { readWorkerConfig, startWorker } from '../../../src/worker.ts';

// The production entry point, registry, Stripe factory, queues and relays run in this process.
await startWorker({
  ...readWorkerConfig(process.env),
  clock: () => new Date(process.env.REFRESH_TIME!),
});
process.send?.({ kind: 'ready', pid: process.pid });

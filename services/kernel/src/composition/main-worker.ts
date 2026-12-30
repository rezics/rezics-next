import type { Pool } from 'pg';
import { mainReconciliation } from '../command/main-reconciliation.ts';
import { advanceMainLifecycle } from '../access/main-lifecycle.ts';
import { advanceMainErasure } from '../access/main-erasure.ts';
import { PARTITIONS } from '../route/route.ts';
import type { MainService } from './main-transport.ts';

/** Independent of workflow startup and the next authenticated request. */
export function startMainAuthorityWorker(pool: Pool, service: MainService, drainOriginals = false) {
  const recovery = mainReconciliation(pool, service);
  let stopped = false;
  const timers = new Map<ReturnType<typeof setTimeout>, () => void>();
  async function poll(name: string, step: (deadline: number) => Promise<boolean>, idle: number) {
    let failed = false;
    while (!stopped) {
      let more = false;
      try {
        more = await step(Date.now() + 3000);
        failed = false;
      } catch {
        if (!failed) console.error('Main authority ' + name + ' could not advance');
        failed = true;
      }
      if (stopped) return;
      await new Promise<void>((resume) => {
        const timer = setTimeout(
          () => {
            timers.delete(timer);
            resume();
          },
          failed ? 1000 : more ? 0 : idle,
        );
        timers.set(timer, resume);
      });
    }
  }
  // Visit moved and unavailable homes again on the next sweep. Every home
  // owns a durable revision and gets a finite burst before its neighbor.
  let partition = 0;
  let burst = 0;
  const tasks = [
    poll('decision recovery', (deadline) => recovery.settle(deadline), 1000),
    poll('delivery', (deadline) => recovery.acknowledge(deadline), 1000),
  ];
  // A drain may finish existing decisions but cannot start lifecycle work.
  if (!drainOriginals)
    tasks.push(
      poll('erasure', async (deadline) => (await advanceMainErasure(pool, service.erasure, deadline)) !== 'idle', 1000),
      poll(
        'lifecycle',
        async (deadline) => {
          let repeat = false;
          try {
            const page = await advanceMainLifecycle(pool, partition, service.lifecycle, deadline);
            repeat = page.more && ++burst < 4;
            return repeat;
          } finally {
            if (!repeat) {
              partition = (partition + 1) % PARTITIONS;
              burst = 0;
            }
          }
        },
        10,
      ),
    );
  return {
    async stop() {
      stopped = true;
      for (const [timer, resume] of timers) {
        clearTimeout(timer);
        resume();
      }
      timers.clear();
      await Promise.all(tasks);
    },
  };
}

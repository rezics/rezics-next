import type { Pool } from 'pg';
import { mainReconciliation } from '../command/main-reconciliation.ts';
import { advanceMainLifecycle } from '../access/main-lifecycle.ts';
import { advanceMainAuthClosure } from '../access/main-auth-closure.ts';
import { startPageService } from '../work/registry.ts';
import { advanceMainErasure } from '../access/main-erasure.ts';
import { PARTITIONS } from '../route/route.ts';
import type { MainService } from './main-transport.ts';

/** Independent of workflow startup and the next authenticated request. */
export function startMainAuthorityWorker(pool: Pool, service: MainService, drainOriginals = false) {
  const recovery = mainReconciliation(pool, service);
  function poll(name: string, step: (deadline: number) => Promise<boolean>, idleMs: number) {
    return startPageService(pool, { consumer: 'main_' + name, activeMs: 0, idleMs, retryMs: 1000 }, () =>
      step(Date.now() + 3000),
    );
  }
  // Visit moved and unavailable homes again on the next sweep. Every home
  // owns a durable revision and gets a finite burst before its neighbor.
  let partition = 0;
  let burst = 0;
  const tasks = [
    poll('decision_recovery', (deadline) => recovery.settle(deadline), 1000),
    poll('delivery', (deadline) => recovery.acknowledge(deadline), 1000),
  ];
  // A drain may finish existing decisions but cannot start lifecycle work.
  if (!drainOriginals)
    tasks.push(
      poll('auth_closure', (deadline) => advanceMainAuthClosure(pool, service.authClosure, deadline), 1000),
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
      await Promise.all(tasks.map((task) => task.stop()));
    },
  };
}

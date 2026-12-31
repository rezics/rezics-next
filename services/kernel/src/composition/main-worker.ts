import type { Pool } from 'pg';
import { activeMainRecovery, mainReconciliation } from '../command/main-reconciliation.ts';
import { mainLifecycleSweep } from '../access/main-lifecycle.ts';
import { advanceMainAuthClosure } from '../access/main-auth-closure.ts';
import { startPageService, type PageLag } from '../work/registry.ts';
import { advanceMainErasure } from '../access/main-erasure.ts';
import type { connectMainAuthority } from './main-transport.ts';

/** Independent of workflow startup and the next authenticated request. */
export function startMainAuthorityWorker(
  pool: Pool,
  service: ReturnType<typeof connectMainAuthority>,
  drainOriginals = false,
) {
  const active = drainOriginals ? undefined : activeMainRecovery(pool, service);
  const recovery = active ?? mainReconciliation(pool, service);
  function poll(name: string, step: (deadline: number) => Promise<boolean>) {
    return startPageService(pool, { consumer: 'main_' + name, activeMs: 0, idleMs: 1000 }, () =>
      step(Date.now() + 3000),
    );
  }
  const tasks = [poll('decision_recovery', recovery.settle), poll('delivery', recovery.acknowledge)];
  // A drain may finish existing decisions but cannot admit fresh stages or
  // start lifecycle work. Aggregate sampling never delays a lifecycle visit.
  if (active) {
    const sweep = mainLifecycleSweep(pool, service.lifecycle);
    let lag: PageLag = {};
    tasks.push(
      startPageService(
        pool,
        { consumer: 'main_recovery', activeMs: 0, idleMs: 2000, retryMs: 1000, lag: active.lag },
        () => active.refresh(Date.now() + 3000),
      ),
      poll('auth_closure', (deadline) => advanceMainAuthClosure(pool, service.authClosure, deadline)),
      poll('erasure', async (deadline) => (await advanceMainErasure(pool, service.erasure, deadline)) !== 'idle'),
      startPageService(pool, { consumer: 'main_lifecycle', activeMs: 0, idleMs: 10, lag: () => lag }, async () =>
        (await sweep).step(Date.now() + 3000),
      ),
      startPageService(pool, { consumer: 'main_lifecycle_lag', activeMs: 0, idleMs: 5000 }, async () => {
        lag = await (await sweep).observe(Date.now() + 3000);
        return false;
      }),
    );
  }
  return {
    async stop() {
      await Promise.all(tasks.map((task) => task.stop()));
      await active?.withdraw(Date.now() + 3000).catch(() => {
        console.error('Main recovery evidence could not be withdrawn. Waiting for expiry.');
      });
    },
  };
}
